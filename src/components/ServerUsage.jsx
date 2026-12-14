import RestartServer from './RestartServer.jsx';
import { formatBytes } from '../lib/storageApi.js';
import { fmtDateTime } from '../lib/taskRules.js';

/* What actually uses the AWS account: rings for the server's CPU, memory and disk split by who is using them, the
   server drawn as a rack server with a module for each container, and a bucket of S3 data for each product. */

const card = 'rounded-2xl border border-line bg-surface shadow-card';
const BACKUP_LATE_MS = 7 * 3_600_000; // one is due every 6 hours
const STALE_MS = 2 * 60_000;

const PRODUCTS = [
  { id: 'portal', name: 'Portal', colour: '#7c3aed', folder: 'platform', owns: /^(nandivex|livekit)/ },
  { id: 'nandirank', name: 'NandiRank', colour: '#0891b2', folder: 'rank', owns: /^parakh/ },
  { id: 'shared', name: 'Website and shared', colour: '#db2777', folder: 'site', owns: /./ },
];
const NAMES = {
  'caddy-caddy-1': 'Front door',
  'nandivex-api-1': 'Portal API',
  'parakh-api-1': 'NandiRank API',
  'livekit-livekit-1': 'Live meetings',
  'livekit-egress-1': 'Meeting recorder',
  'livekit-redis-1': 'Meeting cache',
};

const percent = (n) => `${n > 0 && n < 10 ? n.toFixed(1) : Math.round(n)}%`;
const load = (share) => (share >= 60 ? '#dc2626' : share >= 25 ? '#d97706' : '#059669');
// Against a container's own memory limit, where it has one, the warnings come later.
const nearLimit = (share) => (share >= 90 ? '#dc2626' : share >= 75 ? '#d97706' : null);
const total = (share) => (share >= 90 ? 'text-red-600' : share >= 75 ? 'text-amber-600' : 'text-slate-900');

/** One reading on the server's own front: all of it in use as a number, and a strip coloured by who is using it. */
function Meter({ label, share, detail, parts }) {
  return (
    <div className="min-w-0" role="img" aria-label={`${label}: ${share}% in use. ${parts.map((p) => `${p.name} ${percent(p.share)}`).join(', ')}`}>
      <p className="flex flex-col sm:flex-row sm:flex-wrap sm:items-baseline sm:justify-between sm:gap-x-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{label}</span>
        <span className={`font-display text-xl font-extrabold tabular-nums sm:text-2xl ${total(share)}`}>{share}%</span>
      </p>
      <span className="mt-1 flex h-3 overflow-hidden rounded-sm bg-slate-200">
        {parts.map((p) => p.share > 0 && (
          <span key={p.name} className="h-full transition-[width] duration-500" style={{ width: `${p.share}%`, backgroundColor: p.colour }}
            data-tip={`${p.name}\n${percent(p.share)}${p.text ? `, ${p.text}` : ''}`} />
        ))}
      </span>
      <p className="mt-1 text-[11.5px] leading-tight text-slate-500">{detail}</p>
    </div>
  );
}

