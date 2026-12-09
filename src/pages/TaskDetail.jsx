import { useCallback, useEffect, useRef, useState } from 'react';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Dialog from '../components/admin/Dialog.jsx';
import { ItemAdder, ItemList, StatusBadge, TrashIcon } from '../components/tasks/TaskParts.jsx';
import TaskComments from '../components/tasks/TaskComments.jsx';
import TaskEditor from '../components/tasks/TaskEditor.jsx';
import { useToast } from '../components/Toast.jsx';
import { canAssign, isManager, isSuperAdmin, useSession } from '../lib/session.jsx';
import { fileType, fmtAssignmentTime, fmtDate, fmtDateTime, isOverdue } from '../lib/taskRules.js';
import { deleteTask, getTask, removeItem, reviewTask, saveItem, submitProof, updateProofNote } from '../lib/tasksApi.js';

const Card = ({ title, hint, children, footer }) => (
  <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
    <div className="space-y-4 p-6 sm:p-8">
      {title && (
        <div>
          <h2 className="text-lg">{title}</h2>
          {hint && <p className="mt-1 text-[13px] text-muted">{hint}</p>}
        </div>
      )}
      {children}
    </div>
    {footer && <div className="flex flex-wrap items-center gap-3 border-t border-line bg-soft/30 px-6 py-4 sm:px-8">{footer}</div>}
  </section>
);

const Meta = ({ label, children }) => (
  <div>
    <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</dt>
    <dd className="mt-0.5 text-[15px]">{children}</dd>
  </div>
);

