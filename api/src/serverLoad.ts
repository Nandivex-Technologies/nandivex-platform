import os from 'node:os';
import { prisma } from './db';

/* How busy the app server is, and a record of it. The figures come from its operating system, which shows a container
   the whole machine. */

const SAMPLE_MS = 60_000;
const KEEP_DAYS = 30;

export const cpuTimes = () => os.cpus().reduce((sum, { times }) => {
  const total = times.user + times.nice + times.sys + times.idle + times.irq;
  return { idle: sum.idle + times.idle, total: sum.total + total };
}, { idle: 0, total: 0 });

/** Share of processor time in use between two readings, 0 to 100. */
export function cpuBetween(before: ReturnType<typeof cpuTimes>, after: ReturnType<typeof cpuTimes>) {
  const total = after.total - before.total;
  return total > 0 ? Math.round((1 - (after.idle - before.idle) / total) * 100) : 0;
}

/** Writes one reading a minute and drops those older than 30 days. */
export function startLoadRecorder() {
  let before = cpuTimes();
  let count = 0;
  const timer = setInterval(async () => {
    const after = cpuTimes();
    const cpu = cpuBetween(before, after);
    before = after;
    try {
      await prisma.serverSample.create({ data: { cpu, memory: Math.round((1 - os.freemem() / os.totalmem()) * 100) } });
      if (count++ % 60 === 0) await prisma.serverSample.deleteMany({ where: { at: { lt: new Date(Date.now() - KEEP_DAYS * 86_400_000) } } });
    } catch (err) {
      console.error('could not record the server load', err);
    }
  }, SAMPLE_MS);
  return () => clearInterval(timer);
}

/** The spans the page offers, in hours, and how much time each of its bars covers, in seconds. */
export const SPANS: Record<string, number> = { 1: 60, 24: 600, 168: 3600, 720: 21600 };

/** The average and the highest reading in each slice of the last `hours`. Slices with no reading are left out. */
export async function loadHistory(hours: number, bucketSeconds: number) {
  const since = new Date(Date.now() - hours * 3_600_000);
  const rows = await prisma.$queryRaw<{ at: Date; cpu: number; cpuPeak: number; memory: number; memoryPeak: number }[]>`
    SELECT to_timestamp(floor(extract(epoch FROM "at") / ${bucketSeconds}::int) * ${bucketSeconds}::int) AS at,
           round(avg("cpu"))::int AS cpu, max("cpu") AS "cpuPeak",
           round(avg("memory"))::int AS memory, max("memory") AS "memoryPeak"
    FROM "ServerSample" WHERE "at" >= ${since}
    GROUP BY 1 ORDER BY 1`;
  return rows;
}
