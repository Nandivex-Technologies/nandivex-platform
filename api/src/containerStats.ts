import { readFile, stat } from 'node:fs/promises';

/* Each container and web folder on the app server, as the host last reported it (deploy/container-stats.sh). */

const FILE = '/tmp/containers.jsonl';
/** The host reads this and restarts the server (deploy/container-stats.sh). It holds the time it was asked, in seconds. */
export const RESTART_FILE = '/tmp/restart-request';
const UNITS: Record<string, number> = { B: 1, kB: 1e3, KB: 1e3, KiB: 1024, MB: 1e6, MiB: 1024 ** 2, GB: 1e9, GiB: 1024 ** 3 };

const bytes = (text: string) => {
  const found = /^([\d.]+)\s*([A-Za-z]+)/.exec(text.trim());
  return found ? Math.round(Number(found[1]) * (UNITS[found[2]] ?? 1)) : 0;
};

export type Container = { name: string; up: boolean; status: string; cpu: number; memory: number; disk: number; limit: number; restart: string };
type Row = { name?: string; state?: string; status?: string; size?: string; cpu?: string; memory?: string; folder?: string; bytes?: number; limit?: number; restart?: string };

/** One JSON object a line: what exists, what each running one is using, and the size of each web folder. */
export function parseContainers(text: string) {
  const found = new Map<string, Container>();
  const folders: Record<string, number> = {};
  for (const line of text.split('\n')) {
    let row: Row;
    try { row = JSON.parse(line); } catch { continue; }
    if (row.folder) { folders[row.folder] = row.bytes ?? 0; continue; }
    if (!row.name) continue;
    // `docker inspect` writes the name with a slash in front.
    const name = row.name.replace(/^\//, '');
    const container = found.get(name) ?? { name, up: false, status: '', cpu: 0, memory: 0, disk: 0, limit: 0, restart: '' };
    if (row.limit) container.limit = row.limit;
    if (row.restart) container.restart = row.restart;
    if (row.state) { container.up = row.state === 'running'; container.status = row.status ?? ''; }
    // Docker writes "12kB (virtual 450MB)": the second figure is the image with what the container has added.
    if (row.size) container.disk = bytes(/virtual\s+([^)]+)/.exec(row.size)?.[1] ?? row.size);
    // CPU is given as a share of one core, so two busy cores read 200%.
    if (row.cpu) container.cpu = parseFloat(row.cpu) || 0;
    if (row.memory) container.memory = bytes(row.memory);
    found.set(name, container);
  }
  return { containers: [...found.values()], folders };
}

/** Why the server must not be restarted from the portal now, or null when it may be. */
export function restartProblem(report: { at: string; containers: Container[] } | null, uptimeSeconds: number, now = Date.now()) {
  if (!report || now - Date.parse(report.at) > 60_000) return 'The server is not reporting, so it cannot be restarted from here.';
  // One that Docker does not bring back by itself would stay down until someone logged in to the server.
  const stays = report.containers.filter((c) => c.up && !['always', 'unless-stopped'].includes(c.restart)).map((c) => c.name);
  if (stays.length) return `These would not start again by themselves: ${stays.join(', ')}.`;
  if (uptimeSeconds < 600) return 'The server started less than 10 minutes ago.';
  return null;
}

/** Null when the host has never reported. */
export async function containerStats() {
  try {
    const [text, info] = await Promise.all([readFile(FILE, 'utf8'), stat(FILE)]);
    return { at: info.mtime.toISOString(), ...parseContainers(text) };
  } catch {
    return null;
  }
}
