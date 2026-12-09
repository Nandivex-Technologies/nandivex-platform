import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Avatar from '../components/Avatar.jsx';
import Dialog from '../components/admin/Dialog.jsx';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import { useToast } from '../components/Toast.jsx';
import { isSuperAdmin, useSession } from '../lib/session.jsx';
import { fmtDateTime } from '../lib/taskRules.js';
import { cancelMeeting, listMeetings, saveMeetingNotes } from '../lib/teamApi.js';

function Notes({ meeting, onSaved }) {
  const toast = useToast();
  const [text, setText] = useState(null); // null while not editing
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      await saveMeetingNotes(meeting.id, text);
      toast.success('Notes saved.');
      await onSaved();
      setText(null);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (text !== null) {
    return (
      <div className="space-y-2">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={8000} autoFocus aria-label="Meeting notes" className="field resize-y" />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => setText(null)} className="btn-line !py-2 text-[13px]">Cancel</button>
          <button type="button" onClick={save} disabled={busy} className="btn-solid !py-2 text-[13px]">{busy ? 'Saving…' : 'Save notes'}</button>
        </div>
      </div>
    );
  }
  return (
    <div>
      {meeting.notes && (
        <div className="mb-2 rounded-xl bg-soft px-4 py-3">
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Notes</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-[14px]">{meeting.notes}</p>
        </div>
      )}
      <button type="button" onClick={() => setText(meeting.notes)} className="text-[13px] font-semibold text-accent hover:text-accent-dark">{meeting.notes ? 'Edit notes' : '+ Add notes'}</button>
    </div>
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
  const closeRemove = useCallback(() => setRemoving(null), []);

  const load = useCallback(() => listMeetings(past).then((m) => { setList(m); setError(''); }).catch((e) => setError(e.message)), [past]);
  useEffect(() => { setList(null); load(); }, [load]);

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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl">Meetings</h1>
          <p className="mt-1 text-sm text-muted">Schedule, joining link and notes.</p>
        </div>
        {isSuperAdmin(user) && <Link to="/meetings/new" className="btn-solid w-full justify-center sm:w-auto">New meeting</Link>}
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
      {list?.map((m) => (
        <article key={m.id} className="space-y-3 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="break-words text-lg">{m.title}</h2>
              <p className="mt-0.5 text-[13px] text-muted"><span className="font-semibold text-accent">{fmtDateTime(m.startsAt)}</span> · {m.minutes} min · by {m.by}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!past && m.link && <a href={m.link} target="_blank" rel="noreferrer noopener" className="btn-solid !py-2 text-[13px]">Join</a>}
              {m.canManage && !past && <Link to={`/meetings/${m.id}/edit`} className="btn-line !py-2 text-[13px]">Edit</Link>}
              {m.canManage && <button type="button" onClick={() => setRemoving(m)} className="btn-line !py-2 text-[13px] !text-red-600">{past ? 'Delete' : 'Cancel meeting'}</button>}
            </div>
          </div>
          {m.agenda && <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{m.agenda}</p>}
          <ul className="flex flex-wrap items-center" aria-label="Attendees">
            {m.attendees.map((a) => (
              <li key={a.id} title={a.name} className="-ml-2 rounded-full ring-2 ring-surface first:ml-0">
                <Avatar user={a} path={`/employees/${a.id}/photo`} defer className="grid h-9 w-9 place-items-center overflow-hidden rounded-full bg-accent text-xs font-bold text-white" />
              </li>
            ))}
          </ul>
          <Notes meeting={m} onSaved={load} />
        </article>
      ))}
      {removing && (
        <Dialog title={past ? 'Delete this meeting?' : 'Cancel this meeting?'} description={`"${removing.title}" and its notes will be removed${past ? '.' : ', and the people invited will be told.'}`} onClose={closeRemove}>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={closeRemove} className="btn-line">Keep</button>
            <button type="button" onClick={remove} disabled={busy} className="btn border-red-600 bg-red-600 text-white hover:bg-red-700">{busy ? 'Removing…' : past ? 'Delete' : 'Cancel meeting'}</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