/** One container, drawn as a module slotted into the server: a light, a small screen and a handle. */
function Blade({ container, cores, memory, stale }) {
  const name = NAMES[container.name] || container.name;
  const up = container.up && !stale;
  const cpu = container.cpu / cores;
  const ram = (container.memory / memory) * 100;
  const used = container.limit ? (container.memory / container.limit) * 100 : 0;
  // Each bar has its own colour, and the light takes the worse of the two.
  const cpuColour = load(Math.min(100, cpu));
  const ramColour = container.limit ? nearLimit(used) || load(Math.min(100, ram)) : load(Math.min(100, ram));
  const colours = ['#059669', '#d97706', '#dc2626'];
  const light = up ? colours[Math.max(colours.indexOf(cpuColour), colours.indexOf(ramColour))] : stale ? '#64748b' : '#ef4444';
  const bar = (y, share, colour) => (
    <g>
      <rect x="62" y={y} width="182" height="6" rx="3" fill="#e2e8f0" />
      <rect x="62" y={y} width={Math.max(3, Math.min(100, share) * 1.82)} height="6" rx="3" fill={colour} className="transition-all duration-500" />
    </g>
  );
  return (
    <svg viewBox="0 0 260 104" className="w-full" role="img" data-tip={`${name}\n${stale ? 'No recent report' : container.status}${up && container.disk ? `\n${formatBytes(container.disk)} on disk` : ''}${up && !container.limit ? '\nNo memory limit' : ''}`}
      aria-label={`${name}: ${up ? `CPU ${percent(cpu)}, memory ${formatBytes(container.memory)}${container.limit ? ` of a ${formatBytes(container.limit)} limit` : ''}` : stale ? 'no recent report' : 'stopped'}`}>
      <rect width="260" height="104" rx="5" fill="url(#steel)" />
      <rect x=".75" y=".75" width="258.5" height="102.5" rx="4.5" fill="none" stroke="#94a3b8" strokeOpacity=".7" />
      {/* The handle it slides out by. */}
      <rect x="8" y="10" width="16" height="84" rx="4" fill="#94a3b8" />
      <rect x="12" y="16" width="8" height="72" rx="3" fill="url(#chrome)" />
      {/* Air holes. */}
      {Array.from({ length: 24 }, (_, i) => <circle key={i} cx={35 + (i % 3) * 7} cy={38 + Math.floor(i / 3) * 7.5} r="2.2" fill="#94a3b8" />)}
      <circle cx="42" cy="18" r="6" fill="#cbd5e1" />
      <circle cx="42" cy="18" r="3.8" fill={light} className={up ? 'server-light' : undefined} />
      <text x="62" y="22" fontSize="14" fontWeight="700" fill="#0f172a">{name}</text>
      <rect x="56" y="30" width="194" height="64" rx="5" fill="#fff" stroke="#cbd5e1" strokeWidth="2" />
      {up ? (
        <>
          <text x="62" y="46" fontSize="11" fill="#64748b">CPU</text>
          <text x="244" y="46" fontSize="13" fontWeight="700" textAnchor="end" fill={cpuColour} className="tabular-nums">{percent(cpu)}</text>
          {bar(51, cpu, cpuColour)}
          <text x="62" y="76" fontSize="11" fill="#64748b">MEMORY</text>
          <text x="244" y="76" fontSize="13" fontWeight="700" textAnchor="end" fill={ramColour}>
            {formatBytes(container.memory)}
            <tspan fontSize="10" fontWeight="500" fill="#64748b"> of {formatBytes(container.limit || memory)}</tspan>
          </text>
          {bar(81, container.limit ? used : ram, ramColour)}
        </>
      ) : <text x="153" y="67" fontSize="14" fontWeight="700" textAnchor="middle" fill={light}>{stale ? 'NO REPORT' : 'STOPPED'}</text>}
    </svg>
  );
}

const Screws = () => (
  <div aria-hidden="true" className="hidden w-5 shrink-0 flex-col items-center justify-between py-3 sm:flex" style={{ background: 'linear-gradient(90deg,#64748b,#cbd5e1,#64748b)' }}>
    {[0, 1, 2].map((i) => <span key={i} className="h-3 w-3 rounded-full" style={{ background: 'radial-gradient(circle at 35% 35%,#e2e8f0,#334155)' }} />)}
  </div>
);

