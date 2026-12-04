import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import DatePicker from '../components/DatePicker.jsx';
import AssignmentTiming from '../components/tasks/AssignmentTiming.jsx';
import AssigneePicker from '../components/tasks/AssigneePicker.jsx';
import { MaterialEditor } from '../components/tasks/TaskParts.jsx';
import { isAdminRole } from '../data/roles.js';
import { listEmployees } from '../lib/employeesApi.js';
import { assignmentFields, assignmentTime, fileType, today } from '../lib/taskRules.js';
import { addFileItem, addLinkItem, confirmTaskSchedule, createTask } from '../lib/tasksApi.js';
import { useSession } from '../lib/session.jsx';

function Field({ id, label, hint, error, children }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">{label}</label>
      {children}
      {error ? <p className="mt-1.5 text-[13px] text-red-500">{error}</p> : hint ? <p className="mt-1.5 text-[13px] text-muted">{hint}</p> : null}
    </div>
  );
}

/** A manager gives a task to someone: what to do (text, links, files) and an optional due date. */
export default function TaskNew() {
  const navigate = useNavigate();
  const { user } = useSession();
  const forId = useSearchParams()[0].get('for') || '';
  const [people, setPeople] = useState(null);
  const [v, setV] = useState({ title: '', description: '', assigneeIds: forId ? [forId] : [], dueDate: '' });
  const [timing, setTiming] = useState(() => assignmentFields());
  const [items, setItems] = useState([]);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => { listEmployees().then(setPeople).catch(() => setPeople([])); }, []);
  const everyone = useMemo(() => (people || []).filter((p) => !isAdminRole(p.role)), [people]);

  const set = (k) => (val) => setV((x) => ({ ...x, [k]: val }));

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const found = {};
    if (v.title.trim().length < 2) found.title = 'Give the task a title of at least 2 characters.';
    if (!v.assigneeIds.length) found.assigneeIds = 'Choose at least one person.';
    const { scheduledAt, error } = assignmentTime(timing, v.dueDate);
    if (error) found.timing = error;
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    setFormError('');
    // One task per person, so each person has their own proof and their own review.
    const created = [];
    let itemFailures = 0;
    let scheduleDrafts = 0;
    const missing = [];
    const prepareSchedule = !!scheduledAt && items.length > 0;
    for (const id of v.assigneeIds) {
      try {
        const task = await createTask({
          title: v.title.trim(), description: v.description.trim(), assigneeId: id, dueDate: v.dueDate || null, scheduledAt, prepareSchedule,
        });
        created.push(task);
      } catch (err) {
        missing.push(everyone.find((p) => p.id === id)?.name || 'someone');
        if (v.assigneeIds.length === 1) setFormError(err.message);
      }
    }
    for (const task of created) {
      let incomplete = false;
      for (const i of items) {
        try {
          if (i.kind === 'link') await addLinkItem(task.id, 'brief', i.url, i.description);
          else await addFileItem(task.id, 'brief', i.file, fileType(i.file), i.description);
        } catch {
          itemFailures += 1;
          incomplete = true;
        }
      }
      if (prepareSchedule) {
        if (!incomplete) {
          try { await confirmTaskSchedule(task.id); } catch { incomplete = true; }
        }
        if (incomplete) scheduleDrafts += 1;
      }
    }
    if (!created.length) {
      setFormError((e) => e || 'No task could be created. Please try again.');
      setBusy(false);
      return;
    }
    const problems = [];
    if (missing.length) problems.push(`Could not create tasks for ${missing.join(', ')}`);
    if (itemFailures) problems.push(`Could not add ${itemFailures} material item${itemFailures > 1 ? 's' : ''}`);
    if (scheduleDrafts) problems.push(`${scheduleDrafts === 1 ? 'One schedule needs' : `${scheduleDrafts} schedules need`} review before release`);
    const count = created.length - scheduleDrafts;
    const action = scheduledAt ? 'scheduled' : 'assigned';
    const summary = count === 0 ? (scheduleDrafts === 1 ? 'Schedule saved as a draft' : 'Schedules saved as drafts')
      : count === 1 ? `Task ${action}` : `Task ${action} for ${count} people`;
    const toast = problems.length ? `${summary}. ${problems.join('. ')}.` : summary;
    const to = created.length === 1 ? `/tasks/${created[0].id}` : forId ? `/tasks/for/${forId}` : '/tasks';
    navigate(to, { state: { toast, error: problems.length > 0 } });
  }

  return (
    <>
      <form onSubmit={submit} noValidate className="rounded-2xl border border-line bg-surface shadow-card">
        <div className="space-y-5 p-6 sm:p-8">
          <Field id="t-title" label="Title" error={errors.title}>
            <input id="t-title" value={v.title} onChange={(e) => set('title')(e.target.value)} maxLength={120} autoComplete="off" placeholder="e.g. Record a demo of the login screen" className={`field ${errors.title ? 'field-error' : ''}`} />
          </Field>

          <AssigneePicker people={people ? everyone : null} currentUserId={user?.id} value={v.assigneeIds}
            onChange={set('assigneeIds')} error={errors.assigneeIds} disabled={busy} />

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Field id="t-due" label="Due date" hint="Optional.">
              <DatePicker id="t-due" value={v.dueDate} onChange={set('dueDate')} min={today()} max="2100-12-31" placeholder="No due date" />
            </Field>
          </div>

          <AssignmentTiming value={timing} onChange={setTiming} error={errors.timing} disabled={busy} />

          <Field id="t-desc" label="Description" hint="Optional. Explain what needs to be done.">
            <textarea id="t-desc" value={v.description} onChange={(e) => set('description')(e.target.value)} rows={4} maxLength={4000} className="field resize-y" />
          </Field>

          <div>
            <p className="mb-1.5 text-sm font-semibold">Material</p>
            <p className="mb-3 text-[13px] text-muted">Add links or files that help the assignee complete the task.</p>
            <fieldset disabled={busy}>
              <MaterialEditor items={items} setItems={setItems} disabled={busy} />
            </fieldset>
          </div>

          {formError && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{formError}</p>}
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-line px-6 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p className="text-[13px] text-muted">{timing.scheduled ? 'Assignees receive the task and a notification at the scheduled time.' : 'Each person gets their own copy of the task and a notification as soon as you assign it.'}</p>
          <div className="flex flex-col-reverse gap-3 sm:flex-row">
            <Link to={forId ? `/tasks/for/${forId}` : '/tasks'} className="btn-line">Cancel</Link>
            <button type="submit" disabled={busy} className="btn-solid">
              {busy ? (timing.scheduled ? 'Scheduling…' : 'Assigning…') : timing.scheduled ? 'Schedule task' : v.assigneeIds.length > 1 ? `Assign to ${v.assigneeIds.length} people` : 'Assign task'}
            </button>
          </div>
        </div>
      </form>
    </>
  );
}
