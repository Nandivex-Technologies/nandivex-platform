import RestartServer from './RestartServer.jsx';
import { formatBytes } from '../lib/storageApi.js';
import { fmtDateTime } from '../lib/taskRules.js';

/* What actually uses the AWS account: the app server as one module, the two databases, and one bucket for everything
   kept in S3. */

const card = 'rounded-2xl border border-line bg-surface shadow-card';
const BACKUP_LATE_MS = 7 * 3_600_000; // one is due every 6 hours
const STALE_MS = 2 * 60_000;

// The two products with a database each.
const PRODUCTS = [
  { id: 'portal', name: 'Portal', colour: '#7c3aed' },
  { id: 'nandirank', name: 'NandiRank', colour: '#0891b2' },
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
const COLOURS = ['#059669', '#d97706', '#dc2626'];
const level = (share) => (share >= 90 ? 2 : share >= 75 ? 1 : 0);

/** The whole app server, drawn as one module: a light, a handle and a screen with its three readings. `wide` leaves
 *  room at its right end for the restart button. */
function Server({ name, readings, down, wide }) {
  const width = wide ? 300 : 260;
  const light = COLOURS[down ? 2 : Math.max(...readings.map((r) => level(r.share)))];
  return (
    <svg viewBox={`0 0 ${width} 132`} className="block w-full drop-shadow-lg" role="img"
      aria-label={`${name}: ${readings.map((r) => `${r.label} ${r.value}${r.of ? ` of ${r.of}` : ''}`).join(', ')}`}>
      <rect width={width} height="132" rx="6" fill="url(#steel)" />
      <rect x=".75" y=".75" width={width - 1.5} height="130.5" rx="5.5" fill="none" stroke="#94a3b8" strokeOpacity=".7" />
      {/* The handle it slides out by. */}
      <rect x="8" y="10" width="16" height="112" rx="4" fill="#94a3b8" />
      <rect x="12" y="16" width="8" height="100" rx="3" fill="url(#chrome)" />
      {/* Air holes. */}
      {Array.from({ length: 33 }, (_, i) => <circle key={i} cx={35 + (i % 3) * 7} cy={38 + Math.floor(i / 3) * 8} r="2.2" fill="#94a3b8" />)}
      <circle cx="42" cy="18" r="6" fill="#cbd5e1" />
      <circle cx="42" cy="18" r="3.8" fill={light} className="server-light" />
      <text x="62" y="22" fontSize="13" fontWeight="700" fill="#0f172a">{name}</text>
      <rect x="56" y="30" width="194" height="94" rx="5" fill="#fff" stroke="#cbd5e1" strokeWidth="2" />
      {readings.map((r, i) => {
        const y = 46 + i * 29;
        const colour = COLOURS[level(r.share)];
        return (
          <g key={r.label}>
            <text x="62" y={y} fontSize="10" fill="#64748b">{r.label.toUpperCase()}</text>
            <text x="244" y={y} fontSize="12" fontWeight="700" textAnchor="end" fill={colour} className="tabular-nums">
              {r.value}
              {r.of && <tspan fontSize="9" fontWeight="500" fill="#64748b"> of {r.of}</tspan>}
            </text>
            <rect x="62" y={y + 5} width="182" height="7" rx="3.5" fill="#e2e8f0" />
            <rect x="62" y={y + 5} width={Math.max(3, Math.min(100, r.share) * 1.82)} height="7" rx="3.5" fill={colour} className="transition-all duration-500" />
          </g>
        );
      })}
    </svg>
  );
}

/** A database as a stack of disks. Where its plan has a limit, the stack fills up to it. */
function DatabasePicture({ colour, share }) {
  const level = share === null ? null : Math.max(3, Math.min(100, share));
  const top = level === null ? 22 : 118 - level * 0.96;
  return (
    <svg aria-hidden="true" viewBox="0 0 160 140" className="h-20 w-24 shrink-0">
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
    <>
      <DatabasePicture colour={colour} share={share} />
      {database ? (
        <>
          <p className="text-[15px] font-semibold tabular-nums">{formatBytes(database.bytes)}{limit && <span className="text-[12px] font-normal text-muted"> of {formatBytes(limit)}</span>}</p>
          {database.connections !== null && <p className="text-[12px] text-muted">{database.connections} connections</p>}
        </>
      ) : <p className="text-[13px] text-muted">No reading</p>}
    </>
  );
}

// What each kind of file is called and its colour. The colour belongs to the kind, whatever its size.
const KINDS = {
  apps: ['App downloads', '#2a78d6'],
  portal: ['Portal files', '#4a3aa7'],
  backups: ['Database backups', '#1baf7a'],
  certificates: ['Certificates', '#eda100'],
  deploy: ['Website and deploy files', '#008300'],
  other: ['Other', '#64748b'],
};

/** One bucket for everything, filled in layers: each layer's height is that kind's share of the whole. */
function OneBucket({ categories, total }) {
  const top = 62;
  const height = 92;
  let y = top + height + 14;
  const layers = categories.map((c) => {
    // A very small kind still shows as a line.
    const h = Math.max(2, (c.bytes / (total || 1)) * height);
    y -= h;
    return { id: c.id, y, h };
  });
  return (
    <svg aria-hidden="true" viewBox="0 0 160 185" className="h-56 w-auto shrink-0">
      <defs>
        <linearGradient id="pail" x1="0" x2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".05" />
          <stop offset=".32" stopColor="#fff" stopOpacity=".45" />
          <stop offset="1" stopColor="#fff" stopOpacity=".05" />
        </linearGradient>
        <clipPath id="pail-shape"><path d="M14 62C14 71 44 79 80 79s66-8 66-17l-17 100c-2 8-24 13-49 13s-47-5-49-13z" /></clipPath>
      </defs>
      <ellipse cx="80" cy="172" rx="56" ry="9" fill="#000" opacity=".14" />
      <path d="M16 62C16 2 144 2 144 62" fill="none" stroke="#94a3b8" strokeWidth="5" strokeLinecap="round" />
      <ellipse cx="80" cy="62" rx="66" ry="17" fill="#e2e8f0" />
      <g clipPath="url(#pail-shape)">
        <rect x="0" y="40" width="160" height="145" fill="#e2e8f0" />
        {layers.map((l) => <rect key={l.id} x="0" y={l.y} width="160" height={l.h + 0.5} fill={KINDS[l.id][1]} />)}
        <rect x="0" y="40" width="160" height="145" fill="url(#pail)" />
      </g>
      <path d="M14 62C14 71 44 79 80 79s66-8 66-17" fill="none" stroke="#cbd5e1" strokeWidth="6" strokeLinecap="round" />
      {[16, 144].map((x) => <circle key={x} cx={x} cy="66" r="6" fill="#f1f5f9" stroke="#94a3b8" strokeWidth="2" />)}
    </svg>
  );
}

function Stored({ s3 }) {
  if (!s3) return <p className="rounded-xl border border-dashed border-line p-4 text-sm text-muted">S3 can be read only on the live server, not on this computer.</p>;
  const total = s3.categories.reduce((n, c) => n + c.bytes, 0);
  const files = s3.categories.reduce((n, c) => n + c.files, 0);
  return (
    <div className={`${card} flex flex-col items-center gap-5 p-4 sm:p-6 lg:flex-row lg:items-start lg:gap-8`}>
      <div className="flex shrink-0 flex-col items-center">
        <OneBucket categories={s3.categories} total={total} />
        <p className="font-display text-3xl font-extrabold tabular-nums">{formatBytes(total)}</p>
        <p className="text-[13px] text-muted">{files} files in S3</p>
      </div>
      <div className="w-full min-w-0 flex-1">
        <ul className="grid gap-3 md:grid-cols-2">
          {s3.categories.map((c) => (
            <li key={c.id} className="min-w-0 rounded-xl border border-line p-3" style={{ borderLeft: `5px solid ${KINDS[c.id][1]}` }}>
              <p className="flex items-baseline justify-between gap-2">
                <span className="text-[14px] font-bold">{KINDS[c.id][0]}</span>
                <span className="whitespace-nowrap text-[15px] font-bold tabular-nums">{formatBytes(c.bytes)}</span>
              </p>
              <p className="text-[12px] text-muted">{c.files} files, {percent((c.bytes / (total || 1)) * 100)} of the total</p>
              <dl className="mt-2 space-y-1 border-t border-line pt-2">
                {c.items.map((i) => (
                  <div key={i.name} className="flex items-baseline justify-between gap-2 text-[12.5px]">
                    <dt className="min-w-0 break-words text-muted">{i.name}</dt>
                    <dd className="whitespace-nowrap tabular-nums">{formatBytes(i.bytes)}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
        {!s3.all && <p className="mt-3 text-[12.5px] text-amber-600">The account has more buckets, which the portal is not yet allowed to see.</p>}
        {s3.unread > 0 && <p className="mt-3 text-[12.5px] text-amber-600">{s3.unread} could not be read, so the total is short.</p>}
      </div>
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
  const onServer = s3 !== null;
  const share = (part) => (part.used / part.total) * 100;
  const readings = [
    { label: 'CPU', share: cpu.percent, value: percent(cpu.percent) },
    { label: 'Memory', share: share(memory), value: formatBytes(memory.used), of: formatBytes(memory.total) },
    { label: 'Disk', share: share(disk), value: formatBytes(disk.used), of: formatBytes(disk.total) },
  ];
  // The services are not drawn one by one; one that has stopped is named.
  const services = stale ? [] : report?.containers || [];
  const down = services.filter((c) => !c.up).map((c) => NAMES[c.name] || c.name);

  return (
    <div className="space-y-4">
      <Metals />
      {/* Two columns, each under its own heading, so the two start on one line. */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="flex min-w-0 flex-col gap-3">
        <h2 className="text-lg">Server and storage</h2>
        <div className={`${card} flex flex-1 items-center justify-center p-3 sm:p-6`}>
          <div className="relative w-full max-w-2xl">
            <Server name={onServer ? 'App server · AWS Mumbai' : 'App server · Local'} readings={readings} down={down.length > 0} wide={!!restart} />
            {/* On the module's own front, to the right of its screen. */}
            {restart && (
              <div className="absolute inset-y-0 right-0 flex w-[16%] items-center justify-center">
                <RestartServer problem={restart.problem} />
              </div>
            )}
          </div>
        </div>
        </section>
        <section className="flex min-w-0 flex-col gap-3">
        <h2 className="text-lg">Databases</h2>
        <div className={`${card} flex-1 p-4 sm:p-5`}>
          <div className="grid grid-cols-2 gap-3">
            {PRODUCTS.map((p) => (
              <section key={p.id} className="flex min-w-0 flex-col items-center gap-0.5 rounded-xl border border-line p-3 text-center">
                <h4 className="flex items-center gap-2 text-[14px] font-bold"><span aria-hidden="true" className="h-3 w-3 rounded-full" style={{ backgroundColor: p.colour }} />{p.name}</h4>
                <Database colour={p.colour} database={databases?.[p.id]} limit={databases?.limit} />
                {databases?.location && <p className="text-[12px] font-semibold">{databases.location}</p>}
                {s3 && <dl className="mt-2"><Backup last={s3.backups[p.id]} /></dl>}
              </section>
            ))}
          </div>
          <dl className="mt-4 grid grid-cols-3 gap-x-4 gap-y-3 border-t border-line pt-3">
            <Fact term="Running for" value={uptime} />
            <Fact term="Processor" value={`${cpu.cores} cores`} />
            <Fact term="Services" value={
              down.length ? <span className="text-red-600">Stopped: {down.join(', ')}</span>
                : services.length ? <span className="text-emerald-600">All {services.length} running</span>
                  : onServer ? <span className="text-amber-600">Not reporting</span> : 'Live server only'} />
          </dl>
        </div>
        </section>
      </div>
      <h3 className="pt-2 text-base">S3 storage</h3>
      <Stored s3={s3} />
      <p className="text-[12.5px] text-muted">The server's bars turn amber at 75% and red at 90%.</p>
    </div>
  );
}