/** The app server itself: a rack server seen from the front, with one bay for each product. */
function Rack({ groups, uptime, reporting, onServer, readings, restart, ...box }) {
  return (
    <div className="drop-shadow-xl">
      <svg aria-hidden="true" viewBox="0 0 1000 34" preserveAspectRatio="none" className="block h-6 w-full">
        <path d="M34 0H966L1000 34H0Z" fill="#cbd5e1" />
        {Array.from({ length: 46 }, (_, i) => <path key={i} d={`M${190 + i * 14} 9l-3 16`} stroke="#94a3b8" strokeWidth="5" strokeLinecap="round" />)}
      </svg>
      <div className="flex overflow-hidden rounded-b-lg border border-slate-300 bg-slate-100">
        <Screws />
        <div className="min-w-0 flex-1 p-3 sm:p-4">
          <div className="mb-3 grid grid-cols-[1fr_auto] items-center gap-3 border-b border-slate-300 pb-3 text-[12.5px] text-slate-600 lg:grid-cols-[auto_1fr_auto] lg:gap-6">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-slate-300 bg-white">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
              </span>
              <p>
                <span className="block text-[14px] font-bold text-slate-900">{onServer ? 'App server, AWS Mumbai' : 'This computer, standing in for the server'}</span>
                running for {uptime}
              </p>
            </div>
            <div className="order-last col-span-2 grid min-w-0 grid-cols-3 gap-3 rounded-md border border-slate-200 bg-white px-3 py-2 sm:gap-6 lg:order-none lg:col-span-1">
              {readings.map((r) => <Meter key={r.label} {...r} />)}
            </div>
            {restart && <RestartServer problem={restart.problem} />}
          </div>
          {!reporting && (
            <p className="mb-3 rounded-lg border border-dashed border-slate-400 p-3 text-[13px] text-slate-600">
              {onServer ? 'The containers are not reporting yet. Run this once on the server:' : 'The containers are shown on the live server only, not on this computer.'}
              {onServer && <code className="mt-1.5 block rounded bg-white px-2 py-1 text-[12px] [overflow-wrap:anywhere]">sudo sh /opt/nandivex/src/deploy/container-stats.sh</code>}
            </p>
          )}
          <div className="space-y-3">
            {groups.filter((g) => g.containers.length).map((g) => (
              <section key={g.id} className="rounded-lg bg-white p-2.5" style={{ borderLeft: `5px solid ${g.colour}` }}>
                <h3 className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-[13.5px] font-bold text-slate-900">
                  {g.name}
                  {g.pages > 0 && <span className="text-[12px] font-normal text-slate-500">web pages {formatBytes(g.pages)}</span>}
                </h3>
                <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
                  {g.containers.map((c) => <Blade key={c.name} container={c} {...box} />)}
                </div>
              </section>
            ))}
          </div>
        </div>
        <Screws />
      </div>
    </div>
  );
}

/** A bucket with a handle, with the papers it holds showing over the rim. */
function BucketPicture({ colour }) {
  const id = `pail${colour.slice(1)}`;
  return (
    <svg aria-hidden="true" viewBox="0 0 160 170" className="h-28 w-auto">
      <defs>
        <linearGradient id={id} x1="0" x2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".35" />
          <stop offset=".32" stopColor="#fff" stopOpacity=".75" />
          <stop offset=".6" stopColor="#fff" stopOpacity=".5" />
          <stop offset="1" stopColor="#fff" stopOpacity=".25" />
        </linearGradient>
      </defs>
      <ellipse cx="80" cy="158" rx="54" ry="9" fill="#000" opacity=".18" />
      {/* The far half of the handle and the dark inside come before the papers. */}
      <path d="M16 62C16 2 144 2 144 62" fill="none" stroke="#94a3b8" strokeWidth="5" strokeLinecap="round" />
      <ellipse cx="80" cy="62" rx="66" ry="17" fill="#e2e8f0" />
      <g stroke="#94a3b8" strokeWidth="1.2">
        <path d="M46 30l30-5 7 46-30 5z" fill="#f8fafc" />
        <path d="M78 24h30l0 48H78z" fill="#e2e8f0" />
        <path d="M100 34l24 8-12 36-24-8z" fill="#fff" />
      </g>
      <path d="M52 40l18-3M54 48l18-3M84 34h18M84 42h18M84 50h12" stroke="#94a3b8" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M14 62C14 71 44 79 80 79s66-8 66-17l-17 84c-2 8-24 13-49 13s-47-5-49-13z" fill={colour} />
      <path d="M14 62C14 71 44 79 80 79s66-8 66-17l-17 84c-2 8-24 13-49 13s-47-5-49-13z" fill={`url(#${id})`} />
      <path d="M22 100c14 9 102 9 116 0M27 128c13 8 93 8 106 0" fill="none" stroke="#64748b" strokeOpacity=".25" strokeWidth="3" />
      <path d="M14 62C14 71 44 79 80 79s66-8 66-17" fill="none" stroke="#e2e8f0" strokeWidth="6" strokeLinecap="round" />
      {[16, 144].map((x) => <circle key={x} cx={x} cy="66" r="6" fill="#f1f5f9" stroke="#94a3b8" strokeWidth="2" />)}
    </svg>
  );
}

