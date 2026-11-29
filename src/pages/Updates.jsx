import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AdminLayout from '../components/admin/AdminLayout.jsx';
import Avatar from '../components/Avatar.jsx';
import ReactionIcon, { REACTION_CHARS } from '../components/ReactionIcon.jsx';
import Select from '../components/Select.jsx';
import { useToast } from '../components/Toast.jsx';
import { isManager, useSession } from '../lib/session.jsx';
import { addComment, addUpdateImage, deleteComment, deleteUpdate, deleteUpdateImage, fetchUpdateImage, listComments, listUpdates, saveUpdate, toggleReaction } from '../lib/updatesApi.js';

/* Daily updates. Everyone writes what they did, what is next and what is blocking them, one entry per day
   (today or yesterday). The form opens from the Add update button;the page shows everyone's updates, or just yours. */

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
      className="flex h-80 cursor-pointer flex-col rounded-2xl border border-line bg-surface p-5 shadow-card transition duration-200 hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-lift focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
    >
      <header className="flex items-center gap-3">
        <Avatar user={update.person} path={`/employees/${update.person.id}/photo`} className={avatarClass} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold leading-tight">{update.person.name}</p>
          <p className="truncate text-xs text-muted">{update.person.role} · {timeOf(update.updatedAt)}</p>
        </div>
        {update.blockers && <span className="flex-none rounded-full bg-red-500/10 px-2 py-0.5 text-[11px] font-bold text-red-600">Blocked</span>}
      </header>
      <div className="mt-3.5 flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden">
        {update.done && <p className={`flex-none whitespace-pre-wrap break-words text-[15px] leading-relaxed ${n > 0 ? 'line-clamp-2' : 'line-clamp-4'}`}>{update.done}</p>}
        {update.plan && (
          <p className="flex flex-none items-start gap-2 text-[13px] text-muted">
            <span className="mt-px flex-none rounded-full bg-tint px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent">Next</span>
            <span className="line-clamp-1 break-words">{update.plan}</span>
          </p>
        )}
        {n > 0 && (
          <div className="relative min-h-[4.5rem] flex-1 overflow-hidden rounded-xl">
            <UpdateImage id={update.images[0].id} className="absolute inset-0 h-full w-full" />
            {n > 1 && <span className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur">+{n - 1}</span>}
          </div>
        )}
      </div>
      <footer className="mt-3 flex items-center justify-between pt-3 text-[13px] text-muted">
        <span className="flex items-center gap-2">
          {total > 0 ? (
            <>
              <span className="flex -space-x-1.5">{update.reactions.slice(0, 3).map((r) => <ReactionIcon key={r.emoji} char={r.emoji} size={22} className="rounded-full ring-2 ring-surface" />)}</span>
              <span className="font-semibold text-ink">{total}</span>
            </>
          ) : <span className="flex items-center gap-1.5"><HeartLineIcon />React</span>}
        </span>
        <span className="flex items-center gap-1.5"><CommentLineIcon />{update.commentCount > 0 ? update.commentCount : 'Comment'}</span>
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

const HeartLineIcon = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20s-7.500-4.500-7.500-10A4.200 4.200 0 0 1 12 7.500 4.200 4.200 0 0 1 19.500 10C19.500 15.500 12 20 12 20z" /></svg>;
const CommentLineIcon = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 0 1-11.800 7L4 20l1.100-4A8 8 0 1 1 20 12z" /></svg>;

/** One update in full: pictures on the left, then the text, reactions and comments. */
function UpdateDetail({ update, me, onPatch, onClose, onEdit }) {
  const toast = useToast();
  const [comments, setComments] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const hasImages = update.images.length > 0;
  const hasText = !!(update.done || update.plan || update.blockers);
  const inputRef = useRef(null);
  const [tray, setTray] = useState(false);
  const totalReactions = update.reactions.reduce((n, r) => n + r.count, 0);
  const mineEmoji = update.reactions.find((r) => r.mine)?.emoji || null;
  const names = update.reactions.flatMap((r) => r.by);
  const reactors = names.length <= 2 ? names.join(' and ') : `${names.slice(0, 2).join(', ')} and ${names.length - 2} other${names.length - 2 === 1 ? '' : 's'}`;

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
            {update.person.id === me?.id && (update.date === shift(0)
              ? <button type="button" onClick={onEdit} className="btn-line flex-none !px-3.5 !py-1.5 text-[13px]">Edit</button>
              : <span className="flex-none text-[11px] text-muted" title="An update can only be edited on the day it was written">Locked</span>)}
            <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 flex-none place-items-center rounded-full text-muted transition hover:bg-tint hover:text-accent">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </header>

          <div className="slim-scroll min-h-0 flex-1 overflow-y-auto">
            <div className="space-y-4 px-5 pt-5">
              {update.done && <p className="whitespace-pre-wrap break-words text-[16px] leading-relaxed">{update.done}</p>}
              {update.plan && (
                <p className="flex items-start gap-2 whitespace-pre-wrap break-words text-[14px] leading-relaxed text-muted">
                  <span className="mt-0.5 flex-none rounded-full bg-tint px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-accent">Next</span>{update.plan}
                </p>
              )}
              {update.blockers && (
                <p className="flex items-start gap-2 whitespace-pre-wrap break-words rounded-xl bg-red-500/5 px-3.5 py-2.5 text-[14px] leading-relaxed">
                  <span className="mt-0.5 flex-none rounded-full bg-red-500/10 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-red-600">Blocked</span>{update.blockers}
                </p>
              )}
            </div>

            {(totalReactions > 0 || update.commentCount > 0) && (
              <div className="flex items-center justify-between gap-3 px-5 pt-4 text-[13px] text-muted">
                {totalReactions > 0 ? (
                  <span className="flex min-w-0 items-center gap-2" title={update.reactions.map((r) => r.by.join(', ')).join(', ')}>
                    <span className="flex flex-none -space-x-1.5">
                      {update.reactions.slice(0, 3).map((r) => <ReactionIcon key={r.emoji} char={r.emoji} size={20} className="rounded-full ring-2 ring-surface" />)}
                    </span>
                    <span className="truncate">{reactors}</span>
                  </span>
                ) : <span />}
                {update.commentCount > 0 && <button type="button" onClick={() => inputRef.current?.focus()} className="flex-none hover:underline">{update.commentCount} comment{update.commentCount === 1 ? '' : 's'}</button>}
              </div>
            )}

            <div className="relative mx-5 mt-3 grid grid-cols-2 gap-1 border-y border-line py-1" onMouseLeave={() => setTray(false)}>
              {tray && (
                <div className="page-in absolute -top-14 left-0 z-10 flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-2 shadow-lift">
                  {EMOJIS.map((emoji) => (
                    <button key={emoji} type="button" onClick={() => { react(emoji); setTray(false); }} aria-label="React" className={`grid h-9 w-9 place-items-center rounded-full transition duration-150 hover:-translate-y-1 hover:scale-125 ${mineEmoji === emoji ? 'bg-tint' : ''}`}>
                      <ReactionIcon char={emoji} size={30} />
                    </button>
                  ))}
                </div>
              )}
              <button type="button" onMouseEnter={() => setTray(true)} onClick={() => (mineEmoji ? react(mineEmoji) : react(EMOJIS[0]))}
                className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-[14px] font-semibold transition hover:bg-soft ${mineEmoji ? 'text-accent' : 'text-muted'}`}>
                {mineEmoji ? <ReactionIcon char={mineEmoji} size={22} /> : <HeartLineIcon />}
                {mineEmoji ? 'Reacted' : 'React'}
              </button>
              <button type="button" onClick={() => inputRef.current?.focus()} className="flex items-center justify-center gap-2 rounded-lg py-2.5 text-[14px] font-semibold text-muted transition hover:bg-soft">
                <CommentLineIcon />Comment
              </button>
            </div>

            <div className="space-y-4 px-5 py-5">
              {!comments && <p className="text-sm text-muted">Loading…</p>}
              {comments && comments.length === 0 && <p className="py-4 text-center text-sm text-muted">No comments yet. Start the conversation.</p>}
              {comments && comments.map((c) => (
                <div key={c.id} className="flex gap-2.5">
                  <Avatar user={c.person} path={`/employees/${c.person.id}/photo`} className={`${avatarClass} !h-9 !w-9 !text-xs`} />
                  <div className="min-w-0 flex-1">
                    <div className="inline-block max-w-full rounded-2xl bg-soft px-3.5 py-2">
                      <p className="text-[13px] font-semibold">{c.person.name}</p>
                      <p className="whitespace-pre-wrap break-words text-[14px] leading-snug">{c.body}</p>
                    </div>
                    <p className="mt-1 flex items-center gap-3 px-2 text-[12px] text-muted">
                      {timeOf(c.createdAt)}
                      {(c.person.id === me?.id || isManager(me)) && <button type="button" onClick={() => remove(c.id)} className="font-semibold hover:text-red-600">Delete</button>}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <form onSubmit={send} className="flex items-center gap-2.5 border-t border-line bg-surface px-5 py-3.5">
            <Avatar user={me} path={`/employees/${me?.id}/photo`} className={`${avatarClass} !h-9 !w-9 !text-xs`} />
            <input ref={inputRef} className="min-w-0 flex-1 rounded-full bg-soft px-4 py-2.5 text-[14px] outline-none transition placeholder:text-muted focus:bg-surface focus:ring-2 focus:ring-accent/30" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Write a comment…" aria-label="Write a comment" />
            <button type="submit" disabled={busy || !text.trim()} aria-label="Send" className="grid h-10 w-10 flex-none place-items-center rounded-full bg-accent text-white transition hover:opacity-90 disabled:opacity-40">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

/** Write or change the signed-in person's update for today or yesterday. Opening a day that already has one edits it. */
function UpdateForm({ existing, editing, onSaved, onDeleted, onCancel }) {
  const toast = useToast();
  // New posts go to a day that has none yet; an existing post (today's only) is edited in place.
  const free = [shift(0), shift(-1)].filter((d) => !existing.has(d));
  const [date, setDate] = useState(editing ? editing.date : free[0]);
  const first = editing || null;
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

  function pickDay(next) { setDate(next); setError(''); }
  const has = !!editing;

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

  const days = [[shift(0), 'Today'], [shift(-1), 'Yesterday']].filter(([d]) => editing ? d === editing.date : free.includes(d));
  const area = 'w-full resize-none rounded-xl border border-line bg-surface px-3.5 py-3 text-[14px] leading-relaxed outline-none transition placeholder:text-muted/70 focus:border-accent focus:ring-4 focus:ring-accent/10';
  const Label = ({ htmlFor, dot, children, hint, count, max }) => (
    <div className="mb-2 flex items-center justify-between gap-3">
      <label htmlFor={htmlFor} className="flex items-center gap-2 text-[13px] font-semibold">
        <span className={`h-2 w-2 rounded-full ${dot}`} />{children}{hint && <span className="font-normal text-muted">{hint}</span>}
      </label>
      {max && <span className="text-[11px] tabular-nums text-muted">{count}/{max}</span>}
    </div>
  );
  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" noValidate>
      <div className="slim-scroll min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-6">
        <div className="inline-flex rounded-full bg-soft p-1" role="group" aria-label="Day">
          {days.map(([d, label]) => (
            <button key={d} type="button" onClick={() => pickDay(d)} aria-pressed={date === d} disabled={days.length === 1}
              className={`rounded-full px-4 py-1.5 text-[13px] font-semibold transition ${date === d ? 'bg-surface text-accent shadow-card' : 'text-muted hover:text-ink'}`}>{label}</button>
          ))}
        </div>

        <div>
          <Label htmlFor="u-done" dot="bg-emerald-500" hint="(optional with a picture)" count={done.length} max={4000}>What did you work on?</Label>
          <textarea id="u-done" value={done} onChange={(e) => setDone(e.target.value)} rows={5} maxLength={4000} placeholder="Shipped, fixed, reviewed, met…" className={area} />
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <Label htmlFor="u-plan" dot="bg-accent" hint="(optional)" count={plan.length} max={4000}>What is next?</Label>
            <textarea id="u-plan" value={plan} onChange={(e) => setPlan(e.target.value)} rows={3} maxLength={4000} placeholder="Plan for the next day" className={area} />
          </div>
          <div>
            <Label htmlFor="u-blk" dot="bg-red-500" hint="(optional)" count={blockers.length} max={2000}>Blockers</Label>
            <textarea id="u-blk" value={blockers} onChange={(e) => setBlockers(e.target.value)} rows={3} maxLength={2000} placeholder="Anything stopping you?" className={area} />
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-[13px] font-semibold"><span className="h-2 w-2 rounded-full bg-amber-500" />Pictures <span className="font-normal text-muted">(optional)</span></p>
            <span className="text-[11px] tabular-nums text-muted">{total}/{MAX_IMAGES}</span>
          </div>
          <div className="flex flex-wrap gap-3">
            {kept.filter((i) => !removed.includes(i.id)).map((i) => (
              <div key={i.id} className="relative">
                <UpdateImage id={i.id} className="h-24 w-24 rounded-2xl" />
                <button type="button" onClick={() => setRemoved((r) => [...r, i.id])} aria-label="Remove picture" className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-ink text-sm leading-none text-white shadow-card transition hover:bg-red-600">×</button>
              </div>
            ))}
            {added.map((a, n) => (
              <div key={a.url} className="relative">
                <img src={a.url} alt="" className="h-24 w-24 rounded-2xl object-cover" />
                <button type="button" onClick={() => setAdded((list) => list.filter((_, k) => k !== n))} aria-label="Remove picture" className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-ink text-sm leading-none text-white shadow-card transition hover:bg-red-600">×</button>
              </div>
            ))}
            {total < MAX_IMAGES && (
              <button type="button" onClick={() => picker.current?.click()} aria-label="Add pictures" className="flex h-24 min-w-24 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-line px-4 text-[12px] font-semibold text-muted transition hover:border-accent hover:bg-tint hover:text-accent">
                <PlusIcon />{total === 0 ? 'Add pictures' : 'Add'}
              </button>
            )}
          </div>
          <input ref={picker} type="file" accept={IMAGE_TYPES.join(',')} multiple onChange={pick} className="hidden" />
        </div>

        {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface px-6 py-4">
        <div>
          {has && (confirmDelete
            ? <span className="flex items-center gap-3 text-[13px]"><button type="button" onClick={remove} disabled={busy} className="font-semibold text-red-600 hover:underline">Yes, delete</button><button type="button" onClick={() => setConfirmDelete(false)} className="text-muted hover:text-ink">Keep</button></span>
            : <button type="button" onClick={() => setConfirmDelete(true)} className="rounded-full px-3 py-1.5 text-[13px] font-semibold text-red-600 transition hover:bg-red-500/10">Delete</button>)}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className="btn-line !py-2.5 text-[13px]">Cancel</button>
          <button type="submit" disabled={busy} className="btn-solid !py-2.5 text-[13px]">{busy ? 'Saving…' : has ? 'Save changes' : 'Post update'}</button>
        </div>
      </footer>
    </form>
  );
}

/** The window around the form. */
function FormModal({ title, subtitle, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-night/60 p-0 backdrop-blur-sm sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={title} className="page-in flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-surface shadow-lift sm:max-w-2xl sm:rounded-3xl">
        <header className="flex items-start justify-between gap-4 border-b border-line bg-gradient-to-b from-tint/60 to-surface px-6 py-5">
          <div className="min-w-0">
            <h2 className="text-xl">{title}</h2>
            <p className="mt-0.5 text-[13px] text-muted">{subtitle}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 flex-none place-items-center rounded-full text-muted transition hover:bg-tint hover:text-accent">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

export default function Updates() {
  const { user } = useSession();
  const [updates, setUpdates] = useState(null);
  const [next, setNext] = useState(null);
  const [error, setError] = useState('');
  const [person, setPerson] = useState('');
  const [view, setView] = useState('all');
  const [writing, setWriting] = useState(false);
  const [editing, setEditing] = useState(null);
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
  const mine = useMemo(() => (updates || []).filter((u) => u.person.id === user?.id), [updates, user]);
  const people = useMemo(() => {
    const m = new Map();
    for (const u of others) m.set(u.person.id, u.person.name);
    return [...m].sort((a, b) => a[1].localeCompare(b[1]));
  }, [others]);

  const groups = useMemo(() => {
    const byDay = new Map();
    for (const u of view === 'mine' ? mine : others) {
      if (view === 'all' && person && u.person.id !== person) continue;
      if (!byDay.has(u.date)) byDay.set(u.date, []);
      byDay.get(u.date).push(u);
    }
    return [...byDay];
  }, [others, mine, person, view]);

  const openUpdate = open ? (updates || []).find((u) => u.id === open) : null;
  const patch = (id, change) => setUpdates((list) => list.map((u) => (u.id === id ? { ...u, ...change } : u)));

  const close = () => { setWriting(false); setEditing(null); };
  const done = () => { setWriting(false); setEditing(null); refresh(); };
  const canAdd = !mineByDay.has(shift(0)) || !mineByDay.has(shift(-1));

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl">Daily updates</h1>
            <p className="mt-1 text-sm text-muted">What the team did and plans to do.</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="flex rounded-full border border-line bg-soft p-1 sm:inline-flex" role="group" aria-label="Show">
              {[['all', 'Everyone'], ['mine', 'Mine']].map(([v, label]) => (
                <button key={v} type="button" onClick={() => setView(v)} aria-pressed={view === v}
                  className={`flex-1 rounded-full px-4 py-2 text-[13px] font-semibold transition sm:flex-none sm:py-1.5 ${view === v ? 'bg-accent text-white shadow-lift' : 'text-muted hover:text-ink'}`}>{label}</button>
              ))}
            </div>
            {view === 'all' && people.length > 1 && (
              <div className="w-full sm:w-52">
                <Select compact value={person} onChange={setPerson} aria-label="Filter by person" placeholder="All people" clearLabel="All people" options={people.map(([id, name]) => ({ value: id, label: name }))} />
              </div>
            )}
            {canAdd && <button type="button" onClick={() => setWriting(true)} className="btn-solid w-full flex-none !py-2.5 text-[13px] sm:w-auto"><PlusIcon /> Add update</button>}
          </div>
        </div>

        {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
        {!updates && !error && <p className="p-8 text-center text-sm text-muted">Loading…</p>}
        {updates && groups.length === 0 && (
          <div className="rounded-2xl border border-line bg-surface p-10 text-center shadow-card">
            <p className="font-display text-lg font-bold">No updates yet</p>
            <p className="mt-1 text-sm text-muted">{view === 'mine' ? 'You have not posted anything yet.' : 'Nobody has posted anything yet.'}</p>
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

      {openUpdate && <UpdateDetail update={openUpdate} me={user} onPatch={patch} onClose={() => setOpen(null)} onEdit={() => { setEditing(openUpdate); setOpen(null); }} />}

      {(writing || editing) && (
        <FormModal title={editing ? 'Edit your update' : 'New update'} subtitle={editing ? 'You can change this until the day ends.' : 'Share what you did, what is next and anything blocking you.'} onClose={close}>
          <UpdateForm existing={mineByDay} editing={editing} onSaved={done} onDeleted={done} onCancel={close} />
        </FormModal>
      )}
    </AdminLayout>
  );
}
