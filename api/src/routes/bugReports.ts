import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import type { BugReport, BugStatus } from '@prisma/client';
import { z } from 'zod';
import { requireAuth, requireManager } from '../auth';
import { bugReportInput } from '../bugReportInput';
import { prisma } from '../db';
import { notifyManagers } from '../notify';
import { productOf, type Product } from '../products';

/* Bug reports. The form inside each app posts to /public/<product>/bug-reports; managers read and handle every
   product's reports under Support in the admin portal. */

// --- Public: the app's form ------------------------------------------------------------------

export function publicBugReportRouter(product: Product) {
  const router = Router();
  const limiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many reports from this connection. Please try again later.' },
  });

  router.post('/', limiter, express.json({ limit: '20kb' }), async (req, res) => {
    const parsed = bugReportInput.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check the form and try again.' });
    const { title, details, email, name, activationCode, appVersion, device, osVersion } = parsed.data;
    await prisma.bugReport.create({
      data: {
        product: product.key,
        title,
        details,
        email,
        name: name || null,
        activationCode: activationCode || null,
        appVersion: appVersion || null,
        device: device || null,
        osVersion: osVersion || null,
      },
    });
    void notifyManagers({ type: 'bug_report', title: `${product.name} bug report`, body: title, link: '/admin/support' });
    res.status(201).json({ ok: true });
  });
  return router;
}

// --- Managers --------------------------------------------------------------------------------

export const bugReportsRouter = Router();
bugReportsRouter.use(requireAuth, requireManager);

const STATUS: Record<string, BugStatus> = { new: 'NEW', in_progress: 'IN_PROGRESS', resolved: 'RESOLVED' };

const dto = (r: BugReport) => ({
  id: r.id,
  product: r.product,
  productName: productOf(r.product).name,
  title: r.title,
  details: r.details,
  email: r.email,
  name: r.name ?? '',
  activationCode: r.activationCode ?? '',
  appVersion: r.appVersion ?? '',
  device: r.device ?? '',
  osVersion: r.osVersion ?? '',
  status: r.status.toLowerCase(),
  createdAt: r.createdAt.toISOString(),
});

const audit = (actorId: string, targetId: string, action: string) =>
  prisma.auditLog.create({ data: { actorId, targetId, action } });

bugReportsRouter.get('/', async (_req, res) => {
  const rows = await prisma.bugReport.findMany({ orderBy: { createdAt: 'desc' }, take: 1000 });
  res.json({ reports: rows.map(dto) });
});

bugReportsRouter.patch('/:id', async (req, res) => {
  const parsed = z.object({ status: z.enum(['new', 'in_progress', 'resolved']) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Choose a status.' });
  const existing = await prisma.bugReport.findUnique({ where: { id: String(req.params.id) } });
  if (!existing) return res.status(404).json({ error: 'Not found.' });
  const saved = await prisma.bugReport.update({ where: { id: existing.id }, data: { status: STATUS[parsed.data.status] } });
  await audit(req.user!.id, saved.id, 'bug_report_set_status');
  res.json({ report: dto(saved) });
});

bugReportsRouter.delete('/:id', async (req, res) => {
  const existing = await prisma.bugReport.findUnique({ where: { id: String(req.params.id) } });
  if (!existing) return res.status(404).json({ error: 'Not found.' });
  await prisma.bugReport.delete({ where: { id: existing.id } });
  await audit(req.user!.id, existing.id, 'bug_report_delete');
  res.json({ ok: true });
});
