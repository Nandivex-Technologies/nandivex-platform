import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AdminLayout from '../components/admin/AdminLayout.jsx';
import Dialog from '../components/admin/Dialog.jsx';
import Avatar from '../components/Avatar.jsx';
import ReactionIcon, { REACTION_CHARS } from '../components/ReactionIcon.jsx';
import Select from '../components/Select.jsx';
import { useToast } from '../components/Toast.jsx';
import { isManager, useSession } from '../lib/session.jsx';
import { addComment, addUpdateImage, deleteComment, deleteUpdate, deleteUpdateImage, fetchUpdateImage, listComments, listUpdates, saveUpdate, toggleReaction } from '../lib/updatesApi.js';

/* Daily updates. Everyone writes what they did, what is next and what is blocking them, one entry per day
   (today or yesterday). The form opens from the Add update button; the page itself shows what the others posted. */

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const shift = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return ymd(d); };
const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const longDay = (s) => parseYmd(s).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' });
const timeOf = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
function dayLabel(s) {
  if (s === shift(0)) return `Today, ${longDay(s)}`;
  if (s === shift(-1)) return `Yesterday, ${longDay(s)}`;
  return longDay(s);
}

const avatarClass = 'grid h-10 w-10 flex-none place-items-center overflow-hidden rounded-full bg-accent font-display text-sm font-bold text-white';
const PlusIcon = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;

function Part({ label, children }) {
  if (!children) return null;
  return (
    <div>
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p className="mt-0.5 whitespace-pre-wrap break-words text-[14px] leading-relaxed">{children}</p>
    </div>
  );
}

const MAX_IMAGES = 6;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const imageCache = new Map();

/** A picture of an update. Fetched once (it needs the session cookie) and shown from an object URL. */
function UpdateImage({ id, className = '', onOpen, fit = 'cover' }) {
  const [src, setSrc] = useState(imageCache.get(id) || null);
  useEffect(() => {
    if (imageCache.has(id)) { setSrc(imageCache.get(id)); return undefined; }
    let live = true;
    fetchUpdateImage(id).then((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      imageCache.set(id, url);
      if (live) setSrc(url);
    }).catch(() => {});
    return () => { live = false; };
  }, [id]);
  if (!src) return <div className={`${className} animate-pulse bg-soft`} />;
  const img = <img src={src} alt="Attached to the update" className={`${className} ${fit === 'contain' ? 'object-contain' : 'object-cover'}`} />;
  return onOpen ? <button type="button" onClick={() => onOpen(src)} className="block overflow-hidden rounded-xl">{img}</button> : img;
}

const EMOJIS = REACTION_CHARS;

/** A fixed-size card. Text is cut short; the full update opens on click. */
function UpdateCard({ update, onOpen }) {
  const n = update.images.length;
  const textless = !update.done && !update.plan && !update.blockers;
  const total = update.reactions.reduce((sum, r) => sum + r.count, 0);
  return (
    <article
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } }}
      className="flex h-72 cursor-pointer flex-col rounded-2xl border border-line bg-surface p-5 shadow-card transition hover:border-accent/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
    >
      <header className="flex items-center gap-3">
        <Avatar user={update.person} path={`/employees/${update.person.id}/photo`} className={avatarClass} />
        <div className="min-w-0">
          <p className="truncate font-semibold">{update.person.name}</p>
          <p className="truncate text-xs text-muted">{update.person.role} · {timeOf(update.updatedAt)}</p>
        </div>
      </header>
      <div className="mt-3 min-h-0 flex-1 space-y-2 overflow-hidden">
        {update.done && <p className="line-clamp-3 whitespace-pre-wrap break-words text-[14px] leading-relaxed">{update.done}</p>}
        {update.plan && <p className="line-clamp-2 break-words text-[13px] text-muted"><span className="font-semibold">Next:</span> {update.plan}</p>}
        {update.blockers && <p className="line-clamp-2 break-words text-[13px] text-red-600"><span className="font-semibold">Blocked:</span> {update.blockers}</p>}
        {n > 0 && (
          <div className={`relative ${textless ? 'h-full' : 'h-20'}`}>
            <UpdateImage id={update.images[0].id} className="h-full w-full rounded-xl" />
            {n > 1 && <span className="absolute bottom-1.5 right-1.5 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">+{n - 1}</span>}
          </div>
        )}
      </div>
      <footer className="mt-3 flex items-center justify-between border-t border-line pt-3 text-xs text-muted">
        <span className="flex items-center gap-1">
          {update.reactions.slice(0, 3).map((r) => <ReactionIcon key={r.emoji} char={r.emoji} size={20} />)}
          {total > 0 ? <span className="ml-0.5 font-semibold">{total}</span> : <span>React</span>}
        </span>
        <span>{update.commentCount > 0 ? `${update.commentCount} comment${update.commentCount === 1 ? '' : 's'}` : 'Comment'}</span>
      </footer>
    </article>
  );
}

