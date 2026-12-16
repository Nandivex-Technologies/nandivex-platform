import { formatBytes } from '../lib/storageApi.js';
import { fmtDateTime } from '../lib/taskRules.js';

/* The Control center's server, two databases and S3 bucket, drawn in SVG with the products' own logos. */

const BACKUP_LATE_MS = 7 * 3_600_000; // one is due every 6 hours
const percent = (n) => `${n > 0 && n < 10 ? n.toFixed(1) : Math.round(n)}%`;
const LOGOS = '/brand/products';

const Logo = ({ file, className }) => <img src={`${LOGOS}/${file}`} alt="" className={`shrink-0 object-contain ${className}`} />;

/* The line drawings used for things that have no logo of their own. */
const PATHS = {
  download: 'M12 4v11m0 0-4-4m4 4 4-4M5 20h14',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  backup: 'M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4M12 8v4l3 2',
  certificate: 'M12 3a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM8.5 14 7 21l5-2.5 5 2.5-1.5-7',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18-3-3-3-15 0-18z',
  box: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  task: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9',
  chat: 'M4 5h16v11H9l-5 4z',
  person: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21a8 8 0 0 1 16 0',
  check: 'M5 12.5 10 17l9-10',
  alert: 'M12 7v6m0 4h.01',
};

const Icon = ({ name, className = 'h-4 w-4' }) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d={PATHS[name]} />
  </svg>
);

function Backup({ last }) {
  const late = last && Date.now() - Date.parse(last.at) > BACKUP_LATE_MS;
  const tone = !last || late ? 'bg-red-500/10 text-red-600' : 'bg-emerald-500/10 text-emerald-600';
  return (
    <div className={`flex w-full items-center gap-2.5 rounded-xl p-2.5 text-left ${tone}`}>
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-current">
        <Icon name={!last || late ? 'alert' : 'check'} className="h-4 w-4 text-white" />
      </span>
      <div className="min-w-0">
        <p className="text-[12px] font-semibold">{!last ? 'No backup found' : `Backup ${late ? 'late' : 'on time'} · ${formatBytes(last.bytes)}`}</p>
        {last && <p className="text-[12.5px] font-semibold tabular-nums text-ink">{fmtDateTime(last.at)}</p>}
      </div>
    </div>
  );
}

/** The database as one big drum in the product's colour, with its readings on a dark screen on its front, the same as
 *  the server's: its space, the machine it runs on and its open connections. */
function Drum({ name, colour, database, load, limit }) {
  const ok = load?.state === 'ok';
  const open = database?.connections ?? (ok ? load.connections : null);
  // Both projects are on the same free size, so the portal's own limit holds for one that does not say.
  const allowed = database?.maxConnections;
  const rows = [
    { label: 'Space', share: database && limit ? (database.bytes / limit) * 100 : null,
      value: database ? formatBytes(database.bytes) : '–', of: database && limit ? formatBytes(limit) : null },
    ...[['CPU', ok ? load.cpu : null], ['RAM', ok ? load.ram : null], ['Disk', ok ? load.disk : null]]
      .map(([label, share]) => ({ label, share, value: share === null ? '–' : percent(share) })),
    { label: 'Connections', share: open !== null && allowed ? (open / allowed) * 100 : null,
      value: open ?? '–', of: open !== null && allowed ? allowed : null },
  ];
  const id = `drum-${colour.slice(1)}`;
  const side = 'M6 30v236c0 14 47 26 104 26s104-12 104-26V30';
  return (
    <svg viewBox="0 0 220 300" className="block w-full max-w-[19rem] drop-shadow-lg" role="img"
      aria-label={`${name} database: ${rows.map((r) => `${r.label} ${r.value}${r.of ? ` of ${r.of}` : ''}`).join(', ')}`}>
      <defs>
        <linearGradient id={id} x1="0" x2="1">
          <stop offset="0" stopColor="#000" stopOpacity=".3" />
          <stop offset=".22" stopColor="#fff" stopOpacity=".26" />
          <stop offset=".6" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".34" />
        </linearGradient>
      </defs>
      <path d={side} fill={colour} />
      <path d={side} fill={`url(#${id})`} />
      {/* The lid. */}
      <ellipse cx="110" cy="30" rx="104" ry="26" fill={colour} />
      <ellipse cx="110" cy="30" rx="104" ry="26" fill="#fff" opacity=".45" />
      <ellipse cx="110" cy="30" rx="102" ry="24.5" fill="none" stroke="#fff" strokeOpacity=".8" strokeWidth="1.5" />
      <ellipse cx="110" cy="30" rx="66" ry="14" fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="1.5" />
      {/* The joint between the drum and its foot. */}
      <path d="M6 252c0 14 47 26 104 26s104-12 104-26" fill="none" stroke="#fff" strokeOpacity=".45" strokeWidth="2" />
      <circle cx="110" cy="285" r="3.5" fill="#4ade80" stroke="#fff" strokeWidth="1" className="server-light" />
      <rect x="20" y="66" width="180" height="180" rx="9" fill="#0f172a" stroke="#fff" strokeOpacity=".4" strokeWidth="1.5" />
      {rows.map((r, i) => {
        const y = 85 + i * 34;
        const tone = r.share === null ? '#94a3b8' : LEVELS[level(r.share)];
        return (
          <g key={r.label}>
            <text x="30" y={y} fontSize="10.5" fontWeight="600" fill="#cbd5e1">{r.label.toUpperCase()}</text>
            <text x="190" y={y} fontSize="15.5" fontWeight="800" textAnchor="end" fill={tone} className="tabular-nums">
              {r.value}
              {r.of && <tspan fontSize="10.5" fontWeight="500" fill="#94a3b8"> of {r.of}</tspan>}
            </text>
            <rect x="30" y={y + 6} width="160" height="7" rx="3.5" fill="#334155" />
            {r.share !== null && <rect x="30" y={y + 6} width={Math.max(5, Math.min(100, r.share) * 1.6)} height="7" rx="3.5" fill={tone} className="transition-all duration-500" />}
          </g>
        );
      })}
    </svg>
  );
}

