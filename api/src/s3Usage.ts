import { ListBucketsCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import { config } from './config';

/* Everything in S3 as one store, sorted by what it is. A file's bucket and name say which kind it is, so the portal
   shows kinds and not a list of buckets. */

export type Stored = { key: string; size: number; at: Date };
type Backup = { at: string; bytes: number } | null;
export type Kind = 'apps' | 'portal' | 'backups' | 'certificates' | 'deploy' | 'other';
export type Version = { version: string; bytes: number; at: string };
export type Category = { id: Kind; files: number; bytes: number; items: { name: string; files: number; bytes: number; versions?: Version[] }[] };

const PORTAL_FOLDERS: Record<string, string> = { storage: 'Company storage', tasks: 'Task files', standup: 'Standup files', profile: 'Profile pictures and documents' };
// Nandi publishes to a bucket named "nira". Nira is a different app, told apart by the name of its APKs.
const APP_NAMES: Record<string, string> = { nira: 'Nandi' };
const RELEASE = /^apk\/[a-z]+-(\d+\.\d+\.\d+)\.apk$/;
const DEPLOYING = /^(deploy|web-deploy|migrate|cfn)\//;
// Every bucket's name ends in the account number, which tells nothing apart.
const short = (bucket: string) => bucket.replace(/-\d{12}.*$/, '');
const title = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

/** What a file is, and the line it is counted under inside that kind. */
export function kindOf(bucket: string, key: string, portal: string): [Kind, string] {
  const [first, second] = key.split('/');
  if (first === 'db-backups') return ['backups', second === 'nandirank' ? 'NandiRank' : 'Portal'];
  if (bucket === portal) {
    const folder = first === 'app-data' ? second : first;
    return ['portal', PORTAL_FOLDERS[folder] ?? title(folder)];
  }
  if (DEPLOYING.test(key) || /-web$|tfstate|-code\b/.test(short(bucket))) return ['deploy', short(bucket)];
  if (/-updates$/.test(short(bucket))) {
    const app = short(bucket).replace(/(-app)?-updates$/, '');
    return ['apps', key.startsWith('apk/nira-') ? 'Nira' : APP_NAMES[app] ?? title(app)];
  }
  if (first === 'certificates' || first === 'logos') return ['certificates', bucket.includes('staging') ? 'NandiRank testing' : 'NandiRank'];
  return ['other', short(bucket)];
}

/** Adds the files of every bucket up by kind, the biggest first. */
export function categorise(buckets: { name: string; objects: Stored[] }[], portal: string): Category[] {
  const found = new Map<Kind, Category>();
  for (const bucket of buckets) {
    for (const object of bucket.objects) {
      const [id, name] = kindOf(bucket.name, object.key, portal);
      const category = found.get(id) ?? { id, files: 0, bytes: 0, items: [] };
      let item = category.items.find((i) => i.name === name);
      if (!item) category.items.push(item = { name, files: 0, bytes: 0 });
      for (const sum of [category, item]) { sum.files += 1; sum.bytes += object.size; }
      const version = id === 'apps' ? RELEASE.exec(object.key)?.[1] : undefined;
      if (version) (item.versions ??= []).push({ version, bytes: object.size, at: object.at.toISOString() });
      found.set(id, category);
    }
  }
  const bySize = (a: { bytes: number }, b: { bytes: number }) => b.bytes - a.bytes;
  // By number, so that 1.10.0 is newer than 1.9.0.
  const newest = (a: Version, b: Version) => b.version.localeCompare(a.version, undefined, { numeric: true });
  for (const category of found.values()) {
    category.items.sort(bySize);
    for (const item of category.items) item.versions?.sort(newest);
  }
  return [...found.values()].sort(bySize);
}

/** The newest database backup of one app, from the portal bucket's files. */
export function lastBackup(objects: Stored[], app: 'portal' | 'nandirank'): Backup {
  let newest: Stored | null = null;
  for (const object of objects) if (object.key.startsWith(`db-backups/${app}/`) && (!newest || object.at > newest.at)) newest = object;
  return newest && { at: newest.at.toISOString(), bytes: newest.size };
}

async function read() {
  const portal = config.S3_BUCKET!;
  const s3 = new S3Client({ region: config.AWS_REGION, followRegionRedirects: true });
  // Listing every bucket needs its own permission. Without it, only the two the apps use are counted.
  const names = await s3.send(new ListBucketsCommand({})).then((r) => (r.Buckets ?? []).map((b) => b.Name!)).catch(() => null);
  let unread = 0;
  const buckets = await Promise.all((names ?? [portal, config.NANDIRANK_FILES_BUCKET]).map(async (name) => {
    const objects: Stored[] = [];
    try {
      let next: string | undefined;
      do {
        const page = await s3.send(new ListObjectsV2Command({ Bucket: name, ContinuationToken: next }));
        for (const file of page.Contents ?? []) objects.push({ key: file.Key ?? '', size: file.Size ?? 0, at: file.LastModified ?? new Date(0) });
        next = page.NextContinuationToken;
      } while (next);
    } catch (err) {
      // The bucket name comes from the environment, so it stays out of the log line.
      console.error('control center: could not list a bucket:', err instanceof Error ? err.message : 'unknown error');
      unread += 1;
    }
    return { name, objects };
  }));
  const portalFiles = buckets.find((b) => b.name === portal)?.objects ?? [];
  return {
    all: names !== null,
    unread,
    categories: categorise(buckets, portal),
    backups: { portal: lastBackup(portalFiles, 'portal'), nandirank: lastBackup(portalFiles, 'nandirank') },
  };
}

// Listing is paid for by the request and storage changes slowly, so one reading serves ten minutes.
let last: { at: number; value: ReturnType<typeof read> } | null = null;

/** Null where there is no bucket (a laptop). */
export async function s3Usage() {
  if (!config.S3_BUCKET) return null;
  if (!last || Date.now() - last.at > 600_000) last = { at: Date.now(), value: read() };
  return last.value;
}
