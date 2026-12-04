/* Where the newest Nandi APK is. Every release publishes a new file and rewrites latest.json to point at it, so no
   fixed APK address exists: it has to be read at the moment of the download. */

const UPDATES_URL = 'https://updates.nandivex.com';

/** The APK address in latest.json. Throws if the update server cannot be read or names a file that is not its own. */
export async function latestApkUrl(get: typeof fetch = fetch): Promise<string> {
  const res = await get(`${UPDATES_URL}/latest.json`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`latest.json answered ${res.status}`);
  const { apkUrl } = (await res.json()) as { apkUrl?: unknown };
  if (typeof apkUrl !== 'string' || !apkUrl.startsWith(`${UPDATES_URL}/apk/`)) throw new Error('latest.json has no usable apkUrl');
  return apkUrl;
}
