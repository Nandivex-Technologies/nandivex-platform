import { config } from './config';
import { databaseLoads } from './dbMetrics';
import { prisma } from './db';
import { s3Usage } from './s3Usage';

/* What the Control center shows besides the app server's own figures. Everything here only reads. */

const SITES = [
  { name: 'Company website', url: 'https://nandivex.com' },
  { name: 'Portal API', url: 'https://app.nandivex.com/api/health' },
  { name: 'NandiRank web app', url: 'https://rank.nandivex.com' },
  { name: 'NandiRank API', url: 'https://rank.nandivex.com/api/health' },
];

async function askOnce(site: { name: string; url: string }) {
  const started = Date.now();
  try {
    const res = await fetch(site.url, { signal: AbortSignal.timeout(8000) });
    await res.body?.cancel();
    return { ...site, up: res.ok, status: res.status, ms: Date.now() - started };
  } catch {
    return { ...site, up: false, status: null, ms: Date.now() - started };
  }
}

/** Whether an address answers, and how long it took: the middle one of three tries, so one slow moment does not mark a
 *  site as slow. A try that fails counts as worse than any that answered well. */
export async function checkSite(site: { name: string; url: string }) {
  const first = await askOnce(site);
  // A site that gives no answer at all is not asked again: each try can wait 8 seconds.
  if (first.status === null) return first;
  const tries = [first, await askOnce(site), await askOnce(site)];
  return tries.sort((a, b) => Number(b.up) - Number(a.up) || a.ms - b.ms)[1];
}

async function portalDatabase() {
  const [row] = await prisma.$queryRaw<{ bytes: bigint; connections: bigint; allowed: number }[]>`
    SELECT pg_database_size(current_database()) AS bytes,
           (SELECT count(*) FROM pg_stat_activity WHERE backend_type = 'client backend') AS connections,
           current_setting('max_connections')::int AS allowed`;
  return { bytes: Number(row.bytes), connections: Number(row.connections), maxConnections: row.allowed };
}

/** NandiRank's database is out of the portal's reach, so NandiRank is asked how big it is. */
async function nandirankDatabase() {
  if (!config.NANDIRANK_SUMMARY_KEY) return null;
  const res = await fetch(config.NANDIRANK_SUMMARY_URL, { headers: { 'x-portal-key': config.NANDIRANK_SUMMARY_KEY }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`NandiRank answered ${res.status}`);
  const { databaseBytes } = (await res.json()) as { databaseBytes: number };
  return { bytes: databaseBytes, connections: null, maxConnections: null };
}

/** Both databases are on Supabase, whose free plan stops taking writes past 500 MB. */
const databaseLimit = () => (new URL(config.DATABASE_URL).hostname.includes('supabase') ? 500 * 1024 * 1024 : null);

/** Where the databases are, read from the portal's own address for its database. NandiRank does not say where its is;
 *  both are projects of one Supabase account, in Mumbai. */
function databaseLocation() {
  const host = new URL(config.DATABASE_URL).hostname;
  if (host.includes('supabase')) return 'Supabase, Mumbai';
  return host.endsWith('.rds.amazonaws.com') ? 'AWS RDS' : 'This computer';
}

/** A part that cannot be read is null; the others still show. */
const or = <T>(part: Promise<T>) => part.catch((err) => { console.error('control center', err); return null; });

async function read() {
  const [sites, s3, portal, nandirank, load] = await Promise.all([
    Promise.all(SITES.map(checkSite)), or(s3Usage()), or(portalDatabase()), or(nandirankDatabase()), databaseLoads(),
  ]);
  return {
    checkedAt: new Date().toISOString(),
    sites,
    s3,
    databases: { portal, nandirank, load, limit: databaseLimit(), location: databaseLocation() },
  };
}

// One reading is shared by everyone looking, for a minute.
let last: { at: number; value: ReturnType<typeof read> } | null = null;

export function overview() {
  if (!last || Date.now() - last.at > 60_000) last = { at: Date.now(), value: read() };
  return last.value;
}
