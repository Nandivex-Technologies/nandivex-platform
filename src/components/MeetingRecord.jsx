import { useState } from 'react';
import MeetingAttendance from './MeetingAttendance.jsx';
import MeetingBoardLog from './MeetingBoardLog.jsx';
import MeetingChatLog from './MeetingChatLog.jsx';
import MeetingPollLog from './MeetingPollLog.jsx';
import MeetingRecordings from './MeetingRecordings.jsx';

/** What a meeting left behind, one tab for each: who came, the recording, the whiteboard, the chat and the polls.
    Nothing is opened until it is asked for; a second press on the open tab closes it. */
export default function MeetingRecord({ meeting: m, past }) {
  const [open, setOpen] = useState(null);
  const tabs = [
    m.attendance && { id: 'attendance', label: 'Attendance', note: `${m.attendance.people.length}/${m.attendance.people.length + m.attendance.missing.length}` },
    m.recordings?.length > 0 && { id: 'recording', label: 'Recording', note: m.recordings.length > 1 ? m.recordings.length : null },
    past && m.boardPages > 0 && { id: 'board', label: 'Whiteboard', note: m.boardPages },
    past && m.messages > 0 && { id: 'chat', label: 'Chat', note: m.messages },
    past && m.polls > 0 && { id: 'polls', label: 'Polls', note: m.polls },
  ].filter(Boolean);
  if (!tabs.length) return null;
  const shown = tabs.find((t) => t.id === open)?.id;
  return (
    <section className="overflow-hidden rounded-xl border border-line">
      <div role="tablist" aria-label="About this meeting" className="flex overflow-x-auto bg-soft">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={shown === t.id} onClick={() => setOpen(shown === t.id ? null : t.id)}
            className={`flex flex-none items-center gap-1.5 border-b-2 px-4 py-2.5 text-[13px] font-semibold transition ${shown === t.id ? 'border-accent bg-surface text-accent' : 'border-transparent text-muted hover:text-accent'}`}>
            {t.label}
            {t.note != null && <span className="rounded-full bg-tint px-1.5 text-[11px] font-bold tabular-nums text-accent-dark">{t.note}</span>}
          </button>
        ))}
      </div>
      {shown && (
        <div role="tabpanel" className="border-t border-line p-4">
          {shown === 'attendance' && <MeetingAttendance attendance={m.attendance} hostId={m.byId} title={m.title} startsAt={m.startsAt} />}
          {shown === 'recording' && <MeetingRecordings meetingId={m.id} recordings={m.recordings} title={m.title} />}
          {shown === 'board' && <MeetingBoardLog meetingId={m.id} title={m.title} />}
          {shown === 'chat' && <MeetingChatLog meetingId={m.id} />}
          {shown === 'polls' && <MeetingPollLog meetingId={m.id} />}
        </div>
      )}
    </section>
  );
}
