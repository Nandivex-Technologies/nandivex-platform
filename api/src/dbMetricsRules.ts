/* Turns the text of Supabase's Metrics API (Prometheus format) into the few figures the Control center shows. */

export type Reading = { idle: number; total: number; ram: number | null; disk: number | null; connections: number | null };

type Sample = { name: string; labels: string; value: number };

function samples(text: string): Sample[] {
  const found: Sample[] = [];
  for (const line of text.split('\n')) {
    const match = /^([a-zA-Z_:][\w:]*)(?:\{(.*)\})?\s+(\S+)/.exec(line);
    if (match) found.push({ name: match[1], labels: match[2] ?? '', value: Number(match[3]) });
  }
  return found;
}

export function readMetrics(text: string): Reading {
  const all = samples(text);
  const named = (name: string) => all.filter((s) => s.name === name && Number.isFinite(s.value));
  const sum = (list: Sample[]) => list.reduce((n, s) => n + s.value, 0);
  const usedShare = (size: number | undefined, free: number | undefined) =>
    size && free !== undefined ? Math.min(100, Math.max(0, (1 - free / size) * 100)) : null;

  const cpu = named('node_cpu_seconds_total');
  // The database's own disk is mounted at /data; the other mounts belong to the machine.
  const mount = ['/data', '/'].find((m) => named('node_filesystem_size_bytes').some((s) => s.labels.includes(`mountpoint="${m}"`)));
  const disk = (name: string) => named(name).find((s) => s.labels.includes(`mountpoint="${mount}"`))?.value;
  const backends = named('pg_stat_database_num_backends');
  return {
    idle: sum(cpu.filter((s) => /mode="(idle|iowait)"/.test(s.labels))),
    total: sum(cpu),
    ram: usedShare(named('node_memory_MemTotal_bytes')[0]?.value, named('node_memory_MemAvailable_bytes')[0]?.value),
    disk: usedShare(disk('node_filesystem_size_bytes'), disk('node_filesystem_avail_bytes')),
    connections: backends.length ? sum(backends) : null,
  };
}

/** The processor's counters only ever grow, so how busy it was is read from the difference of two readings. */
export function cpuBetween(before: Reading, now: Reading): number | null {
  const total = now.total - before.total;
  if (total <= 0) return null;
  return Math.min(100, Math.max(0, (1 - (now.idle - before.idle) / total) * 100));
}
