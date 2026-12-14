import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';

const SPANS = [[1, '1 hour'], [24, '24 hours'], [168, '7 days'], [720, '30 days']];

const when = (ms, hours) => new Date(ms).toLocaleString('en-IN', hours <= 24
  ? { hour: 'numeric', minute: '2-digit' }
  : { day: 'numeric', month: 'short', ...(hours <= 168 ? { hour: 'numeric' } : {}) });

const COLUMNS = 72;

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

// Each resource's colour and drawing. Its line turns amber above 60% and red above 85%.
const LOOKS = {
  CPU: ['#0d9488', 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4'],
  Memory: ['#7c3aed', 'M3 7h18v9H3zM7 10v3M12 10v3M17 10v3M6 16v3M10 16v3M14 16v3M18 16v3'],
};

/** The columns that have readings, in unbroken runs, placed on a 1000 by 100 drawing. */
function runsOf(columns) {
  const step = 1000 / columns.length;
  const runs = [];
  let run = null;
  columns.forEach((c, i) => {
    if (c.average === null) { run = null; return; }
    if (!run) runs.push(run = []);
    run.push({ x: (i + 0.5) * step, average: 100 - c.average, highest: 100 - c.highest });
  });
  // A run reaches the edges of its first and last columns, so a single reading still shows.
  return runs.map((r) => [{ ...r[0], x: r[0].x - step / 2 }, ...r, { ...r[r.length - 1], x: r[r.length - 1].x + step / 2 }]);
}

const lineOf = (run, value) => run.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p[value].toFixed(1)}`).join('');
const areaOf = (run, value) => `${lineOf(run, value)}L${run[run.length - 1].x.toFixed(1)} 100L${run[0].x.toFixed(1)} 100z`;

/** One resource over time, drawn as a hill: the line is the average, the pale hill behind it the highest reading. */
function Chart({ title, slots, value, peak, hours }) {
  const read = slots.filter((s) => s.point);
  const latest = read[read.length - 1]?.point[value] ?? 0;
  const average = read.length ? Math.round(read.reduce((n, s) => n + s.point[value], 0) / read.length) : 0;
  const highest = Math.max(0, ...read.map((s) => s.point[peak]));
  const columns = columnsOf(slots, value, peak);
  const runs = runsOf(columns);
  const [colour, drawing] = LOOKS[title];
  const id = `load-${value}`;
  const end = columns[columns.length - 1]?.average ?? null;
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4" style={{ background: `linear-gradient(90deg, ${colour}1f, ${colour}05)` }}>
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="grid h-11 w-11 place-items-center rounded-xl text-white shadow-sm" style={{ backgroundColor: colour }}>
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={drawing} /></svg>
          </span>
          <div>
            <h3 className="text-[13px] font-semibold text-muted">{title}</h3>
            <p className="font-display text-3xl font-extrabold leading-none tabular-nums">{latest}%<span className="ml-2 text-[12px] font-medium text-muted">latest</span></p>
          </div>
        </div>
        <dl className="flex gap-2 text-center">
          {[['Average', average], ['Highest', highest]].map(([term, n]) => (
            <div key={term} className="rounded-xl border border-line bg-surface px-3 py-1">
              <dt className="text-[11px] text-muted">{term}</dt>
              <dd className="text-[15px] font-bold tabular-nums">{n}%</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="flex gap-2 p-5">
        <div aria-hidden="true" className="flex h-44 flex-col justify-between text-right text-[10px] leading-none tabular-nums text-muted"><span>100%</span><span>75%</span><span>50%</span><span>25%</span><span>0%</span></div>
        <div className="min-w-0 flex-1">
          <div role="img" aria-label={`${title}: latest ${latest} percent, average ${average}, highest ${highest}`} className="relative h-44">
            <svg aria-hidden="true" viewBox="0 0 1000 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
              <defs>
                <linearGradient id={`${id}-line`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100">
                  {[[0, '#dc2626'], [0.15, '#dc2626'], [0.15, '#d97706'], [0.4, '#d97706'], [0.4, colour], [1, colour]].map(([offset, stop], i) => <stop key={i} offset={offset} stopColor={stop} />)}
                </linearGradient>
                <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor={colour} stopOpacity=".45" />
                  <stop offset="1" stopColor={colour} stopOpacity=".06" />
                </linearGradient>
              </defs>
              {[0, 25, 50, 75, 100].map((y) => <path key={y} d={`M0 ${y}H1000`} className="stroke-line" strokeDasharray={y === 100 ? undefined : '4 4'} vectorEffect="non-scaling-stroke" />)}
              {runs.map((run) => (
                <g key={run[0].x}>
                  <path d={areaOf(run, 'highest')} fill={colour} opacity=".13" />
                  <path d={areaOf(run, 'average')} fill={`url(#${id}-fill)`} />
                  <path d={lineOf(run, 'average')} fill="none" stroke={`url(#${id}-line)`} strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                </g>
              ))}
            </svg>
            {end !== null && <span aria-hidden="true" className="absolute right-0 h-3 w-3 translate-x-1/2 translate-y-1/2 rounded-full border-2 border-white shadow" style={{ bottom: `${end}%`, backgroundColor: colour }} />}
            {/* Unseen columns over the drawing, so each time can be pointed at. */}
            <div className="absolute inset-0 flex">
              {columns.map((c) => (
                <span key={c.at} className="min-w-0 flex-1 hover:bg-slate-500/10"
                  data-tip={c.average === null ? `${when(c.at, hours)}\nNo reading` : `${when(c.at, hours)}\nAverage ${c.average}%, highest ${c.highest}%`} />
              ))}
            </div>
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
            <p className="text-[12.5px] text-muted">The line is the average in that time, the pale area above it the highest reading. One reading a minute is saved, for 30 days.{shortened && ` There are no readings before ${when(Date.parse(data.points[0].at), data.hours)} in this span, so the graphs start there.`}</p>
          </>
        )
        : <p className="rounded-xl border border-dashed border-line p-5 text-sm text-muted">No readings yet. One is saved every minute.</p>)}
    </section>
  );
}