const ChevronIcon = ({ dir }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={dir === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} /></svg>
);

/** The pictures of one update, one at a time, on a dark stage. */
function Gallery({ images }) {
  const [i, setI] = useState(0);
  const n = images.length;
  const go = (d) => setI((v) => (v + d + n) % n);
  return (
    <div className="relative flex h-64 items-center justify-center bg-night sm:h-auto sm:min-h-0 sm:flex-1">
      <UpdateImage key={images[i].id} id={images[i].id} fit="contain" className="h-full w-full" />
      {n > 1 && (
        <>
          <button type="button" onClick={() => go(-1)} aria-label="Previous picture" className="absolute left-3 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-night shadow-card transition hover:bg-white"><ChevronIcon dir="left" /></button>
          <button type="button" onClick={() => go(1)} aria-label="Next picture" className="absolute right-3 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-night shadow-card transition hover:bg-white"><ChevronIcon dir="right" /></button>
          <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/50 px-3 py-1.5 backdrop-blur">
            {images.map((img, k) => (
              <button key={img.id} type="button" onClick={() => setI(k)} aria-label={`Picture ${k + 1}`} className={`h-1.5 rounded-full transition-all ${k === i ? 'w-5 bg-white' : 'w-1.5 bg-white/50'}`} />
            ))}
          </div>
          <span className="absolute right-3 top-3 rounded-full bg-black/50 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur">{i + 1} / {n}</span>
        </>
      )}
    </div>
  );
}

