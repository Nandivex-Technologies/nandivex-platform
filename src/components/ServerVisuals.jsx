const card = 'rounded-2xl border border-line bg-surface shadow-card';

const PATHS = {
  server: <><rect x="3" y="3" width="18" height="7" rx="2" /><rect x="3" y="14" width="18" height="7" rx="2" /><path d="M7 6.5h.01M7 17.5h.01M12 6.5h5M12 17.5h5" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" /></>,
};

const Icon = ({ name }) => <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{PATHS[name]}</svg>;

/** Four bars, like a phone's signal: more filled means a quicker answer. */
function Signal({ up, ms }) {
  const filled = !up ? 0 : ms < 300 ? 4 : ms < 800 ? 3 : ms < 2000 ? 2 : 1;
  const colour = filled >= 3 ? 'fill-emerald-500' : 'fill-amber-500';
  return (
    <svg aria-hidden="true" width="26" height="20" viewBox="0 0 26 20">
      {[0, 1, 2, 3].map((i) => <rect key={i} x={i * 7} y={15 - i * 5} width="5" height={5 + i * 5} rx="1.5" className={i < filled ? colour : 'fill-line'} />)}
    </svg>
  );
}

/** One small card for each public address: what it is, whether it answered and how quickly. */
export function SiteCards({ sites }) {
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {sites.map((s) => (
        <li key={s.name} className={`${card} p-3 sm:p-4 ${s.up ? '' : 'border-red-500/50'}`}>
          <div className="flex items-center justify-between gap-2">
            <span className={`grid h-9 w-9 place-items-center rounded-xl bg-tint ${s.up ? 'text-accent' : 'text-red-500'}`}><Icon name={s.name.includes('API') ? 'server' : 'globe'} /></span>
            <span className={`inline-flex items-center gap-1.5 text-[12.5px] font-semibold ${s.up ? 'text-emerald-600' : 'text-red-600'}`}>
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${s.up ? 'bg-emerald-500' : 'bg-red-500'}`} />{s.up ? 'Up' : s.status ? `Error ${s.status}` : 'Down'}
            </span>
          </div>
          <p className="mt-2 text-[13.5px] font-semibold leading-tight">{s.name}</p>
          <p className="truncate text-[12px] text-muted" title={s.url}>{new URL(s.url).host}</p>
          <div className="mt-2 flex items-end justify-between gap-2">
            <p className="font-display text-xl font-extrabold tabular-nums">{s.status ? <>{s.ms}<span className="ml-0.5 text-[12px] font-semibold text-muted">ms</span></> : <span className="text-[13px] font-semibold text-muted">No answer</span>}</p>
            <Signal up={s.up} ms={s.ms} />
          </div>
        </li>
      ))}
    </ul>
  );
}
