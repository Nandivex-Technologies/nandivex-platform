import { statfs, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { Router } from 'express';
import { requireAuth } from '../auth';
import { containerStats, RESTART_FILE, restartProblem } from '../containerStats';
import { overview } from '../controlOverview';
import { prisma } from '../db';
import { canRestartServer, isManagerRole } from '../roles';
import { cpuBetween, cpuTimes, loadHistory, SPANS } from '../serverLoad';

/* The Control center, for managers and anyone a manager lets look; only the Founder and Co-Founder can restart the server. /live is how busy the app server is right now: the figures come
   from its operating system, which shows a container the whole machine. /overview is everything that changes slowly. */
export const controlCenterRouter = Router();
controlCenterRouter.use(requireAuth);
controlCenterRouter.use((req, res, next) => {
  if (req.user!.offerPending || !(isManagerRole(req.user!.role) || req.user!.canViewControlCenter)) return res.status(403).json({ error: 'You do not have access to this.' });
  return next();
});

/** Share of processor time in use over half a second, 0 to 100. */
async function cpuPercent() {
  const before = cpuTimes();
  await new Promise((done) => setTimeout(done, 500));
  return cpuBetween(before, cpuTimes());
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

controlCenterRouter.get('/containers', async (req, res) => {
  const report = await containerStats();
  // Only they are shown the button.
  const restart = canRestartServer(req.user!.role) ? { problem: restartProblem(report, os.uptime()) } : null;
  res.set('Cache-Control', 'no-store').json({ report, restart });
});

/** Restarts the whole app server: everything on it is away for a minute or two. */
controlCenterRouter.post('/restart', async (req, res) => {
  if (!canRestartServer(req.user!.role)) return res.status(403).json({ error: 'Only the Founder or a Co-Founder can restart the server.' });
  if (req.body?.confirm !== 'RESTART') return res.status(400).json({ error: 'Type RESTART to confirm.' });
  const problem = restartProblem(await containerStats(), os.uptime());
  if (problem) return res.status(409).json({ error: problem });
  await prisma.auditLog.create({ data: { actorId: req.user!.id, targetId: 'app-server', action: 'server_restart' } });
  await writeFile(RESTART_FILE, String(Math.floor(Date.now() / 1000)));
  return res.status(202).json({ ok: true });
});

controlCenterRouter.get('/history', async (req, res) => {
  const hours = String(req.query.hours ?? 24);
  if (!Object.hasOwn(SPANS, hours)) return res.status(400).json({ error: 'Choose 1, 24, 168 or 720 hours.' });
  return res.set('Cache-Control', 'no-store').json({ bucketSeconds: SPANS[hours], points: await loadHistory(Number(hours), SPANS[hours]) });
});

controlCenterRouter.get('/overview', async (_req, res) => {
  res.set('Cache-Control', 'no-store').json(await overview());
});
