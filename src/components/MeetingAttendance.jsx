import { useState } from 'react';

const IST = { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', second: '2-digit' };
const time = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-IN', IST).toUpperCase() : 'still in');
const length = (s) => (s < 60 ? `${s} sec` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`);
const times = (n) => (n === 1 ? 'once' : `${n} times`);

/** After a meeting: who joined and when, how often they left, how long they stayed and who never came. */
export default function MeetingAttendance({ attendance, hostId }) {
  const [open, setOpen] = useState(false);
  const { people, missing } = attendance;
  return (
    <section className="mt-3 rounded-xl border border-line">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left">
        <span className="text-[11px] font-bold uppercase tracking-wide text-muted">Attendance · {people.length} joined · {missing.length} did not</span>
        <span className="text-[12.5px] font-semibold text-accent">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && (
        <div className="space-y-3 border-t border-line p-4">
          <ul className="space-y-2">
            {[...people].sort((a, b) => (b.id === hostId) - (a.id === hostId)).map((p) => (
              <li key={p.id} className="rounded-xl bg-soft px-3 py-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <p className="text-[13.5px] font-semibold">{p.name}{p.id === hostId && <span className="text-accent"> (Host)</span>}</p>
                  <p className="text-[12.5px] font-semibold tabular-nums">{length(p.seconds)}</p>
                </div>
                <p className="mt-0.5 text-[12.5px] text-muted">Joined {times(p.joins)} · left {times(p.left)}</p>
                <ul className="mt-1.5 space-y-0.5 text-[12px] tabular-nums text-muted">
                  {p.visits.map((v) => <li key={v.joinedAt}>{time(v.joinedAt)} to {time(v.leftAt)}</li>)}
                </ul>
              </li>
            ))}
          </ul>
          {missing.length > 0 && (
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-red-600">Did not join</p>
              <p className="mt-1 text-[13px]">{missing.map((p) => p.name).join(', ')}</p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
