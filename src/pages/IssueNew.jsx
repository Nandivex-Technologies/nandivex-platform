import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { IMAGE_TYPES, MAX_IMAGES, pickImages } from '../components/IssueImages.jsx';
import { PRIORITIES } from '../components/IssueStatus.jsx';
import Modal from '../components/Modal.jsx';
import Select from '../components/Select.jsx';
import { useToast } from '../components/Toast.jsx';
import { addIssueImage, createIssue, listIssues } from '../lib/teamApi.js';

const label = 'mb-1.5 block text-sm font-semibold';

function Preview({ file, onRemove, onOpen }) {
  // Made inside the effect, so a re-run never leaves the image pointing at a revoked address.
  const [url, setUrl] = useState('');
  useEffect(() => {
    const made = URL.createObjectURL(file);
    // A blob: address has nothing to encode; encoding it makes sure it can only ever be read as an address.
    setUrl(encodeURI(made));
    return () => URL.revokeObjectURL(made);
  }, [file]);
  return (
    <li className="relative min-w-0">
      <button type="button" onClick={() => url && onOpen({ url, name: file.name })} aria-label={`Open ${file.name}`} className="block w-full cursor-zoom-in">
        <img src={url || undefined} alt={file.name} className="aspect-video w-full rounded-xl border border-line bg-tint/40 object-cover" />
      </button>
      <button type="button" onClick={onRemove} aria-label={`Remove ${file.name}`} className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-night/70 text-white transition hover:bg-red-600">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
      <p className="mt-1 truncate text-[12px] text-muted">{file.name}</p>
    </li>
  );
}

export default function IssueNew() {
  const toast = useToast();
  const navigate = useNavigate();
  const [areas, setAreas] = useState([]);
  const [draft, setDraft] = useState({ title: '', description: '', area: '', priority: 'normal' });
  const [images, setImages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(null); // { url, name } of the image shown large
  const close = useCallback(() => setOpen(null), []);
  const set = (key) => (e) => setDraft((d) => ({ ...d, [key]: e.target.value }));
  const ready = draft.area && draft.title.trim().length >= 3 && draft.description.trim().length >= 5;

  useEffect(() => { listIssues().then((d) => setAreas(d.areas.filter((a) => !d.myAreas.includes(a)))).catch((e) => toast.error(e.message)); }, [toast]);

  function pick(e) {
    const { images: added, problem } = pickImages(e.target.files, MAX_IMAGES - images.length);
    e.target.value = '';
    if (problem) toast.error(problem);
    setImages((list) => [...list, ...added]);
  }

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
      <div>
        <span className={label}>Images <span className="font-normal text-muted">(optional, up to {MAX_IMAGES}, 5 MB each)</span></span>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {images.map((file, index) => <Preview key={`${file.name}-${file.size}-${index}`} file={file} onOpen={setOpen} onRemove={() => setImages((list) => list.filter((_, i) => i !== index))} />)}
          {images.length < MAX_IMAGES && (
            <li>
              <label className="grid aspect-video w-full cursor-pointer place-items-center rounded-xl border-2 border-dashed border-line text-[13px] font-semibold text-muted transition hover:border-accent hover:text-accent focus-within:border-accent">
                + Add images
                <input type="file" accept={IMAGE_TYPES.join(',')} multiple onChange={pick} className="sr-only" />
              </label>
            </li>
          )}
        </ul>
      </div>
      <div className="flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:justify-end">
        <Link to="/issues" className="btn-line justify-center">Cancel</Link>
        <button type="submit" disabled={busy || !ready} className="btn-solid">{busy ? 'Reporting…' : 'Report issue'}</button>
      </div>
      {open && (
        <Modal title={open.name} wide onClose={close}>
          <div className="min-h-0 overflow-auto p-4"><img src={open.url} alt={open.name} className="mx-auto max-w-full" /></div>
        </Modal>
      )}
    </form>
  );
}
