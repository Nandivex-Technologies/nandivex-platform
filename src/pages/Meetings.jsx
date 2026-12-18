import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Avatar from '../components/Avatar.jsx';
import Dialog from '../components/admin/Dialog.jsx';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import Pager, { usePaged } from '../components/Pager.jsx';
import MeetingRecord from '../components/MeetingRecord.jsx';
import { useToast } from '../components/Toast.jsx';
import { copyGuestLink } from '../lib/guestLink.js';
import { useSession } from '../lib/session.jsx';
import { approveMeeting, cancelMeeting, listMeetings, rejectMeeting } from '../lib/teamApi.js';

const IST = { timeZone: 'Asia/Kolkata' };
const part = (iso, opts) => new Date(iso).toLocaleString('en-IN', { ...IST, ...opts });
const dayKey = (d) => new Date(d).toLocaleDateString('en-CA', IST);
const SHOWN = 8;

/** "Today", "Tomorrow", or how long to go, for a meeting that is still to come. */
function soon(iso) {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'Happening now';
  const today = dayKey(Date.now());
  if (dayKey(iso) === today) { const h = Math.floor(ms / 3600000); return h >= 1 ? `Today · in ${h} h` : `Today · in ${Math.max(1, Math.round(ms / 60000))} min`; }
  if (dayKey(iso) === dayKey(Date.now() + 86400000)) return 'Tomorrow';
  return '';
}

const TONES = {
  approved: { tile: 'bg-tint text-accent-dark' },
  pending: { tile: 'bg-amber-500/10 text-amber-700' },
  rejected: { tile: 'bg-red-500/10 text-red-600' },
};