/** One product's database. `backup` is left out where backups cannot be read (a laptop). */
export function DatabaseCard({ product, database, load, limit, location, backup }) {
  return (
    <section className="relative flex min-w-0 flex-col items-center justify-between gap-2 overflow-hidden rounded-2xl border border-line p-3 text-center">
      <div aria-hidden="true" className="absolute inset-x-0 top-0 h-24" style={{ background: `linear-gradient(${product.colour}1f, transparent)` }} />
      <h4 className="relative flex items-center gap-2 text-[15px] font-bold">
        <Logo file={product.logo} className="h-7 w-7 rounded-lg shadow-sm" />{product.name}
      </h4>
      <div className="relative flex w-full justify-center"><Drum name={product.name} colour={product.colour} database={database} load={load} limit={limit} /></div>
      {load?.state === 'off' && <p className="text-[11.5px] text-muted">CPU, RAM and disk need this project's Supabase key on the server.</p>}
      {load?.state === 'failed' && <p className="text-[11.5px] text-amber-600">Supabase did not give CPU, RAM and disk.</p>}
      {location && (
        <p className="flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-[12px] font-semibold">
          <Logo file="postgresql.svg" className="h-4 w-4" />{location}
        </p>
      )}
      {backup !== undefined && <div className="w-full"><Backup last={backup} /></div>}
    </section>
  );
}

// On the server's dark screen: fine, high, nearly full.
const LEVELS = ['#34d399', '#fbbf24', '#f87171'];
const level = (share) => (share >= 90 ? 2 : share >= 75 ? 1 : 0);
const SERVER = '#0d9488';

/** The whole app server as one rack box, shaded like the database drives: its name, a screen with the three readings,
 *  and a plate at the right end where the restart button sits. */
function ServerBox({ name, readings, down, plate }) {
  const width = plate ? 368 : 306;
  const light = LEVELS[down ? 2 : Math.max(...readings.map((r) => level(r.share)))];
  return (
    <svg viewBox={`0 0 ${width} 172`} className="block w-full drop-shadow-lg" role="img"
      aria-label={`${name}: ${readings.map((r) => `${r.label} ${r.value}${r.of ? ` of ${r.of}` : ''}`).join(', ')}`}>
      <defs>
        <linearGradient id="chassis" x1="0" x2="1">
          <stop offset="0" stopColor="#000" stopOpacity=".3" />
          <stop offset=".22" stopColor="#fff" stopOpacity=".24" />
          <stop offset=".6" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".32" />
        </linearGradient>
        <linearGradient id="screen" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1e293b" />
          <stop offset="1" stopColor="#0b1220" />
        </linearGradient>
      </defs>
      <ellipse cx={width / 2} cy="165" rx={width / 2 - 14} ry="6" fill="#0f172a" opacity=".14" />
      {/* The lid, seen a little from above. */}
      <path d={`M4 22 22 6h${width - 44}l18 16z`} fill={SERVER} />
      <path d={`M4 22 22 6h${width - 44}l18 16z`} fill="#fff" opacity=".45" />
      <rect x="4" y="20" width={width - 8} height="140" rx="12" fill={SERVER} />
      <rect x="4" y="20" width={width - 8} height="140" rx="12" fill="url(#chassis)" />
      <path d={`M14 22h${width - 28}`} stroke="#fff" strokeOpacity=".65" strokeWidth="1.5" strokeLinecap="round" />
      {/* The handle it slides out by, and the air holes beside it. */}
      <rect x="13" y="38" width="9" height="104" rx="4.5" fill="#fff" opacity=".6" />
      {Array.from({ length: 30 }, (_, i) => <circle key={i} cx={32 + (i % 3) * 7} cy={66 + Math.floor(i / 3) * 8} r="2.2" fill="#0f172a" opacity=".32" />)}
      <circle cx="39" cy="44" r="7.5" fill="#fff" opacity=".85" />
      <circle cx="39" cy="44" r="4.5" fill={light} className="server-light" />
      <rect x="56" y="32" width="236" height="116" rx="9" fill="url(#screen)" stroke="#fff" strokeOpacity=".4" strokeWidth="1.5" />
      <text x="68" y="49" fontSize="11" fontWeight="700" fill="#f8fafc">{name}</text>
      <path d="M68 57h212" stroke="#334155" />
      {readings.map((r, i) => {
        const y = 74 + i * 26;
        const colour = LEVELS[level(r.share)];
        return (
          <g key={r.label}>
            <text x="68" y={y} fontSize="9" fontWeight="600" fill="#94a3b8">{r.label.toUpperCase()}</text>
            <text x="280" y={y} fontSize="12" fontWeight="800" textAnchor="end" fill={colour} className="tabular-nums">
              {r.value}
              {r.of && <tspan fontSize="8.5" fontWeight="500" fill="#94a3b8"> of {r.of}</tspan>}
            </text>
            <rect x="68" y={y + 5} width="212" height="6" rx="3" fill="#334155" />
            <rect x="68" y={y + 5} width={Math.max(4, Math.min(100, r.share) * 2.12)} height="6" rx="3" fill={colour} className="transition-all duration-500" />
          </g>
        );
      })}
      {plate && <rect x="298" y="46" width="56" height="88" rx="10" fill="#fff" opacity=".93" />}
    </svg>
  );
}

/** The server box with what else is known about it under it. `action` sits on the box's plate. */
export function ServerCard({ name, readings, down, facts, action }) {
  return (
    <div className="flex h-full flex-col justify-between gap-4">
      <div className="flex flex-1 items-center justify-center">
        <div className="relative w-full max-w-2xl">
          <ServerBox name={name} readings={readings} down={down} plate={!!action} />
          {action && <div className="absolute inset-y-0 right-[4%] flex w-[15%] items-center justify-center pt-[2%]">{action}</div>}
        </div>
      </div>
      <dl className="grid grid-cols-3 gap-2 rounded-xl p-3 text-center" style={{ backgroundColor: `${SERVER}14` }}>
        {facts.map((f) => (
          <div key={f.term} className="min-w-0">
            <dt className="text-[12px] text-muted">{f.term}</dt>
            <dd className="text-[14px] font-bold tabular-nums">{f.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

// What each kind of file is called, its colour and its drawing. The colour belongs to the kind, whatever its size.
const KINDS = {
  apps: ['App downloads', '#2a78d6', 'download'],
  portal: ['Portal files', '#6d4bd8', 'folder'],
  backups: ['Database backups', '#10a574', 'backup'],
  certificates: ['Certificates', '#d99000', 'certificate'],
  deploy: ['Website and deploy files', '#0f8a3c', 'globe'],
  other: ['Other', '#64748b', 'box'],
};

// A line inside a kind shows the product's logo where there is one, else a drawing, else the kind's drawing.
const ITEM_LOGOS = { Vasuki: 'vasuki.png', Nandi: 'nandi.png', Nira: 'nira.png', Portal: 'portal.png', NandiRank: 'nandirank.png', 'NandiRank testing': 'nandirank.png' };
const ITEM_ICONS = { 'Company storage': 'folder', 'Task files': 'task', 'Standup files': 'chat', 'Profile pictures and documents': 'person' };

/** One bucket for everything, filled in layers: each layer's height is that kind's share of the whole. */
function Bucket({ categories, total }) {
  const top = 72;
  const height = 112;
  let y = top + height + 20;
  const layers = categories.map((c) => {
    // A very small kind still shows as a line.
    const h = Math.max(2.5, (c.bytes / (total || 1)) * height);
    y -= h;
    return { id: c.id, y, h };
  });
  const body = 'M18 62C18 73 52 82 100 82s82-9 82-20l-21 132c-2 11-29 18-61 18s-59-7-61-18z';
  return (
    <svg aria-hidden="true" viewBox="0 0 200 232" className="h-40 w-auto shrink-0">
      <defs>
        <linearGradient id="pail" x1="0" x2="1">
          <stop offset="0" stopColor="#0f172a" stopOpacity=".22" />
          <stop offset=".28" stopColor="#fff" stopOpacity=".42" />
          <stop offset=".55" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#0f172a" stopOpacity=".3" />
        </linearGradient>
        <linearGradient id="pail-inside" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#94a3b8" />
          <stop offset="1" stopColor="#e2e8f0" />
        </linearGradient>
        <clipPath id="pail-shape"><path d={body} /></clipPath>
      </defs>
      <ellipse cx="100" cy="216" rx="78" ry="12" fill="#0f172a" opacity=".13" />
      <path d="M20 62C20-6 180-6 180 62" fill="none" stroke="#94a3b8" strokeWidth="5" strokeLinecap="round" />
      <rect x="76" y="5" width="48" height="13" rx="6.5" fill="#475569" />
      <ellipse cx="100" cy="62" rx="82" ry="20" fill="url(#pail-inside)" />
      <g clipPath="url(#pail-shape)">
        <rect y="40" width="200" height="190" fill="#e2e8f0" />
        {layers.map((l) => <rect key={l.id} y={l.y} width="200" height={l.h + 0.5} fill={KINDS[l.id][1]} />)}
        <rect y="40" width="200" height="190" fill="url(#pail)" />
      </g>
      <ellipse cx="100" cy="62" rx="82" ry="20" fill="none" stroke="#cbd5e1" strokeWidth="6" />
      {[20, 180].map((x) => <circle key={x} cx={x} cy="62" r="7" fill="#f8fafc" stroke="#94a3b8" strokeWidth="2.5" />)}
      {/* The S3 mark, on a label stuck to the front. */}
      <rect x="76" y="104" width="48" height="52" rx="10" fill="#fff" opacity=".95" />
      <image href={`${LOGOS}/amazons3.svg`} x="83" y="113" width="34" height="34" />
    </svg>
  );
}

function ItemMark({ name, colour, fallback }) {
  if (ITEM_LOGOS[name]) return <Logo file={ITEM_LOGOS[name]} className="h-7 w-7 rounded-lg" />;
  return (
    <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-lg" style={{ backgroundColor: `${colour}1f`, color: colour }}>
      <Icon name={ITEM_ICONS[name] ?? fallback} />
    </span>
  );
}

/** The releases of an app that are kept, newest first. The newest is the one people download. */
function Versions({ list, colour }) {
  return (
    <ul className="mt-2 space-y-1">
      {list.map((v, n) => (
        <li key={v.version} className="flex items-baseline gap-2 text-[12px]">
          <span className="font-semibold tabular-nums">v{v.version}</span>
          {n === 0 && <span className="rounded-full px-1.5 text-[10.5px] font-bold" style={{ backgroundColor: `${colour}1f`, color: colour }}>Latest</span>}
          <span className="flex-1 text-right text-muted">{new Date(v.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
          <span className="whitespace-nowrap tabular-nums text-muted">{formatBytes(v.bytes)}</span>
        </li>
      ))}
    </ul>
  );
}

function Kind({ category, total }) {
  const [label, colour, icon] = KINDS[category.id];
  const share = (category.bytes / (total || 1)) * 100;
  return (
    <li className="flex min-w-0 flex-auto flex-col overflow-hidden rounded-2xl border border-line">
      <div className="flex items-center gap-3 p-3" style={{ background: `linear-gradient(90deg, ${colour}1f, ${colour}08)` }}>
        <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white shadow-sm" style={{ backgroundColor: colour }}>
          <Icon name={icon} className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-bold leading-tight">{label}</p>
          <p className="text-[12px] text-muted">{category.files} files · {percent(share)}</p>
        </div>
        <p className="whitespace-nowrap font-display text-lg font-extrabold tabular-nums">{formatBytes(category.bytes)}</p>
      </div>
      <dl className="flex flex-1 flex-col justify-around gap-2.5 p-3">
        {category.items.map((i) => (
          <div key={i.name} className="flex items-center gap-2.5">
            <ItemMark name={i.name} colour={colour} fallback={icon} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
                <dt className="min-w-0 break-words font-medium">{i.name}</dt>
                <dd className="whitespace-nowrap tabular-nums text-muted">{formatBytes(i.bytes)}</dd>
              </div>
              {/* How much of this kind the line is. */}
              <div aria-hidden="true" className="mt-1 h-1.5 overflow-hidden rounded-full" style={{ backgroundColor: `${colour}1f` }}>
                <div className="h-full rounded-full" style={{ width: `${Math.max(1.5, (i.bytes / (category.bytes || 1)) * 100)}%`, backgroundColor: colour }} />
              </div>
              {i.versions && <Versions list={i.versions} colour={colour} />}
            </div>
          </div>
        ))}
      </dl>
    </li>
  );
}

// Spelled out so that the class names exist in the built stylesheet.
const SPREAD = ['', '', 'lg:grid-cols-2', 'lg:grid-cols-3'];
// S3 Standard in Mumbai, for one GB kept a month.
const DOLLARS_PER_GB = 0.025;

/** Deals the kinds into columns, each to the shortest so far, so the columns end up about as tall as each other. */
function columns(categories) {
  const out = Array.from({ length: Math.min(3, categories.length) }, () => ({ tall: 0, list: [] }));
  for (const c of categories) {
    const short = out.reduce((a, b) => (b.tall < a.tall ? b : a));
    short.list.push(c);
    short.tall += 2 + c.items.reduce((n, i) => n + 1 + (i.versions?.length ?? 0) / 2, 0);
  }
  return out;
}

export function Stored({ s3, card }) {
  if (!s3) return <p className="rounded-xl border border-dashed border-line p-4 text-sm text-muted">S3 can be read only on the live server, not on this computer.</p>;
  const total = s3.categories.reduce((n, c) => n + c.bytes, 0);
  const files = s3.categories.reduce((n, c) => n + c.files, 0);
  const cost = (total / 1024 ** 3) * DOLLARS_PER_GB;
  const spread = columns(s3.categories);
  return (
    <div className={`${card} space-y-4 p-4 sm:p-5`}>
      <div className="flex flex-col items-center gap-4 rounded-2xl border border-line p-4 sm:flex-row sm:gap-6" style={{ background: 'linear-gradient(90deg, #2a78d61f, #2a78d605)' }}>
        <Bucket categories={s3.categories} total={total} />
        <div className="w-full min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-muted">Total stored in S3</p>
          <p className="font-display text-5xl font-extrabold tabular-nums">{formatBytes(total)}</p>
          <p className="mt-1 text-[13px] text-muted">{files} files · no size limit · storage costs {cost < 0.01 ? 'less than $0.01' : `about $${cost.toFixed(2)}`} a month</p>
          {/* The whole bucket as one line, in the same colours as the cards under it. */}
          <div aria-hidden="true" className="mt-4 flex h-3.5 gap-0.5 overflow-hidden rounded-full">
            {s3.categories.map((c) => <div key={c.id} style={{ flex: `${c.bytes} 1 0`, minWidth: 4, backgroundColor: KINDS[c.id][1] }} />)}
          </div>
          <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1">
            {s3.categories.map((c) => (
              <li key={c.id} className="flex items-center gap-1.5 text-[12px]">
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: KINDS[c.id][1] }} />
                {KINDS[c.id][0]} <strong className="tabular-nums">{formatBytes(c.bytes)}</strong>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className={`grid gap-3 ${SPREAD[spread.length] ?? ''}`}>
        {spread.map((col) => (
          <ul key={col.list[0].id} className="flex min-w-0 flex-col gap-3">
            {col.list.map((c) => <Kind key={c.id} category={c} total={total} />)}
          </ul>
        ))}
      </div>
      {!s3.all && <p className="text-[12.5px] text-amber-600">The account has more buckets, which the portal is not yet allowed to see.</p>}
      {s3.unread > 0 && <p className="text-[12.5px] text-amber-600">{s3.unread} could not be read, so the total is short.</p>}
    </div>
  );
}
