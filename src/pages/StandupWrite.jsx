import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import Select from '../components/Select.jsx';
import { useToast } from '../components/Toast.jsx';
import { isSuperAdmin, useSession } from '../lib/session.jsx';
import { fmtDate } from '../lib/taskRules.js';
import { addStandupImage, getStandups, removeStandupImage, saveStandup } from '../lib/teamApi.js';
import { MAX_IMAGES, Thumb } from '../components/IssueImages.jsx';
import ImagePicker from '../components/ImagePicker.jsx';
import Modal from '../components/Modal.jsx';
import { STATUSES } from './Standup.jsx';

const card = 'rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-8';
const blank = () => ({ title: '', status: 'DONE' });
const toDraft = (mine) => ({ items: mine?.items.length ? mine.items : [blank()], plan: mine?.plan ?? '', blockers: mine?.blockers ?? '' });

/** My update for today: written once, editable until the day ends. */
function MyUpdate({ mine, previous }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [draft, setDraft] = useState(() => toDraft(mine));
  const [busy, setBusy] = useState(false);
  const [kept, setKept] = useState(mine?.images ?? []); // pictures already saved with today's update
  const [added, setAdded] = useState([]); // new pictures, sent after the update is saved
  const [open, setOpen] = useState(null); // { url, name } of a saved picture shown large
  const setItem = (index, patch) => setDraft((d) => ({ ...d, items: d.items.map((it, i) => (i === index ? { ...it, ...patch } : it)) }));

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await saveStandup({ ...draft, items: draft.items.filter((i) => i.title.trim()) });
    } catch (err) {
      toast.error(err.message);
      setBusy(false);
      return;
    }
    // The update exists now, so pictures can be attached. Each one that goes through leaves the list, so a retry never sends it twice.
    const removed = (mine?.images ?? []).filter((img) => !kept.some((k) => k.id === img.id));
    let failed = '';
    for (const img of removed) {
      try { await removeStandupImage(img.id); } catch (err) { failed = err.message; }
    }
    for (const file of added) {
      try { await addStandupImage(file); setAdded((list) => list.filter((f) => f !== file)); } catch (err) { failed = err.message; }
    }
    if (failed) {
      toast.error(`Standup saved, but some images were not updated: ${failed}`);
      setBusy(false);
      return;
    }
    toast.success('Standup saved.');
    navigate('/standup', { replace: true });
  }

  return (
    <form onSubmit={save} className={`${card} space-y-5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl">My update for today</h1>
        {mine && <span className="rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700">Submitted</span>}
      </div>

      {previous && (
        <div className="rounded-xl bg-tint px-4 py-3">
          <p className="text-[11px] font-bold uppercase tracking-wide text-accent-dark">You planned on {fmtDate(`${previous.date}T00:00:00`)}</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-[14px]">{previous.plan}</p>
        </div>
      )}

      <fieldset className="space-y-2">
        <legend className="mb-1.5 text-sm font-semibold">What did you do today?</legend>
        {draft.items.map((item, i) => (
          <div key={i} className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input value={item.title} onChange={(e) => setItem(i, { title: e.target.value })} maxLength={200} placeholder="One piece of work" aria-label={`Work ${i + 1}`} className="field min-w-0 flex-1" />
            <div className="flex items-center gap-2">
              <Select value={item.status} onChange={(status) => setItem(i, { status })} aria-label={`Status of work ${i + 1}`} options={STATUSES.map(([value, label]) => ({ value, label }))} className="flex-1 sm:w-40 sm:flex-none" />
              {draft.items.length > 1 && <button type="button" onClick={() => setDraft((d) => ({ ...d, items: d.items.filter((_, x) => x !== i) }))} aria-label={`Remove work ${i + 1}`} className="grid h-9 w-9 flex-none place-items-center rounded-full text-muted transition hover:bg-tint hover:text-red-600">✕</button>}
            </div>
          </div>
        ))}
        {draft.items.length < 20 && <button type="button" onClick={() => setDraft((d) => ({ ...d, items: [...d.items, blank()] }))} className="text-[13px] font-semibold text-accent hover:text-accent-dark">+ Add another</button>}
      </fieldset>

      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold">What will you do next? <span className="font-normal text-muted">(optional)</span></span>
        <textarea value={draft.plan} onChange={(e) => setDraft((d) => ({ ...d, plan: e.target.value }))} rows={3} maxLength={2000} className="field resize-y" />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold">Blockers or changes to availability <span className="font-normal text-muted">(optional)</span></span>
        <textarea value={draft.blockers} onChange={(e) => setDraft((d) => ({ ...d, blockers: e.target.value }))} rows={2} maxLength={2000} className="field resize-y" />
      </label>
      {kept.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" aria-label="Saved images">
          {kept.map((img) => (
            <li key={img.id} className="relative min-w-0">
              <Thumb path={`/standups/images/${img.id}`} name={img.name} onOpen={(url) => setOpen({ url, name: img.name })} />
              <button type="button" onClick={() => setKept((list) => list.filter((k) => k.id !== img.id))} aria-label={`Remove ${img.name}`} className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-night/70 text-white transition hover:bg-red-600">✕</button>
              <p className="mt-1 truncate text-[12px] text-muted">{img.name}</p>
            </li>
          ))}
        </ul>
      )}
      <ImagePicker images={added} setImages={setAdded} max={MAX_IMAGES - kept.length} />
      {open && (
        <Modal title={open.name} wide onClose={() => setOpen(null)}>
          <div className="min-h-0 overflow-auto p-4"><img src={open.url} alt={open.name} className="mx-auto max-w-full" /></div>
        </Modal>
      )}
      <div className="flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:justify-end">
        <Link to="/standup" className="btn-line justify-center">Cancel</Link>
        <button type="submit" disabled={busy || !draft.items.some((i) => i.title.trim())} className="btn-solid w-full sm:w-auto">{busy ? 'Saving…' : mine ? 'Save changes' : 'Post update'}</button>
      </div>
    </form>
  );
}

export default function StandupWrite() {
  const { user } = useSession();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { getStandups().then(setData).catch((e) => setError(e.message)); }, []);
  if (isSuperAdmin(user)) return <Navigate to="/standup" replace />;
  if (error) return <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>;
  return data ? <MyUpdate mine={data.mine} previous={data.previous} /> : <LoadingSkeleton />;
}