function MeetingCard({ m, past, busy, onApprove, onSendBack, onCancel }) {
  const toast = useToast();
  const tone = past ? { tile: 'bg-soft text-muted' } : TONES[m.status] ?? TONES.approved;
  const hint = !past && m.status === 'approved' ? soon(m.startsAt) : '';
  const extra = Math.max(0, m.attendees.length - SHOWN);
  const [open, setOpen] = useState(false);
  // Two lines are shown; a longer agenda opens with More.
  const long = !!m.agenda && (m.agenda.length > 110 || m.agenda.split('\n').length > 2);
  return (
    <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <div className="flex flex-col gap-4 p-5 sm:flex-row sm:gap-5 sm:p-6">
        <div className={`flex h-[4.5rem] w-[4.5rem] flex-none flex-col items-center justify-center rounded-2xl ${tone.tile}`} aria-hidden="true">
          <span className="text-[11px] font-bold uppercase tracking-wide">{part(m.startsAt, { month: 'short' })}</span>
          <span className="font-display text-2xl font-extrabold leading-none tabular-nums">{part(m.startsAt, { day: 'numeric' })}</span>
          <span className="mt-0.5 text-[10.5px] font-semibold uppercase">{part(m.startsAt, { weekday: 'short' })}</span>
        </div>

        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="break-words text-lg leading-snug">{m.title}</h2>
              {m.status === 'pending' && <span className="rounded-full bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">Waiting for approval</span>}
              {m.status === 'rejected' && <span className="rounded-full bg-red-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-red-600">Sent back</span>}
              {m.ended && <span className="rounded-full bg-soft px-2.5 py-0.5 text-[11px] font-semibold text-muted">Ended</span>}
              {hint && !m.ended && <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">{hint}</span>}
            </div>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-tint px-2.5 py-1 text-[14px] font-bold text-accent-dark">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
                {part(m.startsAt, { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase()} IST
              </span>
              <span className="text-[13px] text-muted">{part(m.startsAt, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
            </p>
            <p className="mt-1 text-[12.5px] text-muted">Organised by {m.by}</p>
          </div>

          {m.status === 'pending' && <p className="rounded-xl bg-amber-500/10 px-4 py-2.5 text-[13px] text-amber-800">The people invited will see this meeting once the Super Admin, a Co-Founder or an Admin approves it.</p>}
          {m.status === 'rejected' && m.reviewNote && <p className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-2.5 text-[13.5px] text-red-600"><span className="font-semibold">Sent back:</span> {m.reviewNote}</p>}

          {m.agenda && (
            <div className="rounded-xl bg-soft px-4 py-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Agenda</p>
              <p className={`mt-1 whitespace-pre-wrap break-words text-[14px] leading-relaxed ${open ? '' : 'line-clamp-2'}`}>{m.agenda}</p>
              {long && <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="mt-1 text-[13px] font-semibold text-accent hover:text-accent-dark">{open ? 'Less' : 'More'}</button>}
            </div>
          )}

          <MeetingRecord meeting={m} past={past} />

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
            <div className="flex items-center gap-2.5">
              <ul className="flex items-center" aria-label="Attendees">
                {m.attendees.slice(0, SHOWN).map((a) => (
                  <li key={a.id} title={a.name} className="-ml-2 rounded-full ring-2 ring-surface first:ml-0">
                    <Avatar user={a} path={`/employees/${a.id}/photo`} defer className="grid h-8 w-8 place-items-center overflow-hidden rounded-full bg-accent text-[11px] font-bold text-white" />
                  </li>
                ))}
                {extra > 0 && <li className="-ml-2 grid h-8 min-w-8 place-items-center rounded-full bg-tint px-1.5 text-[11px] font-bold text-accent-dark ring-2 ring-surface">+{extra}</li>}
              </ul>
              <span className="text-[12.5px] text-muted">{m.attendees.length} invited</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {m.canReview && !past && (
                <>
                  <button type="button" disabled={busy} onClick={onApprove} className="btn-solid !py-2 text-[13px]">Approve</button>
                  <button type="button" disabled={busy} onClick={onSendBack} className="btn-line !py-2 text-[13px]">Send back</button>
                </>
              )}
              {!past && m.status === 'approved' && m.link && <a href={m.link} target="_blank" rel="noreferrer noopener" className="btn-solid !py-2 text-[13px]">Join meeting</a>}
              {m.canJoin && <Link to={`/meetings/${m.id}/room`} className="btn-solid !py-2 text-[13px]">Join meeting</Link>}
              {!past && m.status === 'approved' && m.inPortal && !m.canJoin && !m.ended && new Date(m.startsAt) > Date.now() && <span className="text-[12.5px] text-muted">{m.joinNote}</span>}
              {m.canInviteGuests && !past && <button type="button" onClick={() => copyGuestLink(m.id).then(toast.success).catch((e) => toast.error(e.message))} className="btn-line !py-2 text-[13px]">Copy guest link</button>}
              {m.canManage && !past && <Link to={`/meetings/${m.id}/edit`} className="btn-line !py-2 text-[13px]">Edit</Link>}
              {m.canDelete && <button type="button" onClick={onCancel} className="btn-line !py-2 text-[13px] !text-red-600">{past ? 'Delete' : 'Cancel meeting'}</button>}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

export default function Meetings() {
  const { user } = useSession();
  const toast = useToast();
  const [past, setPast] = useState(false);
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sendingBack, setSendingBack] = useState(null); // the meeting a manager is sending back
  const [reason, setReason] = useState('');
  const paged = usePaged(list ?? [], 10, String(past));
  const closeRemove = useCallback(() => setRemoving(null), []);
  const closeBack = useCallback(() => setSendingBack(null), []);

  const request = useRef(0);
  const load = useCallback(async () => {
    const id = ++request.current;
    try {
      const rows = await listMeetings(past);
      if (request.current === id) { setList(rows); setError(''); }
    } catch (err) {
      if (request.current === id) setError(err.message);
    }
  }, [past]);
  useEffect(() => {
    setList(null);
    load();
    const refresh = () => { if (!document.hidden) load(); };
    const timer = past ? undefined : setInterval(refresh, 15000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      request.current++;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [load, past]);
  // Shows the Join button by itself when the next meeting opens.
  useEffect(() => {
    const waits = (list ?? []).map((m) => Date.parse(m.opensAt) - Date.now()).filter((ms) => ms > 0);
    if (!waits.length) return undefined;
    const timer = setTimeout(load, Math.min(...waits, 3600_000) + 1000);
    return () => clearTimeout(timer);
  }, [list, load]);

  async function remove() {
    setBusy(true);
    try {
      await cancelMeeting(removing.id);
      toast.success('Meeting removed.');
      setRemoving(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function decide(meeting, approve) {
    setBusy(true);
    try {
      if (approve) await approveMeeting(meeting.id); else await rejectMeeting(meeting.id, reason);
      toast.success(approve ? 'Meeting approved. The people invited have been told.' : 'Meeting sent back.');
      setSendingBack(null);
      setReason('');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl">Meetings</h1>
          <p className="mt-1 text-sm text-muted">Anyone can set up a meeting. The Super Admin, a Co-Founder or an Admin approves it before it is published.</p>
        </div>
        {user && <Link to="/meetings/new" className="btn-solid w-full justify-center sm:w-auto">New meeting</Link>}
      </div>
      <div className="flex w-full rounded-full border border-line bg-surface p-1 sm:w-64" role="group" aria-label="Which meetings">
        {[[false, 'Upcoming'], [true, 'Past']].map(([value, label]) => (
          <button key={label} type="button" aria-pressed={past === value} onClick={() => setPast(value)}
            className={`flex-1 rounded-full px-3 py-1.5 text-[13px] font-semibold transition ${past === value ? 'bg-accent text-white' : 'text-muted hover:text-accent'}`}>{label}</button>
        ))}
      </div>
      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {!list && !error && <LoadingSkeleton />}
      {list?.length === 0 && <p className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-muted shadow-card">{past ? 'No past meetings.' : 'No meetings scheduled.'}</p>}
      {paged.rows.map((m) => (
        <MeetingCard key={m.id} m={m} past={past} busy={busy} onApprove={() => decide(m, true)} onSendBack={() => { setReason(''); setSendingBack(m); }} onCancel={() => setRemoving(m)} />
      ))}
      <Pager {...paged} />
      {sendingBack && (
        <Dialog title="Send this meeting back?" description={`"${sendingBack.title}" goes back to ${sendingBack.by}, who can change it and send it again.`} onClose={closeBack}>
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold">Why?</span>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={500} autoFocus className="field resize-y" />
          </label>
          <div className="mt-4 flex justify-end gap-3">
            <button type="button" onClick={closeBack} className="btn-line">Keep waiting</button>
            <button type="button" onClick={() => decide(sendingBack, false)} disabled={busy || !reason.trim()} className="btn-solid">{busy ? 'Sending…' : 'Send back'}</button>
          </div>
        </Dialog>
      )}
      {removing && (
        <Dialog title={past ? 'Delete this meeting?' : 'Cancel this meeting?'} description={`"${removing.title}" will be removed${removing.recordings?.length ? ', along with its recording' : ''}${past ? '.' : ', and the people invited will be told.'}`} onClose={closeRemove}>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={closeRemove} className="btn-line">Keep</button>
            <button type="button" onClick={remove} disabled={busy} className="btn border-red-600 bg-red-600 text-white hover:bg-red-700">{busy ? 'Removing…' : past ? 'Delete' : 'Cancel meeting'}</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
