import { useEffect, useState } from 'react';
import Select from './Select.jsx';
import { useToast } from './Toast.jsx';
import { PRIORITIES } from './IssueStatus.jsx';
import { editIssue, listIssues } from '../lib/teamApi.js';

/** Correcting an issue in place: area, title and description; priority only for the person who raised it. */
export default function IssueEdit({ issue, userId, onClose, onSaved }) {
  const mine = issue.reporterId === userId;
  const toast = useToast();
  const [draft, setDraft] = useState({ title: issue.title, description: issue.description, area: issue.area, priority: issue.priority });
  const [areas, setAreas] = useState([issue.area]);
  const [busy, setBusy] = useState(false);
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  useEffect(() => { listIssues().then((d) => setAreas([...new Set([...d.areas, issue.area])])).catch((e) => toast.error(e.message)); }, [issue.area, toast]);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      onSaved(await editIssue(issue.id, draft));
      toast.success('Issue updated');
    } catch (err) {
      toast.error(err.message);
      setBusy(false);
    }
  }

  const label = 'mb-1.5 block text-sm font-semibold';
  return (
    <form onSubmit={save} className="space-y-5 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-8">
      <h2 className="text-lg">Edit {issue.code}</h2>
      <div className={`grid gap-4 ${mine ? 'sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)]' : 'sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]'}`}>
        <div><span className={label}>Area</span><Select value={draft.area} onChange={(area) => set({ area })} aria-label="Area" options={areas.map((a) => ({ value: a, label: a }))} /></div>
        <label><span className={label}>Title</span><input value={draft.title} onChange={(e) => set({ title: e.target.value })} maxLength={150} className="field" /></label>
        {mine && <div><span className={label}>Priority</span><Select value={draft.priority} onChange={(priority) => set({ priority })} aria-label="Priority" options={PRIORITIES.map(([value, text]) => ({ value, label: text }))} /></div>}
      </div>
      <label className="block"><span className={label}>Description</span><textarea value={draft.description} onChange={(e) => set({ description: e.target.value })} rows={6} maxLength={4000} className="field resize-y" /></label>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="button" onClick={onClose} className="btn-line justify-center">Cancel</button>
        <button type="submit" disabled={busy || draft.title.trim().length < 3 || draft.description.trim().length < 5} className="btn-solid">{busy ? 'Saving…' : 'Save changes'}</button>
      </div>
    </form>
  );
}
