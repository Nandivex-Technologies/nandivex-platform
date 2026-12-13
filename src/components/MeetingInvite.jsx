import { useEffect, useState } from 'react';
import Avatar from './Avatar.jsx';
import { useToast } from './Toast.jsx';
import { getMeeting, inviteToMeeting, listMeetingPeople } from '../lib/teamApi.js';

/** Side panel that adds people to the running meeting; they get a notification that opens it. */
export default function MeetingInvite({ meetingId, onAdded, onClose }) {
  const toast = useToast();
  const [people, setPeople] = useState(null);
  const [chosen, setChosen] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    Promise.all([getMeeting(meetingId), listMeetingPeople()]).then(([meeting, all]) => {
      const already = new Set(meeting.attendees.map((p) => p.id));
      setPeople(all.filter((p) => !already.has(p.id) || meeting.removedIds?.includes(p.id)));
    }).catch((e) => toast.error(e.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit() {
    setBusy(true);
    try {
      const added = await inviteToMeeting(meetingId, chosen);
      onAdded(added);
      toast.success(added.length === 1 ? `${added[0].name} was invited.` : `${added.length} people were invited.`);
      onClose();
    } catch (err) {
      toast.error(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <p className="mb-3 text-[12.5px] text-muted">They get a notification and can join straight away.</p>
        {!people && <p className="text-sm text-muted">Loading…</p>}
        {people?.length === 0 && <p className="text-sm text-muted">Everyone is already invited.</p>}
        <ul className="space-y-2">
          {people?.map((p) => {
            const on = chosen.includes(p.id);
            return (
              <li key={p.id}>
                <label className={`flex cursor-pointer items-center gap-3 rounded-xl border p-2.5 focus-within:ring-4 focus-within:ring-accent/20 ${on ? 'border-accent bg-tint' : 'border-line hover:bg-soft'}`}>
                  <input type="checkbox" className="sr-only" checked={on} onChange={() => setChosen((c) => (on ? c.filter((id) => id !== p.id) : [...c, p.id]))} />
                  <Avatar user={p} path={`/employees/${p.id}/photo`} defer className="grid h-9 w-9 flex-none place-items-center overflow-hidden rounded-full bg-accent text-[12px] font-bold text-white" />
                  <span className="min-w-0 flex-1 break-words text-sm font-medium leading-tight">{p.name}</span>
                  {on && <span aria-hidden="true" className="font-bold text-accent">✓</span>}
                </label>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="border-t border-line p-3">
        <button type="button" onClick={submit} disabled={busy || !chosen.length} className="btn-solid w-full justify-center">{busy ? 'Adding…' : chosen.length ? `Add ${chosen.length} to meeting` : 'Add to meeting'}</button>
      </div>
    </div>
  );
}
