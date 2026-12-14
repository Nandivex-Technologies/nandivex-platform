import { ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import { COMPANY_QUOTA_BYTES, companyBytes } from './companyQuota';
import { config } from './config';
import { prisma } from './db';

/* What the Control center shows besides the app server's own figures. Everything here only reads. */

const SITES = [
  { name: 'Company website', url: 'https://nandivex.com' },
  { name: 'Portal API', url: 'https://app.nandivex.com/api/health' },
  { name: 'NandiRank web app', url: 'https://rank.nandivex.com' },
  { name: 'NandiRank API', url: 'https://rank.nandivex.com/api/health' },
];

/** Whether an address answers, and how long it took. */
export async function checkSite(site: { name: string; url: string }) {
  const started = Date.now();
  try {
    const res = await fetch(site.url, { signal: AbortSignal.timeout(8000) });
    await res.body?.cancel();
    return { ...site, up: res.ok, status: res.status, ms: Date.now() - started };
  } catch {
    return { ...site, up: false, status: null, ms: Date.now() - started };
  }
}

/** The newest database backup of each app in the files bucket. Null where there is no bucket (a laptop). */
async function backups() {
  if (!config.S3_BUCKET) return null;
  const s3 = new S3Client({ region: config.AWS_REGION });
  return Promise.all([['Portal', 'portal'], ['NandiRank', 'nandirank']].map(async ([name, folder]) => {
    let newest: { at: Date; size: number } | null = null;
    let next: string | undefined;
    do {
      const page = await s3.send(new ListObjectsV2Command({ Bucket: config.S3_BUCKET, Prefix: `db-backups/${folder}/`, ContinuationToken: next }));
      for (const file of page.Contents ?? []) {
        if (file.LastModified && (!newest || file.LastModified > newest.at)) newest = { at: file.LastModified, size: file.Size ?? 0 };
      }
      next = page.NextContinuationToken;
    } while (next);
    return { name, at: newest?.at.toISOString() ?? null, bytes: newest?.size ?? null };
  }));
}

async function database() {
  const [row] = await prisma.$queryRaw<{ bytes: bigint; connections: bigint }[]>`
    SELECT pg_database_size(current_database()) AS bytes,
           (SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()) AS connections`;
  const supabase = new URL(config.DATABASE_URL).hostname.includes('supabase');
  // The free plan stops taking writes past 500 MB.
  return { bytes: Number(row.bytes), connections: Number(row.connections), limit: supabase ? 500 * 1024 * 1024 : null };
}

/** NandiRank's totals, asked from NandiRank itself: the portal has no way into its database. */
async function nandirank() {
  if (!config.NANDIRANK_SUMMARY_KEY) return { state: 'not-set-up' as const };
  try {
    const res = await fetch(config.NANDIRANK_SUMMARY_URL, { headers: { 'x-portal-key': config.NANDIRANK_SUMMARY_KEY }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`answered ${res.status}`);
    return { state: 'ok' as const, summary: await res.json() };
  } catch (err) {
    console.error('could not read the NandiRank totals', err);
    return { state: 'unreachable' as const };
  }
}

/** A part that cannot be read is null; the others still show. */
const or = <T>(part: Promise<T>) => part.catch((err) => { console.error('control center', err); return null; });

async function read() {
  const [sites, saved, db, companyUsed, rank] = await Promise.all([
    Promise.all(SITES.map(checkSite)), or(backups()), or(database()), or(companyBytes()), nandirank(),
  ]);
  return {
    checkedAt: new Date().toISOString(),
    sites,
    backups: saved,
    database: db,
    companyFiles: companyUsed === null ? null : { bytes: companyUsed, quota: COMPANY_QUOTA_BYTES },
    nandirank: rank,
  };
}

// One reading is shared by everyone looking, for a minute.
let last: { at: number; value: ReturnType<typeof read> } | null = null;

export function overview() {
  if (!last || Date.now() - last.at > 60_000) last = { at: Date.now(), value: read() };
  return last.value;
}