/** A database as a stack of disks. Where its plan has a limit, the stack fills up to it. */
function DatabasePicture({ colour, share }) {
  const level = share === null ? null : Math.max(3, Math.min(100, share));
  const top = level === null ? 22 : 118 - level * 0.96;
  return (
    <svg aria-hidden="true" viewBox="0 0 160 140" className="h-28 w-32 shrink-0">
      <defs>
        <linearGradient id="drum" x1="0" x2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".25" />
          <stop offset=".35" stopColor="#fff" stopOpacity=".7" />
          <stop offset="1" stopColor="#fff" stopOpacity=".2" />
        </linearGradient>
      </defs>
      <ellipse cx="80" cy="128" rx="54" ry="9" fill="#000" opacity=".16" />
      <path d="M30 22v96c0 8 22 14 50 14s50-6 50-14V22" fill="#e2e8f0" />
      <path d={`M30 ${top}c0 8 22 14 50 14s50-6 50-14V118c0 8-22 14-50 14s-50-6-50-14z`} fill={colour} />
      <path d="M30 22v96c0 8 22 14 50 14s50-6 50-14V22" fill="url(#drum)" />
      {[54, 86].map((y) => <path key={y} d={`M30 ${y}c0 8 22 14 50 14s50-6 50-14`} fill="none" stroke="#64748b" strokeOpacity=".35" strokeWidth="3" />)}
      <ellipse cx="80" cy="22" rx="50" ry="14" fill="#f1f5f9" stroke="#94a3b8" strokeWidth="1.5" />
      <ellipse cx="80" cy="22" rx="32" ry="8" fill="none" stroke="#94a3b8" />
    </svg>
  );
}

function Database({ database, limit, colour }) {
  const share = database && limit ? (database.bytes / limit) * 100 : null;
  return (
    <div className="flex items-center gap-3">
      <DatabasePicture colour={colour} share={share} />
      <dl className="min-w-0 space-y-1">
        <dt className="text-[13px] font-semibold">Database</dt>
        {database ? (
          <>
            <dd className="text-[15px] font-semibold tabular-nums">{formatBytes(database.bytes)}{limit && <span className="text-[12px] font-normal text-muted"> of {formatBytes(limit)}</span>}</dd>
            {database.connections !== null && <dd className="text-[12px] text-muted">{database.connections} connections</dd>}
          </>
        ) : <dd className="text-[13px] text-muted">No reading</dd>}
      </dl>
    </div>
  );
}

const OWNERS = {
  ...Object.fromEntries(PRODUCTS.map((p) => [p.id, { name: p.name, colour: p.colour }])),
  other: { name: 'Other apps', colour: '#64748b' },
};
// Every bucket's name ends in the account number, which tells nothing apart.
const short = (name) => name.replace(/-\d{12}.*$/, '');

