const card = 'rounded-2xl border border-line bg-surface shadow-card';

// An address belongs to NandiRank or to the company, and takes that one's colour and logo.
const OWNERS = {
  nandirank: { colour: '#2f5fe0', logo: 'nandirank.png' },
  company: { colour: '#7c3aed', logo: 'portal.png' },
};

/* How quick an answer is: the bars filled, the word for it and its colour. */
const speed = (up, ms) => (!up ? [0, 'Not answering', '#dc2626']
  : ms < 300 ? [4, 'Very fast', '#059669']
    : ms < 800 ? [3, 'Fast', '#059669']
      : ms < 2000 ? [2, 'Slow', '#d97706']
        : [1, 'Very slow', '#d97706']);

const Shade = ({ id }) => (
  <linearGradient id={id} x1="0" x2="1">
    <stop offset="0" stopColor="#000" stopOpacity=".26" />
    <stop offset=".3" stopColor="#fff" stopOpacity=".28" />
    <stop offset=".62" stopColor="#fff" stopOpacity="0" />
    <stop offset="1" stopColor="#000" stopOpacity=".3" />
  </linearGradient>
);

/** A website as a browser window, an API as two machines. */
function Picture({ api, colour, light }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 140 96" className="h-24 w-full max-w-36 drop-shadow-md">
      <defs><Shade id="site-shade" /></defs>
      <ellipse cx="70" cy="90" rx="56" ry="5" fill="#0f172a" opacity=".13" />
      {api ? [10, 48].map((y) => (
        <g key={y}>
          <rect x="14" y={y} width="112" height="34" rx="7" fill={colour} />
          <rect x="14" y={y} width="112" height="34" rx="7" fill="url(#site-shade)" />
          <path d={`M20 ${y + 1.5}h100`} stroke="#fff" strokeOpacity=".7" strokeLinecap="round" />
          {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={26 + i * 8} y={y + 10} width="4" height="14" rx="2" fill="#fff" opacity=".55" />)}
          <rect x="72" y={y + 14} width="24" height="6" rx="3" fill="#0f172a" opacity=".28" />
          <circle cx="112" cy={y + 17} r="4.5" fill={light} stroke="#fff" strokeWidth="1.5" className="server-light" />
        </g>
      )) : (
        <>
          <rect x="14" y="8" width="112" height="76" rx="9" fill={colour} />
          <rect x="14" y="8" width="112" height="76" rx="9" fill="url(#site-shade)" />
          {[24, 33, 42].map((x) => <circle key={x} cx={x} cy="18" r="2.8" fill="#fff" opacity=".75" />)}
          <rect x="20" y="28" width="100" height="50" rx="4" fill="#fff" />
          <g fill="none" stroke={colour} strokeWidth="2.2">
            <circle cx="46" cy="53" r="15" />
            <ellipse cx="46" cy="53" rx="6.5" ry="15" />
            <path d="M31 53h30" />
          </g>
          {[[42, 42], [50, 36], [58, 30]].map(([y, w]) => <rect key={y} x="72" y={y} width={w} height="6" rx="3" fill={colour} opacity=".25" />)}
          <circle cx="112" cy="18" r="4.5" fill={light} stroke="#fff" strokeWidth="1.5" className="server-light" />
        </>
      )}
    </svg>
  );
}

/** One card for each public address: what it is, whether it answered and how quickly. */
export function SiteCards({ sites }) {
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {sites.map((s) => {
        const owner = OWNERS[s.name.includes('NandiRank') ? 'nandirank' : 'company'];
        const [filled, word, tone] = speed(s.up, s.ms);
        return (
          <li key={s.name} className={`${card} relative flex min-w-0 flex-col items-center gap-2 overflow-hidden p-3 text-center ${s.up ? '' : 'border-red-500/50'}`}>
            <div aria-hidden="true" className="absolute inset-x-0 top-0 h-24" style={{ background: `linear-gradient(${owner.colour}1f, transparent)` }} />
            <h3 className="relative flex items-center gap-2 text-[14px] font-bold leading-tight">
              <img src={`/brand/products/${owner.logo}`} alt="" className="h-7 w-7 shrink-0 rounded-lg shadow-sm" />{s.name}
            </h3>
            <p className="relative max-w-full truncate text-[12px] text-muted" title={s.url}>{new URL(s.url).host}</p>
            <div className="relative flex w-full justify-center"><Picture api={s.name.includes('API')} colour={owner.colour} light={s.up ? '#4ade80' : '#f87171'} /></div>
            <p className="font-display text-2xl font-extrabold tabular-nums">{s.status ? <>{s.ms}<span className="ml-0.5 text-[12px] font-semibold text-muted">ms</span></> : <span className="text-[15px] text-muted">No answer</span>}</p>
            {/* Four steps: more filled means a quicker answer. */}
            <div aria-hidden="true" className="grid w-full grid-cols-4 gap-1">
              {[0, 1, 2, 3].map((i) => <span key={i} className="h-2 rounded-full" style={{ backgroundColor: i < filled ? tone : `${tone}26` }} />)}
            </div>
            <p className="mt-auto w-full rounded-xl p-2 text-[12.5px] font-semibold" style={{ backgroundColor: `${tone}1a`, color: tone }}>
              {s.up ? `Up · ${word}` : s.status ? `Error ${s.status}` : 'Down'}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