export default function TaskDetail() {
  const { id } = useParams();
  const { user } = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const manager = isManager(user);

  const [task, setTask] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [reviewNote, setReviewNote] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [editing, setEditing] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [editingNote, setEditingNote] = useState(null);
  const [editError, setEditError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => { getTask(id).then(setTask).catch((err) => setLoadError(err.message)); }, [id]);

  // A message passed in through navigation (after assigning) is shown once as a toast.
  const shownFor = useRef(null);
  useEffect(() => {
    if (!location.state?.toast || shownFor.current === location.key) return;
    shownFor.current = location.key;
    (location.state.error ? toast.error : toast.success)(location.state.toast);
    navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate, toast]);

  const closeDelete = useCallback(() => setConfirmDelete(false), []);
  const closeItem = useCallback(() => setEditingItem(null), []);
  const closeNote = useCallback(() => setEditingNote(null), []);

  if (loadError) {
    return (
      <>
        <div className="rounded-2xl border border-line bg-surface p-8 text-center shadow-card">
          <p role="alert" className="text-sm text-red-600">{loadError}</p>
          <Link to="/tasks" className="btn-line mt-5 inline-flex">Back to Tasks</Link>
        </div>
      </>
    );
  }
  if (!task) return <LoadingSkeleton variant="detail" count={2} />;

  const mine = task.assignee.id === user.id;
  // The Super Admin manages and reviews every task; anyone else allowed to assign, only the tasks they gave.
  const canManage = isSuperAdmin(user) || (canAssign(user) && task.createdBy?.id === user.id);
  const late = isOverdue(task);
  const canGiveProof = mine && (task.status === 'pending' || task.status === 'rejected');
  const canReview = canManage && !mine && task.status === 'submitted';
  const canEditMaterial = canManage && task.status !== 'approved';
  const activeProof = mine && task.status === 'submitted' ? task.submissions.at(-1) : null;
  const lastRejected = [...task.submissions].reverse().find((s) => s.decision === 'rejected');

  if (editing) {
    return (
      <>
        <TaskEditor key={task.id} task={task} onSave={(saved) => {
          setTask(saved);
          setEditing(false);
          toast.success('Task updated');
        }} onDiscard={(refresh) => {
          setEditing(false);
          if (refresh) getTask(id).then(setTask).catch((err) => toast.error(err.message));
        }} />
      </>
    );
  }

  /** Runs a call, shows its error as a toast, and returns whether it worked. */
  async function run(fn) {
    try { await fn(); return true; } catch (err) { toast.error(err.message); return false; }
  }

  function changeProof(submissionId, change) {
    setTask((t) => {
      if (submissionId) return { ...t, submissions: t.submissions.map((s) => s.id === submissionId ? { ...s, items: change(s.items) } : s) };
      return { ...t, draft: change(t.draft) };
    });
  }

  const saveProofItem = (submissionId, existing) => async ({ kind, text, url, file }) => {
    const item = await saveItem(task.id, 'proof', { kind, text, url, file, type: file ? fileType(file) : undefined }, { itemId: existing?.id, submissionId });
    changeProof(submissionId, (items) => existing
      ? items.map((i) => i.id === item.id ? { ...item, fileRevision: (i.fileRevision ?? 0) + 1 } : i)
      : [...items, item]);
    if (existing) closeItem();
  };

  const editProofItem = (submissionId) => (item) => setEditingItem({ submissionId, item });

  const removeProofItem = (submissionId) => async (item) => {
    setBusyId(item.id);
    await run(async () => {
      await removeItem(task.id, 'proof', item.id, submissionId);
      changeProof(submissionId, (items) => items.filter((i) => i.id !== item.id));
    });
    setBusyId(null);
  };

  async function submit() {
    setBusy(true);
    await run(async () => {
      setTask(await submitProof(task.id, note.trim()));
      setNote('');
      toast.success('Handed in for review');
    });
    setBusy(false);
  }

  async function decide(decision) {
    setReviewError('');
    if (decision === 'reject' && !reviewNote.trim()) return setReviewError('Tell them what is missing, so they know what to add.');
    setBusy(true);
    try {
      setTask(await reviewTask(task.id, decision, reviewNote.trim(), task.reviewVersion));
      setReviewNote('');
      toast.success(decision === 'approve' ? 'Task approved' : 'Sent back for more proof');
    } catch (err) {
      toast.error(err.message);
      if (err.status === 409) await run(async () => setTask(await getTask(task.id)));
    } finally {
      setBusy(false);
    }
  }

  async function saveNote(e) {
    e.preventDefault();
    setBusy(true);
    setEditError('');
    try {
      const saved = await updateProofNote(task.id, editingNote.id, editingNote.note);
      setTask((t) => ({ ...t, submissions: t.submissions.map((s) => s.id === editingNote.id ? { ...s, note: saved } : s) }));
      closeNote();
    } catch (err) {
      setEditError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await deleteTask(task.id);
      navigate(manager ? `/tasks/for/${task.assignee.id}` : '/tasks', { replace: true, state: { toast: 'Task deleted' } });
    } catch (err) {
      toast.error(err.message);
      setConfirmDelete(false);
      setBusy(false);
    }
  }

  return (
    <>
      <div className="space-y-6">
        <Card
          footer={canManage && task.status !== 'approved' ? (
            <>
              <button type="button" onClick={() => setConfirmDelete(true)} disabled={busy} className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-semibold text-red-600 transition hover:bg-red-500/10 disabled:opacity-40"><TrashIcon /> Delete task</button>
              <button type="button" onClick={() => setEditing(true)} disabled={busy} className="btn-line !py-2 text-[13px] sm:ml-auto">Edit task</button>
            </>
          ) : null}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h1 className="min-w-0 break-words text-2xl">{task.title}</h1>
            <StatusBadge status={task.status} />
          </div>
          <dl className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
            <Meta label="For">{manager ? <Link to={`/tasks/for/${task.assignee.id}`} className="font-semibold text-accent hover:text-accent-dark">{task.assignee.name}</Link> : task.assignee.name}<span className="text-muted">, {task.assignee.role}</span></Meta>
            {task.createdBy && <Meta label="Assigned by">{task.createdBy.name}</Meta>}
            <Meta label="Due">{task.dueDate ? <span className={late ? 'font-semibold text-red-600' : ''}>{fmtDate(task.dueDate)}{late ? ' (overdue)' : ''}</span> : <span className="text-muted">No due date</span>}</Meta>
            <Meta label={task.scheduledAt ? 'Scheduled for' : 'Assigned on'}>{fmtAssignmentTime(task.scheduledAt || task.assignedAt || task.createdAt)}</Meta>
            {task.completedAt && <Meta label="Approved on">{fmtDate(task.completedAt)}</Meta>}
          </dl>
          {task.scheduledAt && task.scheduleReady === false && (
            <p className="rounded-xl border border-line bg-tint/40 px-4 py-3 text-sm text-ink">Schedule draft. Open Edit task, check the material, and save to schedule delivery.</p>
          )}
        </Card>

        {task.description && (
          <Card title="Description">
            <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{task.description}</p>
          </Card>
        )}

        {task.edits?.length > 0 && (
          <Card title="Edit history" hint="Changes made after the task was given.">
            <ul className="divide-y divide-line">
              {task.edits.map((e) => (
                <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0">
                  <span className="text-[15px]"><span className="font-semibold">{e.by}</span> changed <span className="lowercase">{e.summary}</span></span>
                  <span className="text-[13px] text-muted">{fmtDateTime(e.at)}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {(task.brief.length > 0 || canEditMaterial) && (
          <Card title="Material">
            <ItemList taskId={task.id} items={task.brief} version={task.reviewVersion} />
            {!task.brief.length && <p className="text-sm text-muted">Use Edit task to add links or files.</p>}
          </Card>
        )}

        {task.submissions.map((s) => {
          const canEdit = activeProof?.id === s.id && !s.decision;
          return <Card key={s.id} title={`Proof, attempt ${s.attempt}`} hint={`Handed in ${fmtDateTime(s.submittedAt)}`}>
            {s.note && <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{s.note}</p>}
            {canEdit && <button type="button" onClick={() => { setEditError(''); setEditingNote({ id: s.id, note: s.note }); }} className="btn-line !py-2 text-[13px]">{s.note ? 'Edit reviewer note' : 'Add reviewer note'}</button>}
            <ItemList taskId={task.id} items={s.items} onEdit={canEdit && editProofItem(s.id)} onRemove={canEdit && s.items.length > 1 && removeProofItem(s.id)} busyId={busyId} version={task.reviewVersion} />
            {canEdit && <ItemAdder onAdd={saveProofItem(s.id)} room={20 - s.items.length} disabled={s.items.length >= 20} hint={s.items.length >= 20 ? 'You can add up to 20 items.' : ''} />}
            {s.decision && (
              <div className={`rounded-xl border px-4 py-3 text-sm ${s.decision === 'approved' ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-800' : 'border-red-500/30 bg-red-500/5 text-red-700'}`}>
                <p className="font-semibold">{s.decision === 'approved' ? 'Approved' : 'Sent back'} by {s.reviewedBy || 'a reviewer'}{s.reviewedAt ? `, ${fmtDateTime(s.reviewedAt)}` : ''}</p>
                {s.reviewNote && <p className="mt-1 whitespace-pre-wrap break-words">{s.reviewNote}</p>}
              </div>
            )}
          </Card>;
        })}

        {canGiveProof && (
          <Card
            title={task.status === 'rejected' ? 'Add proof again' : 'Add your proof'}
            hint="Show that it is done: text, a link, a photo, a video, an audio note, a document. You can add several."
            footer={
              <>
                <p className="text-[13px] text-muted">{task.draft.length === 0 ? 'Add at least one item to hand in.' : `${task.draft.length} item${task.draft.length > 1 ? 's' : ''} ready.`}</p>
                <button type="button" onClick={submit} disabled={busy || task.draft.length === 0} className="btn-solid sm:ml-auto">{busy ? 'Handing in…' : 'Hand in for review'}</button>
              </>
            }
          >
            {task.status === 'rejected' && lastRejected && (
              <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-sm text-red-700">
                <p className="font-semibold">Sent back{lastRejected.reviewedBy ? ` by ${lastRejected.reviewedBy}` : ''}. Add proof again.</p>
                {lastRejected.reviewNote && <p className="mt-1 whitespace-pre-wrap break-words">{lastRejected.reviewNote}</p>}
              </div>
            )}
            <ItemList taskId={task.id} items={task.draft} onRemove={removeProofItem()} onEdit={editProofItem()} busyId={busyId} />
            <ItemAdder onAdd={saveProofItem()} room={20 - task.draft.length} disabled={task.draft.length >= 20} hint={task.draft.length >= 20 ? 'You can add up to 20 items.' : ''} />
            <div>
              <label htmlFor="proof-note" className="mb-1.5 block text-sm font-semibold">Note for the reviewer</label>
              <textarea id="proof-note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={1000} placeholder="Optional" className="field resize-y" />
            </div>
          </Card>
        )}

        {mine && task.status === 'submitted' && (
          <p className="rounded-2xl border border-line bg-surface px-6 py-4 text-sm text-muted shadow-card">Your proof is under review. You can edit it until a reviewer decides. Changes save directly to your submission.</p>
        )}

        {canReview && (
          <Card
            title="Review"
            hint="Check the proof above. Approve it, or send it back and say what is missing."
            footer={
              <>
                <button type="button" onClick={() => decide('reject')} disabled={busy} className="btn-line !border-red-500/50 !text-red-600 hover:!bg-red-500/10">Send back</button>
                <button type="button" onClick={() => decide('approve')} disabled={busy} className="btn-solid sm:ml-auto">Approve</button>
              </>
            }
          >
            <div>
              <label htmlFor="review-note" className="mb-1.5 block text-sm font-semibold">Note</label>
              <textarea id="review-note" value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} rows={3} maxLength={1000} placeholder="Needed if you send it back" className={`field resize-y ${reviewError ? 'field-error' : ''}`} />
              {reviewError && <p role="alert" className="mt-1.5 text-[13px] text-red-500">{reviewError}</p>}
            </div>
          </Card>
        )}

        {canManage && mine && task.status === 'submitted' && (
          <p className="rounded-2xl border border-line bg-surface px-6 py-4 text-sm text-muted shadow-card">This is your own task, so someone else has to review it.</p>
        )}

        <TaskComments key={task.id} task={task} userId={user.id} onAdd={(c) => setTask((t) => ({ ...t, comments: [...t.comments, c] }))} />
      </div>

      {editingItem && (
        <Dialog title={editingItem.item.kind === 'file' ? 'Replace file' : 'Edit item'} description={editingItem.item.kind === 'file' ? editingItem.item.fileName : undefined} onClose={closeItem}>
          <ItemAdder item={editingItem.item} onAdd={saveProofItem(editingItem.submissionId, editingItem.item)} />
        </Dialog>
      )}

      {editingNote && (
        <Dialog title="Note for the reviewer" onClose={closeNote}>
          <form className="space-y-4" onSubmit={saveNote}>
            <textarea value={editingNote.note} onChange={(e) => setEditingNote({ ...editingNote, note: e.target.value })} rows={3} maxLength={1000} aria-label="Note for the reviewer" className="field resize-y" />
            {editError && <p role="alert" className="text-sm text-red-600">{editError}</p>}
            <div className="flex justify-end gap-3">
              <button type="button" className="btn-line" onClick={closeNote}>Cancel</button>
              <button type="submit" className="btn-solid" disabled={busy}>{busy ? 'Saving…' : 'Save note'}</button>
            </div>
          </form>
        </Dialog>
      )}

      {confirmDelete && (
        <Dialog title="Delete this task?" description={`"${task.title}" and all its proof will be deleted. This cannot be undone.`} onClose={closeDelete}>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button type="button" onClick={closeDelete} className="btn-line">Cancel</button>
            <button type="button" onClick={remove} disabled={busy} className="btn border-red-600 bg-red-600 text-white hover:bg-red-700">{busy ? 'Deleting…' : 'Delete'}</button>
          </div>
        </Dialog>
      )}
    </>
  );
}