/** One bucket of the account: its own name, what it holds, and whose that is. */
function RealBucket({ bucket }) {
  const parts = Object.entries(bucket.parts).sort((a, b) => b[1] - a[1]);
  const main = OWNERS[parts[0]?.[0] || 'other'];
  return (
    <li className={`${card} flex flex-col items-center p-3 text-center`} title={bucket.name}>
      <BucketPicture colour={main.colour} />
      <p className="mt-1 break-all text-[13px] font-semibold leading-tight">{short(bucket.name)}</p>
      {bucket.bytes === null ? <p className="mt-1 text-[12px] text-muted">Not allowed to read</p> : (
        <>
          <p className="font-display text-xl font-extrabold tabular-nums">{formatBytes(bucket.bytes)}</p>
          <p className="text-[12px] text-muted">{bucket.files} files</p>
          <span aria-hidden="true" className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-line">
            {parts.map(([id, size]) => <span key={id} style={{ width: `${(size / (bucket.bytes || 1)) * 100}%`, backgroundColor: OWNERS[id].colour }} />)}
          </span>
          <p className="mt-1 text-[11.5px] text-muted">{parts.map(([id, size]) => (parts.length > 1 ? `${OWNERS[id].name} ${formatBytes(size)}` : OWNERS[id].name)).join(' · ')}</p>
        </>
      )}
    </li>
  );
}

/** Everything kept in S3, added up, with a strip for whose it is. */
function Total({ s3 }) {
  const sum = (list) => list.reduce((n, v) => n + v, 0);
  const total = sum(s3.buckets.map((b) => b.bytes || 0));
  const parts = Object.entries(OWNERS)
    .map(([id, o]) => ({ ...o, size: sum(s3.buckets.map((b) => b.parts[id] || 0)) }))
    .filter((o) => o.size > 0);
  return (
    <div className={`${card} p-4`}>
      <p className="text-[13px] text-muted">{s3.all ? 'Total in S3' : 'Total in the two buckets the portal can see'}</p>
      <p className="flex flex-wrap items-baseline gap-x-3">
        <span className="font-display text-4xl font-extrabold tabular-nums">{formatBytes(total)}</span>
        <span className="text-sm text-muted">{sum(s3.buckets.map((b) => b.files))} files in {s3.buckets.length} buckets</span>
      </p>
      <span aria-hidden="true" className="mt-3 flex h-3 overflow-hidden rounded-full bg-line">
        {parts.map((o) => <span key={o.name} style={{ width: `${(o.size / total) * 100}%`, backgroundColor: o.colour }} />)}
      </span>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[12.5px] text-muted">
        {parts.map((o) => (
          <li key={o.name} className="flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: o.colour }} />{o.name} {formatBytes(o.size)}</li>
        ))}
      </ul>
      {!s3.all && <p className="mt-2 text-[12.5px] text-amber-600">The account has more buckets, which the portal is not yet allowed to see.</p>}
    </div>
  );
}

function Buckets({ s3 }) {
  if (!s3) return <p className="rounded-xl border border-dashed border-line p-4 text-sm text-muted">S3 can be read only on the live server, not on this computer.</p>;
  return (
    <div className="space-y-3">
      <Total s3={s3} />
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {s3.buckets.map((b) => <RealBucket key={b.name} bucket={b} />)}
      </ul>
    </div>
  );
}

const Metals = () => (
  <svg aria-hidden="true" className="absolute h-0 w-0">
    <defs>
      <linearGradient id="steel" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset=".5" stopColor="#eef2f7" />
        <stop offset="1" stopColor="#dbe2ec" />
      </linearGradient>
      <linearGradient id="chrome" x1="0" x2="1">
        <stop offset="0" stopColor="#64748b" />
        <stop offset=".45" stopColor="#f1f5f9" />
        <stop offset="1" stopColor="#64748b" />
      </linearGradient>
    </defs>
  </svg>
);

const Fact = ({ term, value, note }) => (
  <div>
    <dt className="text-[12px] text-muted">{term}</dt>
    <dd className="text-[15px] font-semibold tabular-nums">{value}</dd>
    {note}
  </div>
);

