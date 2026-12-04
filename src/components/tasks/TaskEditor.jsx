import { useRef, useState } from 'react';
import DatePicker from '../DatePicker.jsx';
import AssignmentTiming from './AssignmentTiming.jsx';
import { MaterialEditor } from './TaskParts.jsx';
import { assignmentFields, assignmentTime, fileType, today } from '../../lib/taskRules.js';
import { discardMaterialFiles, stageMaterialFile, updateTask } from '../../lib/tasksApi.js';

export default function TaskEditor({ task, onSave, onDiscard }) {
  const [details, setDetails] = useState({ title: task.title, description: task.description, dueDate: task.dueDate || '' });
  const [timing, setTiming] = useState(() => assignmentFields(task.scheduledAt));
  const [timingError, setTimingError] = useState('');
  const [items, setItems] = useState(() => task.brief.map((item) => ({ ...item, key: item.id })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const staged = useRef(new Set());
  const canEditMaterial = task.status !== 'approved';
  const set = (name, value) => setDetails((current) => ({ ...current, [name]: value }));

  async function save(event) {
    event.preventDefault();
    if (busy || stale) return;
    if (details.title.trim().length < 2) {
      setError('Give the task a title of at least 2 characters.');
      return;
    }
    const assignment = task.scheduledAt ? assignmentTime(timing, details.dueDate) : {};
    setTimingError(assignment.error || '');
    if (assignment.error) return;
    setBusy(true);
    setError('');
    try {
      const files = items.filter((item) => item.file);
      const discarded = [...staged.current].filter((id) => !files.some((item) => item.uploadId === id));
      if (discarded.length) {
        await discardMaterialFiles(task.id, discarded);
        for (const id of discarded) staged.current.delete(id);
      }
      for (const item of files) {
        staged.current.add(item.uploadId);
        await stageMaterialFile(task.id, item.uploadId, item.file, fileType(item.file));
      }
      const values = {
        title: details.title.trim(), description: details.description.trim(),
        dueDate: details.dueDate || null, reviewVersion: task.reviewVersion,
      };
      if (task.scheduledAt) values.scheduledAt = assignment.scheduledAt;
      if (canEditMaterial) {
        values.material = items.map(({ id, kind, text, url, description, uploadId }) => ({ id, kind, text, url, description, uploadId }));
      }
      onSave(await updateTask(task.id, values));
    } catch (err) {
      setError(err.message);
      if (err.status === 409) setStale(true);
    } finally {
      setBusy(false);
    }
  }

  function discard() {
    if (staged.current.size) discardMaterialFiles(task.id, [...staged.current]).catch(() => {});
    onDiscard(stale);
  }

  return (
    <form noValidate onSubmit={save} className="space-y-5 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-8">
      <header>
        <h1 className="text-2xl">Edit task</h1>
        <p className="mt-1 text-sm text-muted">{task.scheduledAt ? 'Save to update when this task is sent to the assignee.' : 'The assignee will see your changes after you save.'}</p>
      </header>
      <fieldset disabled={busy || stale} className="space-y-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div>
            <label htmlFor="e-title" className="mb-1.5 block text-sm font-semibold">Title</label>
            <input id="e-title" value={details.title} onChange={(event) => set('title', event.target.value)} maxLength={120} className="field" />
          </div>
          <div>
            <label htmlFor="e-due" className="mb-1.5 block text-sm font-semibold">Due date</label>
            <DatePicker id="e-due" value={details.dueDate} onChange={(value) => set('dueDate', value)} min={today()} max="2100-12-31" placeholder="No due date" />
          </div>
        </div>
        {task.scheduledAt && <AssignmentTiming value={timing} onChange={setTiming} error={timingError} />}
        <div>
          <label htmlFor="e-desc" className="mb-1.5 block text-sm font-semibold">Description</label>
          <textarea id="e-desc" value={details.description} onChange={(event) => set('description', event.target.value)} rows={4} maxLength={4000} className="field resize-y" />
        </div>
        {canEditMaterial && (
          <section aria-labelledby="edit-material-heading" className="space-y-3 border-t border-line pt-5">
            <h2 id="edit-material-heading" className="text-lg">Material</h2>
            <MaterialEditor taskId={task.id} items={items} setItems={setItems} disabled={busy || stale} version={task.reviewVersion} />
          </section>
        )}
      </fieldset>
      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-sm text-red-600">{error}</p>}
      <div className="flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:justify-end">
        <button type="button" onClick={discard} disabled={busy} className="btn-line">Discard changes</button>
        <button type="submit" disabled={busy || stale} className="btn-solid">{busy ? 'Saving…' : 'Save changes'}</button>
      </div>
    </form>
  );
}
