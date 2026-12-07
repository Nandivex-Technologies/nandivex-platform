import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import type { BugReport, BugStatus } from '@prisma/client';
import { z } from 'zod';
import { requireAuth, requireManager } from '../auth';
import { bugReportInput } from '../bugReportInput';
import { prisma } from '../db';
import { notifyManagers } from '../notify';
import { productOf, type Product } from '../products';
import { announceIssue, issueCode } from './issues';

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

const dto = (r: BugReport, issue?: { id: string; number: number }) => ({
  issue: issue ? { id: issue.id, code: issueCode(issue.number) } : null,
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
  const issues = await prisma.issue.findMany({ where: { bugReportId: { in: rows.map((r) => r.id) } }, select: { id: true, number: true, bugReportId: true } });
  const byReport = new Map(issues.map((i) => [i.bugReportId, i]));
  res.json({ reports: rows.map((r) => dto(r, byReport.get(r.id))) });
});

bugReportsRouter.patch('/:id', async (req, res) => {
  const parsed = z.object({ status: z.enum(['new', 'in_progress', 'resolved']) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Choose a status.' });
  const existing = await prisma.bugReport.findUnique({ where: { id: String(req.params.id) } });
  if (!existing) return res.status(404).json({ error: 'Not found.' });
  const saved = await prisma.bugReport.update({ where: { id: existing.id }, data: { status: STATUS[parsed.data.status] } });
  await audit(req.user!.id, saved.id, 'bug_report_set_status');
  const issue = await prisma.issue.findUnique({ where: { bugReportId: saved.id }, select: { id: true, number: true } });
  res.json({ report: dto(saved, issue ?? undefined) });
});

bugReportsRouter.delete('/:id', async (req, res) => {
  const existing = await prisma.bugReport.findUnique({ where: { id: String(req.params.id) } });
  if (!existing) return res.status(404).json({ error: 'Not found.' });
  await prisma.bugReport.delete({ where: { id: existing.id } });
  await audit(req.user!.id, existing.id, 'bug_report_delete');
  res.json({ ok: true });
});

// Turns a report into a team issue. The manager who does it is the one who will check the fix.
bugReportsRouter.post('/:id/issue', async (req, res) => {
  const report = await prisma.bugReport.findUnique({ where: { id: String(req.params.id) } });
  if (!report) return res.status(404).json({ error: 'Not found.' });
  const me = req.user!;
  let issue = await prisma.issue.findUnique({ where: { bugReportId: report.id } });
  if (!issue) {
    const area = await prisma.issueArea.findFirst({ where: { name: { equals: productOf(report.product).name, mode: 'insensitive' } } });
    // Everyone on the team reads issues, so the sender's email, name and activation code stay in Support.
    const facts = [report.appVersion && `App version: ${report.appVersion}`, report.device && `Phone: ${report.device}`, report.osVersion && `Android: ${report.osVersion}`].filter(Boolean).join('\n');
    issue = await prisma.issue.create({
      data: {
        title: report.title.slice(0, 150), description: [report.details.slice(0, 3700), facts].filter(Boolean).join('\n\n'),
        area: area?.name ?? 'Other', reporterId: me.id, reporterName: me.name, bugReportId: report.id,
      },
    });
    if (report.status === 'NEW') await prisma.bugReport.update({ where: { id: report.id }, data: { status: 'IN_PROGRESS' } });
    await announceIssue(issue, me);
  }
  const saved = await prisma.bugReport.findUniqueOrThrow({ where: { id: report.id } });
  res.json({ report: dto(saved, issue) });
});