function Backup({ last }) {
  if (!last) return <Fact term="Last backup" value="None found" />;
  const late = Date.now() - Date.parse(last.at) > BACKUP_LATE_MS;
  return <Fact term="Last backup" value={fmtDateTime(last.at)}
    note={<dd className={`text-[12px] font-semibold ${late ? 'text-red-600' : 'text-emerald-600'}`}>{late ? 'Late' : 'On time'}, {formatBytes(last.bytes)}</dd>} />;
}

export default function ServerUsage({ live, report, restart, s3, databases, uptime }) {
  const stale = report ? Date.now() - Date.parse(report.at) > STALE_MS : false;
  const { cpu, memory, disk } = live;
  const groups = PRODUCTS.map((product) => ({ ...product, containers: [], pages: report?.folders?.[product.folder] || 0 }));
  for (const c of report?.containers || []) groups.find((g) => g.owns.test(c.name)).containers.push(c);
  const order = Object.keys(NAMES);
  groups.forEach((g) => g.containers.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name)));

  // Each resource: what every product takes of it, then whatever else is in use (the operating system and the like).
  const split = (used, all, take, write) => {
    const parts = groups.map((g) => ({ name: g.name, colour: g.colour, share: (take(g) / all) * 100, text: write?.(take(g)) }));
    const rest = Math.max(0, (used / all) * 100 - parts.reduce((sum, p) => sum + p.share, 0));
    return [...parts, { name: 'System and other', colour: '#94a3b8', share: rest }];
  };
  const sum = (list, key) => list.reduce((n, c) => n + c[key], 0);
  const share = (part) => Math.round((part.used / part.total) * 100);
  const readings = [
    { label: 'CPU', share: cpu.percent, detail: `${cpu.cores} cores, load ${cpu.load.toFixed(2)}`, parts: split(cpu.percent, 100, (g) => sum(g.containers, 'cpu') / cpu.cores) },
    { label: 'Memory', share: share(memory), detail: `${formatBytes(memory.used)} of ${formatBytes(memory.total)}`, parts: split(memory.used, memory.total, (g) => sum(g.containers, 'memory'), formatBytes) },
    { label: 'Disk', share: share(disk), detail: `${formatBytes(disk.used)} of ${formatBytes(disk.total)}`, parts: split(disk.used, disk.total, (g) => sum(g.containers, 'disk') + g.pages, formatBytes) },
  ];

  return (
    <div className="space-y-4">
      <Metals />
      <Rack groups={groups} uptime={uptime} reporting={!!report} readings={readings} restart={restart} onServer={s3 !== null} cores={cpu.cores} memory={memory.total} stale={stale} />
      <h3 className="pt-2 text-base">Databases</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        {PRODUCTS.filter((p) => p.id !== 'shared').map((p) => (
          <section key={p.id} className={`${card} flex flex-wrap items-center justify-between gap-3 p-4`}>
            <div className="space-y-2">
              <h4 className="flex items-center gap-2 text-base"><span aria-hidden="true" className="h-3 w-3 rounded-full" style={{ backgroundColor: p.colour }} />{p.name}</h4>
              <Database colour={p.colour} database={databases?.[p.id]} limit={databases?.limit} />
            </div>
            {s3 && <dl><Backup last={s3.backups[p.id]} /></dl>}
          </section>
        ))}
      </div>
      <h3 className="pt-2 text-base">S3 buckets</h3>
      <Buckets s3={s3} />
      <p className="text-[12.5px] text-muted">In the strips on the server, purple is the portal, teal NandiRank, pink the website and shared parts, and grey the system and everything else. In each module the CPU bar is a share of the whole server; the memory bar is filled against the container's own limit, or against the server's memory where it has none. A light turns amber when a container takes a quarter of the server or three quarters of its limit, and red at 60% of the server or 90% of its limit. The databases are on Supabase, not AWS.</p>
    </div>
  );
}
