/* Where the newest APK of a product is. Every release publishes a new file and rewrites latest.json to point at it, so
   no fixed APK address exists: it has to be read at the moment of the download. */

const NANDI_UPDATES_URL = 'https://updates.nandivex.com';

/** The APK address in latest.json. Throws if the update server cannot be read or names a file that is not its own. */
export async function latestApkUrl(get: typeof fetch = fetch, updatesUrl: string = NANDI_UPDATES_URL): Promise<string> {
  const base = updatesUrl.replace(/\/$/, '');
  const res = await get(`${base}/latest.json`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`latest.json answered ${res.status}`);
  const { apkUrl } = (await res.json()) as { apkUrl?: unknown };
  if (typeof apkUrl !== 'string' || !apkUrl.startsWith(`${base}/apk/`)) throw new Error('latest.json has no usable apkUrl');
  return apkUrl;
}
