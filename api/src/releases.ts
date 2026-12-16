import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { config } from './config';

/* The releases of an app on its update server. CI puts a new build there as staging.json, which no phone reads. A
   manager tests it and releases it from the portal, which copies it over latest.json, the file the apps do read. */

export type Release = { version: string; date: string; notes: string[]; apkUrl: string };
export type Board = { releases: Release[]; testing: Release | null };

type Manifest = { version?: unknown; date?: unknown; notes?: unknown; apkUrl?: unknown; history?: unknown };

const VERSION = /^\d+\.\d+\.\d+$/;
/** True when [a] is the higher version, by number, so that 1.10.0 is above 1.9.0. */
const above = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true }) > 0;
// One line of the notes is one change; the dash in front of it is only how the notes are written.
const lines = (notes: unknown) => String(notes ?? '').split('\n').map((line) => line.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean);

/** A manifest of the update server, or null when the server has no such file. */
async function manifest(base: string, file: string, get: typeof fetch): Promise<{ text: string; data: Manifest } | null> {
  const res = await get(`${base}/${file}`, { signal: AbortSignal.timeout(10_000), cache: 'no-store' });
  // S3 behind CloudFront answers 403, not 404, for a file that is not there.
  if (res.status === 403 || res.status === 404) return null;
  if (!res.ok) throw new Error(`${file} answered ${res.status}`);
  const text = await res.text();
  return { text, data: JSON.parse(text) as Manifest };
}

/** The APK of a manifest, only when it is on the app's own update server. */
function apkOf(data: Manifest, base: string): string | null {
  return typeof data.apkUrl === 'string' && data.apkUrl.startsWith(`${base}/apk/`) ? data.apkUrl : null;
}

/** The released versions, newest first, and the build waiting to be tested if there is a newer one. */
export async function releaseBoard(updatesUrl: string, get: typeof fetch = fetch, count = 3): Promise<Board> {
  const base = updatesUrl.replace(/\/$/, '');
  const [live, staged] = await Promise.all([manifest(base, 'latest.json', get), manifest(base, 'staging.json', get)]);
  const liveVersion = String(live?.data.version ?? '');
  const liveApk = live && apkOf(live.data, base);
  if (!live || !liveApk) throw new Error('latest.json has no usable release');
  const history = Array.isArray(live.data.history) && live.data.history.length ? live.data.history : [live.data];
  const releases = (history as Manifest[]).slice(0, count).flatMap((r) => (typeof r?.version !== 'string' || !VERSION.test(r.version) ? [] : [{
    version: r.version,
    date: typeof r.date === 'string' ? r.date : '',
    notes: lines(r.notes),
    // Every version's APK is named like the newest one.
    apkUrl: liveApk.replace(liveVersion, r.version),
  }]));
  const next = staged && String(staged.data.version ?? '');
  const nextApk = staged && apkOf(staged.data, base);
  const testing = staged && next && VERSION.test(next) && nextApk && above(next, liveVersion)
    ? { version: next, date: '', notes: lines(staged.data.notes), apkUrl: nextApk }
    : null;
  return { releases, testing };
}

export class NotWaiting extends Error {}

type Put = (bucket: string, body: string) => Promise<void>;
type Remove = (bucket: string, key: string) => Promise<void>;

const client = () => new S3Client({ region: config.AWS_REGION, followRegionRedirects: true });

const deleteObject: Remove = async (bucket, key) => {
  await client().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
};

const putLatest: Put = async (bucket, body) => {
  await client().send(new PutObjectCommand({ Bucket: bucket, Key: 'latest.json', Body: body, ContentType: 'application/json', CacheControl: 'no-cache' }));
};

/** Gives the tested build to everyone. [version] is the one the manager saw, so a newer build is not released unseen. */
export async function publishRelease(updatesUrl: string, bucket: string, version: string, get: typeof fetch = fetch, put: Put = putLatest) {
  const base = updatesUrl.replace(/\/$/, '');
  const { testing } = await releaseBoard(base, get);
  const staged = testing?.version === version ? await manifest(base, 'staging.json', get) : null;
  if (!testing || !staged || staged.data.version !== version) throw new NotWaiting(`Version ${version} is not waiting to be released. Reload the page.`);
  const apk = await get(testing.apkUrl, { method: 'HEAD', signal: AbortSignal.timeout(10_000) });
  if (!apk.ok) throw new Error(`the APK answered ${apk.status}`);
  await put(bucket, staged.text);
}

/** Deletes the build waiting to be tested, for good. A released version can never be removed this way. */
export async function discardBuild(updatesUrl: string, bucket: string, version: string, get: typeof fetch = fetch, remove: Remove = deleteObject) {
  const base = updatesUrl.replace(/\/$/, '');
  const { testing } = await releaseBoard(base, get);
  if (!testing || testing.version !== version) throw new NotWaiting(`Version ${version} is not waiting for a test. Reload the page.`);
  // The pointer goes first, so it never names a file that is already gone.
  await remove(bucket, 'staging.json');
  await remove(bucket, testing.apkUrl.slice(base.length + 1));
}
