const IST = { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', second: '2-digit' };
const time = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-IN', IST).toUpperCase() : 'still in');
const length = (s) => (s < 60 ? `${s} sec` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`);
const clock = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { ...IST, second: undefined }).toUpperCase() : 'Still in');

// A cell a spreadsheet will not read as a formula.
const cell = (value) => {
  const text = String(value ?? '');
  return `"${(/^[=+\-@]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};

function download(title, startsAt, people, missing, hostId) {
  const rows = [['Name', 'Host', 'Status', 'Late (min)', 'First joined', 'Last left', 'Minutes in meeting', 'Times joined', 'Times left']];
  for (const p of people) rows.push([p.name, p.id === hostId ? 'Yes' : '', p.lateMinutes ? 'Late' : 'On time', p.lateMinutes, time(p.firstJoinedAt), time(p.lastLeftAt), Math.round(p.seconds / 60), p.joins, p.left]);
  for (const p of missing) rows.push([p.name, p.id === hostId ? 'Yes' : '', 'Did not join', '', '', '', 0, 0, 0]);
  // The mark at the start makes Excel read names in any script.
  const blob = new Blob(['\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `attendance-${title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'meeting'}-${new Date(Date.parse(startsAt) + 5.5 * 3600 * 1000).toISOString().slice(0, 10)}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

const pill = 'inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-bold';
const head = 'px-3 py-2 text-left text-[11px] font-bold uppercase tracking-wide text-muted';

/** After a meeting: who joined and when, how long they stayed and who never came. */
export default function MeetingAttendance({ attendance, hostId, title, startsAt }) {
  const { people, missing } = attendance;
  const rows = [...people].sort((a, b) => (b.id === hostId) - (a.id === hostId));
  const name = (p) => <>{p.name}{p.id === hostId && <span className="text-accent"> (Host)</span>}</>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-muted"><span className="font-semibold text-ink">{people.length}</span> joined · <span className="font-semibold text-ink">{missing.length}</span> did not join</p>
        <button type="button" onClick={() => download(title, startsAt, people, missing, hostId)} className="btn-line !py-1.5 text-[12.5px]">Download for Excel (CSV)</button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full text-[13px] tabular-nums">
          <thead className="bg-soft">
            <tr>
              <th scope="col" className={head}>Name</th>
              <th scope="col" className={head}>Status</th>
              <th scope="col" className={head + ' max-sm:hidden'}>Joined</th>
              <th scope="col" className={head + ' max-sm:hidden'}>Left</th>
              <th scope="col" className={head + ' !text-right'}>In meeting</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line border-t border-line">
            {rows.map((p) => (
              <tr key={p.id} className="align-top">
                <th scope="row" className="px-3 py-2.5 text-left font-semibold">
                  {name(p)}
                  <span className="block text-[12px] font-normal text-muted sm:hidden">{clock(p.firstJoinedAt)} to {clock(p.lastLeftAt)}</span>
                  {/* Someone who came and went has each stay listed. */}
                  {p.visits.length > 1 && (
                    <span className="mt-0.5 block text-[12px] font-normal text-muted">
                      Joined {p.visits.length} times
                      {p.visits.map((v) => <span key={v.joinedAt} className="block">{clock(v.joinedAt)} to {clock(v.leftAt)}</span>)}
                    </span>
                  )}
                </th>
                <td className="px-3 py-2.5">
                  {p.lateMinutes > 0
                    ? <span className={pill + ' bg-amber-100 text-amber-700'}>{length(p.lateMinutes * 60)} late</span>
                    : <span className={pill + ' bg-emerald-500/10 text-emerald-700'}>On time</span>}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 max-sm:hidden">{clock(p.firstJoinedAt)}</td>
                <td className="whitespace-nowrap px-3 py-2.5 max-sm:hidden">{clock(p.lastLeftAt)}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">{length(p.seconds)}</td>
              </tr>
            ))}
            {missing.map((p) => (
              <tr key={p.id} className="text-muted">
                <th scope="row" className="px-3 py-2.5 text-left font-semibold">{name(p)}</th>
                <td className="px-3 py-2.5"><span className={pill + ' bg-red-500/10 text-red-600'}>Did not join</span></td>
                <td className="px-3 py-2.5 max-sm:hidden">Not recorded</td>
                <td className="px-3 py-2.5 max-sm:hidden">Not recorded</td>
                <td className="px-3 py-2.5 text-right">0 min</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