/** One update in full: pictures on the left, then the text, reactions and comments. */
function UpdateDetail({ update, me, onPatch, onClose }) {
  const toast = useToast();
  const [comments, setComments] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const hasImages = update.images.length > 0;
  const hasText = !!(update.done || update.plan || update.blockers);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [onClose]);

  useEffect(() => {
    let live = true;
    listComments(update.id).then((c) => { if (live) setComments(c); }).catch((err) => toast.error(err.message));
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [update.id]);

  async function react(emoji) {
    try { onPatch(update.id, { reactions: await toggleReaction(update.id, emoji) }); }
    catch (err) { toast.error(err.message); }
  }

  async function send(e) {
    e.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    try {
      const c = await addComment(update.id, body);
      setComments((list) => [...(list || []), c]);
      onPatch(update.id, { commentCount: update.commentCount + 1 });
      setText('');
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  }

  async function remove(id) {
    try {
      await deleteComment(id);
      setComments((list) => list.filter((c) => c.id !== id));
      onPatch(update.id, { commentCount: Math.max(0, update.commentCount - 1) });
    } catch (err) { toast.error(err.message); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-night/60 p-0 backdrop-blur-sm sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Update" className={`page-in flex h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-surface shadow-lift sm:h-[min(86vh,760px)] sm:rounded-3xl ${hasImages ? 'sm:max-w-5xl sm:flex-row' : 'sm:max-w-xl'}`}>
        {hasImages && <div className="flex flex-none flex-col sm:min-h-0 sm:flex-1 sm:basis-[58%]"><Gallery images={update.images} /></div>}

        <div className={`flex min-h-0 flex-1 flex-col ${hasImages ? 'sm:basis-[42%] sm:flex-none sm:w-[42%]' : ''}`}>
          <header className="flex items-center gap-3 border-b border-line px-5 py-4">
            <Avatar user={update.person} path={`/employees/${update.person.id}/photo`} className={avatarClass} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold leading-tight">{update.person.name}</p>
              <p className="truncate text-xs text-muted">{update.person.role} · {dayLabel(update.date)} · {timeOf(update.updatedAt)}</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 flex-none place-items-center rounded-full text-muted transition hover:bg-tint hover:text-accent">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto">
            <section className="space-y-5 px-5 py-5">
            {hasText && (
              <div className="space-y-4">
                {update.done && <div><p className="text-[11px] font-bold uppercase tracking-wider text-muted">Done</p><p className="mt-1 whitespace-pre-wrap break-words text-[15px] leading-relaxed">{update.done}</p></div>}
                {update.plan && <div><p className="text-[11px] font-bold uppercase tracking-wider text-muted">Next</p><p className="mt-1 whitespace-pre-wrap break-words text-[14px] leading-relaxed text-muted">{update.plan}</p></div>}
                {update.blockers && (
                  <div className="rounded-xl border border-red-500/20 bg-red-500/5 px-3.5 py-2.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-red-600">Blockers</p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-[14px] leading-relaxed">{update.blockers}</p>
                  </div>
                )}
              </div>
            )}

              <div className="flex flex-wrap gap-1.5">
              {EMOJIS.map((emoji) => {
                const r = update.reactions.find((x) => x.emoji === emoji);
                return (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => react(emoji)}
                    aria-pressed={!!r?.mine}
                    className={`group flex items-center gap-1.5 rounded-full border px-2.5 py-1 transition ${r?.mine ? 'border-accent bg-tint text-accent' : 'border-line hover:bg-soft'}`}
                  >
                    <ReactionIcon char={emoji} size={26} className="transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:scale-125" />
                    {r && <span className="text-xs font-semibold">{r.count}</span>}
                  </button>
                );
              })}
              </div>
            </section>
            <section className="min-h-[40%] space-y-3 border-t border-line bg-soft/70 px-5 py-5">
              <p className="text-sm font-semibold">Comments{update.commentCount > 0 ? <span className="ml-1.5 rounded-full bg-surface px-2 py-0.5 text-xs text-muted">{update.commentCount}</span> : ''}</p>
              {!comments && <p className="text-sm text-muted">Loading…</p>}
              {comments && comments.length === 0 && <p className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-sm text-muted">No comments yet. Say something nice.</p>}
              {comments && comments.map((c) => (
                <div key={c.id} className="group/c flex gap-2.5">
                  <Avatar user={c.person} path={`/employees/${c.person.id}/photo`} className={`${avatarClass} !h-8 !w-8 !text-xs`} />
                  <div className="min-w-0 flex-1">
                    <div className="inline-block max-w-full rounded-2xl rounded-tl-md bg-surface px-3.5 py-2 shadow-card">
                      <p className="text-[13px] font-semibold">{c.person.name}</p>
                      <p className="whitespace-pre-wrap break-words text-[14px] leading-snug">{c.body}</p>
                    </div>
                    <p className="mt-0.5 flex items-center gap-3 px-1 text-[11px] text-muted">
                      {timeOf(c.createdAt)}
                      {(c.person.id === me?.id || isManager(me)) && <button type="button" onClick={() => remove(c.id)} className="font-semibold hover:text-red-600">Delete</button>}
                    </p>
                  </div>
                </div>
              ))}
            </section>
          </div>

          <div className="border-t border-line bg-surface px-5 py-3.5">
            <form onSubmit={send} className="flex items-center gap-2">
              <input className="field flex-1" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Write a comment" aria-label="Write a comment" />
              <button type="submit" disabled={busy || !text.trim()} className="btn-solid flex-none !py-2.5 text-[13px]">Send</button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Write or change the signed-in person's update for today or yesterday. Opening a day that already has one edits it. */
function UpdateForm({ existing, onSaved, onDeleted, onCancel }) {
  const toast = useToast();
  const [date, setDate] = useState(shift(0));
  const first = existing.get(shift(0));
  const [done, setDone] = useState(first?.done || '');
  const [plan, setPlan] = useState(first?.plan || '');
  const [blockers, setBlockers] = useState(first?.blockers || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Pictures already on the update (some may be marked for removal) and new ones chosen in this form.
  const [kept, setKept] = useState(first?.images || []);
  const [removed, setRemoved] = useState([]);
  const [added, setAdded] = useState([]);
  const picker = useRef(null);
  const total = kept.length - removed.length + added.length;

  function pick(e) {
    const files = [...e.target.files];
    e.target.value = '';
    const room = MAX_IMAGES - total;
    const ok = files.filter((f) => IMAGE_TYPES.includes(f.type) && f.size <= MAX_IMAGE_BYTES);
    if (ok.length < files.length) setError('Pictures must be JPG, PNG, WebP or GIF, up to 8 MB each.');
    else if (files.length > room) setError(`You can add up to ${MAX_IMAGES} pictures.`);
    else setError('');
    setAdded((a) => [...a, ...ok.slice(0, Math.max(room, 0)).map((file) => ({ file, url: URL.createObjectURL(file) }))]);
  }

  // Switching the day loads what was already written for that day, so nothing is overwritten by accident.
  function pickDay(next) {
    setDate(next);
    setConfirmDelete(false);
    const found = existing.get(next);
    setDone(found?.done || ''); setPlan(found?.plan || ''); setBlockers(found?.blockers || '');
    setKept(found?.images || []); setRemoved([]); setAdded([]); setError('');
  }
  const has = existing.has(date);

  async function submit(e) {
    e.preventDefault();
    if (!done.trim() && !plan.trim() && !blockers.trim() && total === 0) { setError('Write something or add a picture.'); return; }
    setBusy(true); setError('');
    try {
      await saveUpdate(date, { done, plan, blockers, hasImages: total > 0 });
      // New pictures go up first, so an update never ends up empty while the old ones are removed.
      for (const a of added) await addUpdateImage(date, a.file);
      for (const id of removed) await deleteUpdateImage(id);
      toast.success(has ? 'Update saved' : 'Update posted');
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  }

  async function remove() {
    setBusy(true);
    try { await deleteUpdate(date); toast.success('Update deleted'); onDeleted(); }
    catch (err) { setError(err.message); setBusy(false); setConfirmDelete(false); }
  }

  const days = [[shift(0), 'Today'], [shift(-1), 'Yesterday']];
  const dayBtn = (active) => `rounded-lg border px-3 py-1.5 text-[13px] font-semibold transition ${active ? 'border-accent bg-tint text-accent-dark' : 'border-line text-muted hover:text-ink'}`;
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="flex gap-2" role="group" aria-label="Day">
        {days.map(([d, label]) => <button key={d} type="button" onClick={() => pickDay(d)} className={dayBtn(date === d)} aria-pressed={date === d}>{label}</button>)}
      </div>
      <div>
        <label htmlFor="u-done" className="mb-1.5 block text-[13px] font-semibold">What did you work on? <span className="font-normal text-muted">(optional with a picture)</span></label>
        <textarea id="u-done" value={done} onChange={(e) => setDone(e.target.value)} rows={5} maxLength={4000} className="field resize-y" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="u-plan" className="mb-1.5 block text-[13px] font-semibold">What is next? <span className="font-normal text-muted">(optional)</span></label>
          <textarea id="u-plan" value={plan} onChange={(e) => setPlan(e.target.value)} rows={3} maxLength={4000} className="field resize-y" />
        </div>
        <div>
          <label htmlFor="u-blk" className="mb-1.5 block text-[13px] font-semibold">Blockers <span className="font-normal text-muted">(optional)</span></label>
          <textarea id="u-blk" value={blockers} onChange={(e) => setBlockers(e.target.value)} rows={3} maxLength={2000} className="field resize-y" />
        </div>
      </div>

      <div>
        <p className="mb-1.5 text-[13px] font-semibold">Pictures <span className="font-normal text-muted">(optional)</span></p>
        <div className="flex flex-wrap gap-2">
          {kept.filter((i) => !removed.includes(i.id)).map((i) => (
            <div key={i.id} className="relative">
              <UpdateImage id={i.id} className="h-20 w-20 rounded-xl" />
              <button type="button" onClick={() => setRemoved((r) => [...r, i.id])} aria-label="Remove picture" className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-ink text-xs leading-none text-white">×</button>
            </div>
          ))}
          {added.map((a, n) => (
            <div key={a.url} className="relative">
              <img src={a.url} alt="" className="h-20 w-20 rounded-xl object-cover" />
              <button type="button" onClick={() => setAdded((list) => list.filter((_, k) => k !== n))} aria-label="Remove picture" className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-ink text-xs leading-none text-white">×</button>
            </div>
          ))}
          {total < MAX_IMAGES && (
            <button type="button" onClick={() => picker.current?.click()} className="grid h-20 w-20 place-items-center rounded-xl border border-dashed border-line text-muted transition hover:border-accent hover:text-accent" aria-label="Add pictures"><PlusIcon /></button>
          )}
        </div>
        <input ref={picker} type="file" accept={IMAGE_TYPES.join(',')} multiple onChange={pick} className="hidden" />
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <div>
          {has && (confirmDelete
            ? <span className="flex items-center gap-3 text-[13px]"><button type="button" onClick={remove} disabled={busy} className="font-semibold text-red-600 hover:underline">Yes, delete</button><button type="button" onClick={() => setConfirmDelete(false)} className="text-muted hover:text-ink">Keep</button></span>
            : <button type="button" onClick={() => setConfirmDelete(true)} className="text-[13px] font-semibold text-red-600 hover:underline">Delete update</button>)}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className="btn-line !py-2.5 text-[13px]">Cancel</button>
          <button type="submit" disabled={busy} className="btn-solid !py-2.5 text-[13px]">{busy ? 'Saving…' : has ? 'Save' : 'Post'}</button>
        </div>
      </div>
    </form>
  );
}

export default function Updates() {
  const { user } = useSession();
  const [updates, setUpdates] = useState(null);
  const [next, setNext] = useState(null);
  const [error, setError] = useState('');
  const [person, setPerson] = useState('');
  const [writing, setWriting] = useState(false);
  const [open, setOpen] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const refresh = useCallback(() => {
    listUpdates().then((r) => { setUpdates(r.updates); setNext(r.next); setError(''); }).catch((err) => setError(err.message));
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  async function more() {
    setLoadingMore(true);
    try { const r = await listUpdates({ before: next }); setUpdates((u) => [...u, ...r.updates]); setNext(r.next); }
    catch (err) { setError(err.message); } finally { setLoadingMore(false); }
  }

  const mineByDay = useMemo(() => new Map((updates || []).filter((u) => u.person.id === user?.id).map((u) => [u.date, u])), [updates, user]);
  const others = useMemo(() => (updates || []).filter((u) => u.person.id !== user?.id), [updates, user]);
  const people = useMemo(() => {
    const m = new Map();
    for (const u of others) m.set(u.person.id, u.person.name);
    return [...m].sort((a, b) => a[1].localeCompare(b[1]));
  }, [others]);

  const groups = useMemo(() => {
    const byDay = new Map();
    for (const u of others) {
      if (person && u.person.id !== person) continue;
      if (!byDay.has(u.date)) byDay.set(u.date, []);
      byDay.get(u.date).push(u);
    }
    return [...byDay];
  }, [others, person]);

  const openUpdate = open ? (updates || []).find((u) => u.id === open) : null;
  const patch = (id, change) => setUpdates((list) => list.map((u) => (u.id === id ? { ...u, ...change } : u)));

  const close = () => setWriting(false);
  const done = () => { setWriting(false); refresh(); };
  const postedToday = mineByDay.has(shift(0));

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl">Daily updates</h1>
            <p className="mt-1 text-sm text-muted">What everyone else did and plans to do.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {people.length > 1 && (
              <div className="w-52">
                <Select compact value={person} onChange={setPerson} aria-label="Filter by person" placeholder="All people" clearLabel="All people" options={people.map(([id, name]) => ({ value: id, label: name }))} />
              </div>
            )}
            <button type="button" onClick={() => setWriting(true)} className="btn-solid flex-none !py-2.5 text-[13px]"><PlusIcon /> {postedToday ? 'Edit my update' : 'Add update'}</button>
          </div>
        </div>

        {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
        {!updates && !error && <p className="p-8 text-center text-sm text-muted">Loading…</p>}
        {updates && groups.length === 0 && (
          <div className="rounded-2xl border border-line bg-surface p-10 text-center shadow-card">
            <p className="font-display text-lg font-bold">No updates yet</p>
            <p className="mt-1 text-sm text-muted">Nobody else has posted anything yet.</p>
          </div>
        )}
        {groups.map(([day, items]) => (
          <section key={day} className="space-y-3">
            <h2 className="text-sm font-semibold text-muted">{dayLabel(day)}</h2>
            <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {items.map((u) => <UpdateCard key={u.id} update={u} onOpen={() => setOpen(u.id)} />)}
            </div>
          </section>
        ))}
        {next && <div className="text-center"><button type="button" onClick={more} disabled={loadingMore} className="btn-line !py-2.5 text-[13px]">{loadingMore ? 'Loading…' : 'Show older'}</button></div>}
      </div>

      {openUpdate && <UpdateDetail update={openUpdate} me={user} onPatch={patch} onClose={() => setOpen(null)} />}

      {writing && (
        <Dialog title="Your update" wide="xl" onClose={close}>
          <UpdateForm existing={mineByDay} onSaved={done} onDeleted={done} onCancel={close} />
        </Dialog>
      )}
    </AdminLayout>
  );
}
