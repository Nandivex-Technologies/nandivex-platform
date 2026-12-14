import { ListBucketsCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import { config } from './config';

/* The S3 buckets as they are in the account: how much each holds and whose it is. The portal's bucket also holds
   NandiRank's database backups, and NandiRank's bucket holds the bundles used for deploying. */

type Owner = 'portal' | 'nandirank' | 'shared' | 'other';
export type Stored = { key: string; size: number; at: Date };
export type Bucket = { name: string; files: number; bytes: number | null; parts: Partial<Record<Owner, number>> };
type Backup = { at: string; bytes: number } | null;

const DEPLOYING = ['deploy/', 'web-deploy/', 'migrate/'];

/** Whose a file is, from the bucket it is in and its name. */
export function ownerOf(bucket: string, key: string, portal: string, nandirank: string): Owner {
  if (bucket === portal) return key.startsWith('db-backups/nandirank/') ? 'nandirank' : 'portal';
  if (bucket === nandirank) return DEPLOYING.some((prefix) => key.startsWith(prefix)) ? 'shared' : 'nandirank';
  // NandiRank's other buckets still carry its old name.
  return bucket.startsWith('parakh-') ? 'nandirank' : 'other';
}

export function summarise(name: string, objects: Stored[], portal: string, nandirank: string): Bucket {
  const bucket: Bucket = { name, files: objects.length, bytes: 0, parts: {} };
  for (const object of objects) {
    const owner = ownerOf(name, object.key, portal, nandirank);
    bucket.bytes! += object.size;
    bucket.parts[owner] = (bucket.parts[owner] ?? 0) + object.size;
  }
  return bucket;
}

/** The newest database backup of one app, from the portal bucket's files. */
export function lastBackup(objects: Stored[], app: 'portal' | 'nandirank'): Backup {
  let newest: Stored | null = null;
  for (const object of objects) if (object.key.startsWith(`db-backups/${app}/`) && (!newest || object.at > newest.at)) newest = object;
  return newest && { at: newest.at.toISOString(), bytes: newest.size };
}

async function read() {
  const portal = config.S3_BUCKET!;
  const nandirank = config.NANDIRANK_FILES_BUCKET;
  const s3 = new S3Client({ region: config.AWS_REGION, followRegionRedirects: true });
  // Listing every bucket needs its own permission. Without it, only the two the apps use are shown.
  const names = await s3.send(new ListBucketsCommand({})).then((r) => (r.Buckets ?? []).map((b) => b.Name!)).catch(() => null);
  let portalFiles: Stored[] = [];
  const buckets = await Promise.all((names ?? [portal, nandirank]).map(async (name): Promise<Bucket> => {
    const objects: Stored[] = [];
    try {
      let next: string | undefined;
      do {
        const page = await s3.send(new ListObjectsV2Command({ Bucket: name, ContinuationToken: next }));
        for (const file of page.Contents ?? []) objects.push({ key: file.Key ?? '', size: file.Size ?? 0, at: file.LastModified ?? new Date(0) });
        next = page.NextContinuationToken;
      } while (next);
    } catch (err) {
      console.error(`control center: could not list ${name}`, err);
      return { name, files: 0, bytes: null, parts: {} };
    }
    if (name === portal) portalFiles = objects;
    return summarise(name, objects, portal, nandirank);
  }));
  return {
    all: names !== null,
    buckets: buckets.sort((a, b) => (b.bytes ?? -1) - (a.bytes ?? -1)),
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
