import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import ImagePicker from '../components/ImagePicker.jsx';
import { PRIORITIES } from '../components/IssueStatus.jsx';
import Select from '../components/Select.jsx';
import { useToast } from '../components/Toast.jsx';
import { addIssueImage, createIssue, listIssues } from '../lib/teamApi.js';

const label = 'mb-1.5 block text-sm font-semibold';

export default function IssueNew() {
  const toast = useToast();
  const navigate = useNavigate();
  const [areas, setAreas] = useState([]);
  const [draft, setDraft] = useState({ title: '', description: '', area: '', priority: 'normal' });
  const [images, setImages] = useState([]);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setDraft((d) => ({ ...d, [key]: e.target.value }));
  const ready = draft.area && draft.title.trim().length >= 3 && draft.description.trim().length >= 5;

  useEffect(() => { listIssues().then((d) => setAreas(d.areas.filter((a) => !d.myAreas.includes(a)))).catch((e) => toast.error(e.message)); }, [toast]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const { id } = await createIssue(draft);
      // The issue is saved even if an image fails; it can be added again from the issue page.
      try {
        for (const file of images) await addIssueImage(id, file);
        toast.success('Issue raised');
      } catch (err) {
        toast.error(`Issue raised, but an image was not added. ${err.message}`);
      }
      navigate(`/issues/${id}`, { replace: true });
    } catch (err) {
      toast.error(err.message);
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-5 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-8">
      <header>
        <h1 className="text-2xl">Report issue</h1>
        <p className="mt-1 text-sm text-muted">Say where the problem is and what happens.</p>
      </header>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)]">
        <div>
          <label htmlFor="i-area" className={label}>Area</label>
          <Select id="i-area" value={draft.area} onChange={(area) => setDraft((d) => ({ ...d, area }))} placeholder="Where is the problem?" options={areas.map((a) => ({ value: a, label: a }))} />
        </div>
        <div>
          <label htmlFor="i-title" className={label}>Title</label>
          <input id="i-title" value={draft.title} onChange={set('title')} maxLength={150} placeholder="A short line about the problem" className="field" />
        </div>
        <div>
          <label htmlFor="i-priority" className={label}>Priority</label>
          <Select id="i-priority" value={draft.priority} onChange={(priority) => setDraft((d) => ({ ...d, priority }))} options={PRIORITIES.map(([value, text]) => ({ value, label: text }))} />
        </div>
      </div>
      <div>
        <label htmlFor="i-desc" className={label}>Description</label>
        <textarea id="i-desc" value={draft.description} onChange={set('description')} rows={7} maxLength={4000} placeholder="What happened, and what should happen instead?" className="field resize-y" />
      </div>
      <ImagePicker images={images} setImages={setImages} />
      <div className="flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:justify-end">
        <Link to="/issues" className="btn-line justify-center">Cancel</Link>
        <button type="submit" disabled={busy || !ready} className="btn-solid">{busy ? 'Reporting…' : 'Report issue'}</button>
      </div>
    </form>
  );
}
