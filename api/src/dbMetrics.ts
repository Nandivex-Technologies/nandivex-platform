import { config } from './config';
import { cpuBetween, readMetrics, type Reading } from './dbMetricsRules';

/* CPU, memory and disk of each Supabase project. SQL cannot see the machine, so they come from the project's Metrics
   API, which needs that project's own secret key. */

export type DatabaseLoad =
  | { state: 'off' | 'failed' }
  | { state: 'ok'; cpu: number | null; ram: number | null; disk: number | null; connections: number | null };

const last = new Map<string, { at: number; reading: Reading }>();

async function fetchReading(ref: string, key: string): Promise<Reading> {
  const res = await fetch(`https://${ref}.supabase.co/customer/v1/privileged/metrics`, {
    headers: { authorization: `Basic ${Buffer.from(`service_role:${key}`).toString('base64')}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Supabase metrics answered ${res.status}`);
  return readMetrics(await res.text());
}

/** `setting` is "projectref:sb_secret_...", or nothing where it is not set up. */
async function load(setting: string | undefined): Promise<DatabaseLoad> {
  if (!setting) return { state: 'off' };
  const [ref, key] = setting.split(':');
  try {
    let before = last.get(ref);
    // Supabase renews the figures once a minute; with no earlier reading (just restarted) the processor shows next time.
    if (before && Date.now() - before.at > 900_000) before = undefined;
    const reading = await fetchReading(ref, key);
    last.set(ref, { at: Date.now(), reading });
    const { ram, disk, connections } = reading;
    return { state: 'ok', cpu: before ? cpuBetween(before.reading, reading) : null, ram, disk, connections };
  } catch (err) {
    console.error('control center: database metrics', err);
    return { state: 'failed' };
  }
}

export async function databaseLoads() {
  const [portal, nandirank] = await Promise.all([load(config.SUPABASE_METRICS_PORTAL), load(config.SUPABASE_METRICS_NANDIRANK)]);
  return { portal, nandirank };
}
