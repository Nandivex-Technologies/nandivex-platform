import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';

const SPANS = [[1, '1 hour'], [24, '24 hours'], [168, '7 days'], [720, '30 days']];

const when = (ms, hours) => new Date(ms).toLocaleString('en-IN', hours <= 24
  ? { hour: 'numeric', minute: '2-digit' }
  : { day: 'numeric', month: 'short', ...(hours <= 168 ? { hour: 'numeric' } : {}) });

const COLUMNS = 36;

/** The slices joined into at most COLUMNS columns, newest on the right. */
function columnsOf(slots, value, peak) {
  const per = Math.ceil(slots.length / COLUMNS);
  const columns = [];
  for (let end = slots.length; end > 0; end -= per) {
    const part = slots.slice(Math.max(0, end - per), end);
    const read = part.filter((s) => s.point);
    columns.unshift({
      at: part[0].at,
      average: read.length ? Math.round(read.reduce((n, s) => n + s.point[value], 0) / read.length) : null,
      highest: read.length ? Math.max(...read.map((s) => s.point[peak])) : null,
    });
  }
  return columns;
}

/* The usual colour, amber above 60%, red above 85%. */
const fill = (percent) => (percent > 85 ? '#dc2626' : percent > 60 ? '#d97706' : 'rgb(var(--c-accent))');

/** One resource over time: a tube for each slice, always 100% tall, filled as far as the load went. */
function Chart({ title, slots, value, peak, hours }) {
  const read = slots.filter((s) => s.point);
  const latest = read[read.length - 1]?.point[value] ?? 0;
  const average = read.length ? Math.round(read.reduce((n, s) => n + s.point[value], 0) / read.length) : 0;
  const highest = Math.max(0, ...read.map((s) => s.point[peak]));
  const columns = columnsOf(slots, value, peak);
  return (
    <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
      <h3 className="text-[13px] font-semibold text-muted">{title}</h3>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="font-display text-4xl font-extrabold tabular-nums">{latest}%<span className="ml-2 text-[12px] font-medium text-muted">latest</span></p>
        <dl className="flex gap-2 pb-1 text-[12px] text-muted">
          <div className="flex gap-1.5 rounded-full border border-line px-2.5 py-0.5"><dt>Average</dt><dd className="font-semibold tabular-nums text-ink">{average}%</dd></div>
          <div className="flex gap-1.5 rounded-full border border-line px-2.5 py-0.5"><dt>Highest</dt><dd className="font-semibold tabular-nums text-ink">{highest}%</dd></div>
        </dl>
      </div>
      <div className="mt-4 flex gap-2">
        <div aria-hidden="true" className="flex h-44 flex-col justify-between text-right text-[10px] leading-none tabular-nums text-muted"><span>100%</span><span>75%</span><span>50%</span><span>25%</span><span>0%</span></div>
        <div className="min-w-0 flex-1">
          <div role="img" aria-label={`${title}: latest ${latest} percent, average ${average}, highest ${highest}`} className="flex h-44 gap-[3px]">
            {columns.map((c) => (
              <span key={c.at} className="relative min-w-0 flex-1 overflow-hidden rounded-md bg-slate-100 hover:bg-slate-200"
                data-tip={c.average === null ? `${when(c.at, hours)}\nNo reading` : `${when(c.at, hours)}\nAverage ${c.average}%, highest ${c.highest}%`}>
                {c.average !== null && (
                  <>
                    <span className="absolute inset-x-0 bottom-0 opacity-25 transition-[height] duration-500" style={{ height: `${c.highest}%`, backgroundColor: fill(c.highest) }} />
                    <span className="absolute inset-x-0 bottom-0 transition-[height] duration-500" style={{ height: `${c.average}%`, backgroundColor: fill(c.average) }} />
                  </>
                )}
              </span>
            ))}
          </div>
          <div aria-hidden="true" className="mt-1.5 flex justify-between text-[10px] text-muted">
            <span>{when(slots[0].at, hours)}</span><span>{when(slots[Math.floor(slots.length / 2)].at, hours)}</span><span>Now</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The server's load over time, from the readings it saves, so it is still there after a reload. */
export default function LoadHistory() {
  const [hours, setHours] = useState(24);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const read = useCallback(() => api(`/control-center/history?hours=${hours}`, { cache: 'no-store' })
    .then((next) => { setData({ ...next, hours, readAt: Date.now() }); setError(''); })
    .catch((err) => setError(err.message)), [hours]);
  useEffect(() => {
    read();
    const timer = setInterval(() => { if (!document.hidden) read(); }, 60_000);
    return () => clearInterval(timer);
  }, [read]);

  let slots = [];
  let shortened = false;
  if (data) {
    const size = data.bucketSeconds * 1000;
    const found = new Map(data.points.map((p) => [Date.parse(p.at), p]));
    const whole = (data.hours * 3_600_000) / size;
    const last = Math.floor(data.readAt / size) * size;
    // Until the readings go back the whole span, the chart begins at the first one instead of leaving the rest empty.
    const reach = data.points.length ? (last - Date.parse(data.points[0].at)) / size + 1 : whole;
    const count = Math.min(whole, Math.max(24, Math.round(reach)));
    shortened = count < whole;
    // Every slice gets a place, so a gap (a restart, or before recording began) shows as a gap.
    slots = Array.from({ length: count }, (_, i) => { const at = last - (count - 1 - i) * size; return { at, point: found.get(at) }; });
    // The slice now running may have no reading yet; the line should still reach the right edge.
    if (!slots[slots.length - 1].point) slots.pop();
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg">Load history</h2>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="How far back">
          {SPANS.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={hours === value} onClick={() => setHours(value)}
              className={`rounded-full border px-3 py-1 text-[12.5px] font-semibold ${hours === value ? 'border-accent bg-accent text-white' : 'border-line bg-surface text-muted hover:border-accent hover:text-accent'}`}>{label}</button>
          ))}
        </div>
      </div>
      {error && <p role="alert" className="text-[13px] text-red-600">{error}</p>}
      {data && (data.points.length
        ? (
          <>
            <div className="grid gap-4 lg:grid-cols-2">
              <Chart title="CPU" slots={slots} value="cpu" peak="cpuPeak" hours={data.hours} />
              <Chart title="Memory" slots={slots} value="memory" peak="memoryPeak" hours={data.hours} />
            </div>
            <p className="text-[12.5px] text-muted">The solid part is the average in that time, the pale part above it the highest reading. One reading a minute is saved, for 30 days.{shortened && ` There are no readings before ${when(Date.parse(data.points[0].at), data.hours)} in this span, so the graphs start there.`}</p>
          </>
        )
        : <p className="rounded-xl border border-dashed border-line p-5 text-sm text-muted">No readings yet. One is saved every minute.</p>)}
    </section>
  );
}
