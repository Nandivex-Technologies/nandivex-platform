import RestartServer from './RestartServer.jsx';
import { DatabaseCard, ServerCard, Stored } from './StorageVisuals.jsx';
import { formatBytes } from '../lib/storageApi.js';

/* What actually uses the AWS account: the app server, the two databases, and one bucket for everything
   kept in S3. */

const card = 'rounded-2xl border border-line bg-surface shadow-card';
const STALE_MS = 2 * 60_000;

// The two products with a database each.
const PRODUCTS = [
  { id: 'portal', name: 'Portal', colour: '#7c3aed', logo: 'portal.png' },
  { id: 'nandirank', name: 'NandiRank', colour: '#2f5fe0', logo: 'nandirank.png' },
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
      {/* Two columns, each under its own heading, so the two start on one line. */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="flex min-w-0 flex-col gap-3">
          <h2 className="text-lg">Server</h2>
          <div className={`${card} flex-1 p-4 sm:p-5`}>
            <ServerCard name={onServer ? 'App server · AWS Mumbai' : 'App server · Local'} readings={readings} down={down.length > 0}
              action={restart && <RestartServer problem={restart.problem} />}
              facts={[
                { term: 'Running for', value: uptime },
                { term: 'Processor', value: `${cpu.cores} cores` },
                { term: 'Services', value:
                  down.length ? <span className="text-red-600">Stopped: {down.join(', ')}</span>
                    : services.length ? <span className="text-emerald-600">All {services.length} running</span>
                      : onServer ? <span className="text-amber-600">Not reporting</span> : 'Live server only' },
              ]} />
          </div>
        </section>
        <section className="flex min-w-0 flex-col gap-3">
          <h2 className="text-lg">Databases</h2>
          <div className={`${card} flex-1 p-4 sm:p-5`}>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(10.5rem,1fr))] gap-3">
              {PRODUCTS.map((p) => (
                <DatabaseCard key={p.id} product={p} database={databases?.[p.id]} load={databases?.load?.[p.id]} limit={databases?.limit} location={databases?.location}
                  backup={s3 ? s3.backups[p.id] : undefined} />
              ))}
            </div>
            {databases?.limit && <p className="mt-3 text-center text-[12px] text-muted">Each database has its own {formatBytes(databases.limit)} (Supabase free plan, per project). The two are not added together.</p>}
          </div>
        </section>
      </div>
      <h2 className="pt-2 text-lg">S3 storage</h2>
      <Stored s3={s3} card={card} />
      <p className="text-[12.5px] text-muted">The server's bars turn amber at 75% and red at 90%.</p>
    </div>
  );
}
