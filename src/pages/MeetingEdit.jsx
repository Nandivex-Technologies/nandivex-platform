import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Avatar from '../components/Avatar.jsx';
import Checkbox from '../components/Checkbox.jsx';
import DatePicker from '../components/DatePicker.jsx';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import TimePicker from '../components/TimePicker.jsx';
import { useToast } from '../components/Toast.jsx';
import { useSession } from '../lib/session.jsx';
import { isMeetingApprover } from '../data/roles.js';
import { getMeeting, listMeetingPeople, meetingRoomStatus, saveMeeting } from '../lib/teamApi.js';

// Meeting times are entered and shown in the picker as India time.
const ist = (d) => new Date(d.getTime() + 5.5 * 3600 * 1000).toISOString();
const ymd = (d) => ist(d).slice(0, 10);

function toDraft(meeting) {
  // A new meeting starts two minutes from now; date and time come from the same moment, so midnight is safe.
  if (!meeting) {
    const soon = new Date(Date.now() + 2 * 60 * 1000);
    return { title: '', date: ymd(soon), time: ist(soon).slice(11, 16), link: '', agenda: '', attendeeIds: [] };
  }
  const at = new Date(meeting.startsAt);
  return { id: meeting.id, title: meeting.title, date: ymd(at), time: ist(at).slice(11, 16), link: meeting.link, agenda: meeting.agenda, attendeeIds: meeting.attendees.map((a) => a.id) };
}

function MeetingForm({ meeting }) {
  const navigate = useNavigate();
  const { user } = useSession();
  const toast = useToast();
  const [draft, setDraft] = useState(() => toDraft(meeting));
  const [people, setPeople] = useState(null);
  const [rooms, setRooms] = useState(null);
  useEffect(() => {
    meetingRoomStatus().then(setRooms).catch((e) => { setRooms(false); toast.error(e.message); });
  }, []);
  const [busy, setBusy] = useState(false);
  const manager = isMeetingApprover(user.role);
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  // The organiser is always invited, so they are not in the list.
  const organiser = meeting?.byId ?? user.id;
  useEffect(() => { listMeetingPeople().then((all) => setPeople(all.filter((p) => p.id !== organiser))).catch((e) => toast.error(e.message)); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const others = draft.attendeeIds.filter((id) => id !== organiser);
  const everyone = people?.length > 0 && people.every((p) => others.includes(p.id));
  const ready = rooms !== null && (rooms || draft.link.trim()) && draft.title.trim().length >= 2 && draft.date && draft.time && others.length > 0;

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const { id, date, time, ...rest } = draft;
      await saveMeeting(id, { ...rest, startsAt: new Date(`${date}T${time}:00+05:30`).toISOString() });
      toast.success(manager ? (id ? 'Meeting updated.' : 'Meeting scheduled.') : 'Sent for approval. The people you invited are told once the Super Admin, a Co-Founder or an Admin approves it.');
      navigate('/meetings', { replace: true });
    } catch (err) {
      toast.error(err.message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-8">
      <header>
        <h1 className="text-2xl">{draft.id ? 'Edit meeting' : 'New meeting'}</h1>
        <p className="mt-1 text-sm text-muted">{manager ? 'The people you invite get a notification.' : 'The Super Admin, a Co-Founder or an Admin approves it first. The people you invite are told only after that.'}</p>
      </header>
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold">Title</span>
            <input value={draft.title} onChange={(e) => set({ title: e.target.value })} maxLength={120} required autoFocus className="field" />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><span className="mb-1.5 block text-sm font-semibold">Date</span><DatePicker value={draft.date} onChange={(date) => set({ date })} min={ymd(new Date())} /></div>
            <div><span className="mb-1.5 block text-sm font-semibold">Time</span><TimePicker value={draft.time} onChange={(time) => set({ time })} label="Meeting time" /></div>
          </div>
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold">Agenda <span className="font-normal text-muted">(optional)</span></span>
            <textarea value={draft.agenda} onChange={(e) => set({ agenda: e.target.value })} rows={3} maxLength={2000} className="field resize-y" />
          </label>
          {(rooms === false || meeting?.link) && (
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold">Joining link</span>
              <input type="url" required={!rooms} pattern="https?://.+" maxLength={500} value={draft.link}
                onChange={(e) => set({ link: e.target.value })} placeholder="https://..." className="field" />
            </label>
          )}
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Who is invited</legend>
            {!people ? <LoadingSkeleton variant="cards" count={2} /> : (
              <div className="space-y-3 rounded-xl border border-line p-4">
                <Checkbox checked={everyone} onChange={(e) => set({ attendeeIds: e.target.checked ? people.map((p) => p.id) : [] })}><span className="font-semibold">Everyone</span></Checkbox>
                <div className="grid gap-2.5 border-t border-line pt-3 sm:grid-cols-2 xl:grid-cols-3">
                  {people.map((p) => {
                    const on = others.includes(p.id);
                    return (
                      <label key={p.id} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-2.5 transition focus-within:ring-4 focus-within:ring-accent/20 ${on ? 'border-accent bg-tint' : 'border-line hover:border-accent/50 hover:bg-soft'}`}>
                        <input type="checkbox" className="sr-only" checked={on} onChange={(e) => set({ attendeeIds: e.target.checked ? [...others, p.id] : others.filter((id) => id !== p.id) })} />
                        <Avatar user={p} path={`/employees/${p.id}/photo`} defer className="grid h-10 w-10 flex-none place-items-center overflow-hidden rounded-full bg-gradient-to-br from-accent to-accent-dark text-[13px] font-bold text-white" />
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">{p.name}</span>
                        <span aria-hidden="true" className={`grid h-5 w-5 flex-none place-items-center rounded-full border text-[12px] font-bold ${on ? 'border-accent bg-accent text-white' : 'border-line bg-surface text-transparent'}`}>✓</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </fieldset>
      <div className="flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:justify-end">
        <Link to="/meetings" className="btn-line justify-center">Cancel</Link>
        <button type="submit" disabled={busy || !ready} className="btn-solid">{busy ? 'Saving…' : manager ? (draft.id ? 'Save changes' : 'Schedule meeting') : 'Send for approval'}</button>
      </div>
    </form>
  );
}

/** /meetings/new, and /meetings/:id/edit once the meeting has loaded. */
export default function MeetingEdit() {
  const { id } = useParams();
  const [meeting, setMeeting] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (id) getMeeting(id).then(setMeeting).catch((e) => setError(e.message));
  }, [id]);

  if (!id) return <MeetingForm />;
  if (error || (meeting && !meeting.canManage)) return <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error || (meeting.started ? 'The meeting time has come, so it can no longer be changed.' : 'This meeting is already approved. Ask the Super Admin, a Co-Founder or an Admin to change it.')}</p>;
  return meeting ? <MeetingForm key={meeting.id} meeting={meeting} /> : <LoadingSkeleton />;
}
