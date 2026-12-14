import { statfs } from 'node:fs/promises';
import os from 'node:os';
import { Router } from 'express';
import { requireAuth } from '../auth';
import { overview } from '../controlOverview';
import { seesCompanyFiles } from '../roles';

/* The Control center, for the Founder and Co-Founder. /live is how busy the app server is right now: the figures come
   from its operating system, which shows a container the whole machine. /overview is everything that changes slowly. */
export const controlCenterRouter = Router();
controlCenterRouter.use(requireAuth);
controlCenterRouter.use((req, res, next) => {
  if (req.user!.offerPending || !seesCompanyFiles(req.user!.role)) return res.status(403).json({ error: 'You do not have access to this.' });
  return next();
});

const cpuTimes = () => os.cpus().reduce((sum, { times }) => {
  const total = times.user + times.nice + times.sys + times.idle + times.irq;
  return { idle: sum.idle + times.idle, total: sum.total + total };
}, { idle: 0, total: 0 });

/** Share of processor time in use over half a second, 0 to 100. */
async function cpuPercent() {
  const before = cpuTimes();
  await new Promise((done) => setTimeout(done, 500));
  const after = cpuTimes();
  const total = after.total - before.total;
  return total > 0 ? Math.round((1 - (after.idle - before.idle) / total) * 100) : 0;
}

controlCenterRouter.get('/live', async (_req, res) => {
  const [cpu, disk] = await Promise.all([cpuPercent(), statfs('/')]);
  const memory = os.totalmem();
  res.set('Cache-Control', 'no-store').json({
    cpu: { percent: cpu, cores: os.cpus().length, load: os.loadavg()[0] },
    memory: { used: memory - os.freemem(), total: memory },
    // As `df` counts it: the space kept back for the system is in neither figure.
    disk: { used: (disk.blocks - disk.bfree) * disk.bsize, total: (disk.blocks - disk.bfree + disk.bavail) * disk.bsize },
    apiMemory: process.memoryUsage().rss,
    uptimeSeconds: Math.round(os.uptime()),
    apiSeconds: Math.round(process.uptime()),
  });
});

controlCenterRouter.get('/overview', async (_req, res) => {
  res.set('Cache-Control', 'no-store').json(await overview());
});
