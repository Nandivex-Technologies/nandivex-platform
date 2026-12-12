import { useCallback, useEffect, useState } from 'react';
import Modal from './Modal.jsx';
import { useToast } from './Toast.jsx';
import { apiBlob } from '../lib/api.js';
import { addIssueImage, removeIssueImage } from '../lib/teamApi.js';

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
export const MAX_IMAGES = 5;
const MAX_BYTES = 5 * 1024 * 1024;

/** The files that can be attached, and why any were left out. */
export function pickImages(fileList, room) {
  const files = [...fileList];
  const fit = files.filter((f) => IMAGE_TYPES.includes(f.type) && f.size <= MAX_BYTES);
  const problem = fit.length < files.length ? 'Only PNG, JPG, WebP or GIF images up to 5 MB can be added.'
    : fit.length > room ? `You can add up to ${MAX_IMAGES} images.` : '';
  return { images: fit.slice(0, Math.max(0, room)), problem };
}

export function Thumb({ path, name, onOpen }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let live = true;
    let made = '';
    apiBlob(path).then((blob) => { if (live && blob) { made = URL.createObjectURL(blob); setUrl(made); } }).catch(() => {});
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [path]);
  return (
    <button type="button" onClick={() => url && onOpen(url)} aria-label={`Open ${name}`} className="block aspect-video w-full overflow-hidden rounded-xl border border-line bg-tint/40">
      {url && <img src={url} alt={name} className="h-full w-full object-cover" />}
    </button>
  );
}

/** Screenshots on one issue. Only the person who raised the issue may add them, until it is closed; each person removes only their own. */
export default function IssueImages({ issue, userId, onChange, embedded = false }) {
  const toast = useToast();
  const [open, setOpen] = useState(null); // { url, name }
  const [busy, setBusy] = useState(false);
  const close = useCallback(() => setOpen(null), []);
  const closed = issue.status === 'closed';
  const canAdd = !closed && issue.reporterId === userId && issue.images.length < MAX_IMAGES;
  if (closed && !issue.images.length) return null;
  // Inside the description card there is nothing to show until an image exists or can be added.
  if (embedded && !issue.images.length && !canAdd) return null;

  async function run(action) {
    setBusy(true);
    try { await action(); } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  }

  function add(e) {
    const { images, problem } = pickImages(e.target.files, MAX_IMAGES - issue.images.length);
    e.target.value = '';
    if (problem) toast.error(problem);
    run(async () => { for (const file of images) onChange(await addIssueImage(issue.id, file)); });
  }

  return (
    <section className={embedded ? 'space-y-4 border-t border-line pt-5' : 'space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-8'}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={embedded ? 'text-sm font-semibold' : 'text-lg'}>Images</h2>
        {canAdd && (
          <label className={`btn-line cursor-pointer !py-2 text-[13px] ${busy ? 'pointer-events-none opacity-60' : ''}`}>
            {busy ? 'Please wait…' : 'Add images'}
            <input type="file" accept={IMAGE_TYPES.join(',')} multiple onChange={add} className="sr-only" />
          </label>
        )}
      </div>
      {!issue.images.length && !embedded && <p className="text-sm text-muted">No images yet.</p>}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {issue.images.map((img) => (
          <li key={img.id} className="min-w-0 space-y-1">
            <Thumb path={`/issues/${issue.id}/images/${img.id}`} name={img.name} onOpen={(url) => setOpen({ url, name: img.name })} />
            <div className="flex items-center justify-between gap-2 text-[12px] text-muted">
              <span className="truncate">{img.name}</span>
              {!closed && img.uploaderId === userId && <button type="button" disabled={busy} onClick={() => run(async () => onChange(await removeIssueImage(issue.id, img.id)))} className="font-semibold text-red-600">Remove</button>}
            </div>
          </li>
        ))}
      </ul>
      {open && (
        <Modal title={open.name} wide onClose={close}>
          <div className="min-h-0 overflow-auto p-4"><img src={open.url} alt={open.name} className="mx-auto max-w-full" /></div>
        </Modal>
      )}
    </section>
  );
}
