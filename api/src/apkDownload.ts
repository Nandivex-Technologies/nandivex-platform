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

export type Release = { version: string; date: string; notes: string[] };

/** The newest releases and what changed in each, from latest.json. The first is the one people download. */
export async function latestReleases(updatesUrl: string, count = 3, get: typeof fetch = fetch): Promise<Release[]> {
  const res = await get(`${updatesUrl.replace(/\/$/, '')}/latest.json`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`latest.json answered ${res.status}`);
  const { history, version, notes } = (await res.json()) as { history?: unknown; version?: unknown; notes?: unknown };
  const list = Array.isArray(history) && history.length ? history : [{ version, notes }];
  return list.slice(0, count).flatMap((r: { version?: unknown; date?: unknown; notes?: unknown }) => (typeof r?.version !== 'string' ? [] : [{
    version: r.version,
    date: typeof r.date === 'string' ? r.date : '',
    // One line of the notes is one change; the dash in front of it is only how the notes are written.
    notes: String(r.notes ?? '').split('\n').map((line) => line.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean),
  }]));
}
