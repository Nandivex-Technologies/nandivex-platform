import { useEffect, useState } from 'react';
import DatePicker from './DatePicker.jsx';
import Select from './Select.jsx';
import { useToast } from './Toast.jsx';
import { createTask, listAssignees } from '../lib/tasksApi.js';

const today = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

/** Give a task from the side panel, with the meeting still in view. Only for people allowed to assign; the server checks it again. */
export default function MeetingTask({ meetingTitle, invited, assignee, onClose }) {
  const toast = useToast();
  const [people, setPeople] = useState(null);
  const [draft, setDraft] = useState({ title: '', assigneeId: assignee ?? '', dueDate: '', description: `From the meeting "${meetingTitle}".` });
  const [busy, setBusy] = useState(false);
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  useEffect(() => {
    // People in the meeting first.
    const here = new Set(invited.map((p) => p.id));
    listAssignees().then((all) => setPeople([...all].sort((a, b) => here.has(b.id) - here.has(a.id)))).catch((e) => toast.error(e.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const task = await createTask({ ...draft, dueDate: draft.dueDate || null });
      toast.success(`Task given to ${task.assignee.name}.`);
      onClose();
    } catch (err) {
      toast.error(err.message);
      setBusy(false);
    }
  }
  const known = people?.some((p) => p.id === draft.assigneeId);

  return (
    <div data-scroll-panel="" className="min-h-0 flex-1 overflow-y-auto p-4">
      <p className="mb-4 text-[12.5px] text-muted">It goes to the Tasks page straight away.</p>
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold">What needs to be done?</span>
          <input value={draft.title} onChange={(e) => set({ title: e.target.value })} maxLength={120} autoFocus className="field" />
        </label>
        <div>
          <span className="mb-1.5 block text-sm font-semibold">For</span>
          <Select aria-label="For" value={known ? draft.assigneeId : ''} placeholder={people ? 'Choose a person' : 'Loading…'} options={(people ?? []).map((p) => ({ value: p.id, label: p.name }))} onChange={(assigneeId) => set({ assigneeId })} />
        </div>
        <div>
          <span className="mb-1.5 block text-sm font-semibold">Due date <span className="font-normal text-muted">(optional)</span></span>
          <DatePicker value={draft.dueDate} onChange={(dueDate) => set({ dueDate })} min={today()} />
        </div>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold">Details <span className="font-normal text-muted">(optional)</span></span>
          <textarea value={draft.description} onChange={(e) => set({ description: e.target.value })} rows={4} maxLength={4000} className="field resize-y" />
        </label>
        <button type="submit" disabled={busy || draft.title.trim().length < 2 || !known} className="btn-solid w-full justify-center">{busy ? 'Assigning…' : 'Assign task'}</button>
      </form>
    </div>
  );
}
