import { Router } from 'express';
import { requireAuth } from '../auth';
import { COMPANY_QUOTA_BYTES, companyBytes } from '../companyQuota';
import { prisma } from '../db';
import { templateOf } from '../documentTemplates';
import { readStoredFile } from '../fileStore';
import { seesCompanyFiles } from '../roles';

/* Company files, for the Founder and Co-Founder: every file that was attached to a task or a standup, including ones
   removed there since (CompanyFile keeps those), and the HR letters sent out. Nothing here changes or deletes. */

export const companyFilesRouter = Router();
companyFilesRouter.use(requireAuth);
companyFilesRouter.use((req, res, next) => {
  if (req.user!.offerPending || !seesCompanyFiles(req.user!.role)) return res.status(403).json({ error: 'You do not have access to this.' });
  return next();
});

companyFilesRouter.get('/', async (_req, res) => {
  const [records, taskFiles, images, tasks, users, letters, used] = await Promise.all([
    prisma.companyFile.findMany({ orderBy: { createdAt: 'desc' } }),
    prisma.taskFile.findMany({ select: { itemId: true, storageKey: true } }),
    prisma.standupImage.findMany({ select: { id: true, storageKey: true } }),
    prisma.task.findMany({ select: { id: true, title: true } }),
    prisma.user.findMany({ select: { id: true, name: true } }),
    prisma.hrDocument.findMany({ where: { sentAt: { not: null } }, orderBy: { sentAt: 'desc' }, select: { id: true, kind: true, userId: true, name: true, sentAt: true } }),
    companyBytes(),
  ]);
  // A record whose task or standup still holds the same bytes is current; the others were removed there.
  const current = new Set([
    ...taskFiles.map((f) => `task:${f.itemId}:${f.storageKey}`),
    ...images.map((i) => `standup:${i.id}:${i.storageKey}`),
  ]);
  const titles = new Map(tasks.map((t) => [t.id, t.title]));
  const names = new Map(users.map((u) => [u.id, u.name]));

  const files = [
    ...records.map((r) => ({
      id: r.id, type: r.source, personId: r.personId, person: names.get(r.personId) ?? r.personName,
      taskId: r.taskId, task: r.taskId ? titles.get(r.taskId) ?? r.taskTitle : null, proof: r.role === 'PROOF',
      name: r.fileName, contentType: r.contentType, size: r.size, date: r.createdAt.toISOString(),
      removed: !current.has(`${r.source}:${r.sourceId}:${r.storageKey}`), path: `/company-files/${r.id}/file`,
    })),
    ...letters.map((d) => ({
      id: d.id, type: 'hr', personId: d.userId ?? d.name, person: (d.userId && names.get(d.userId)) || d.name,
      taskId: null, task: null, proof: false,
      name: `${templateOf(d.kind)?.title ?? 'Document'} - ${d.name}.pdf`, contentType: 'application/pdf', size: null,
      date: d.sentAt!.toISOString(), removed: false, path: `/documents/${d.id}/pdf`,
    })),
  ];

  res.set('Cache-Control', 'no-store').json({ files, usage: { bytes: used, quota: COMPANY_QUOTA_BYTES } });
});

companyFilesRouter.get('/:id/file', async (req, res) => {
  const record = await prisma.companyFile.findUnique({ where: { id: String(req.params.id) } });
  if (!record) return res.status(404).json({ error: 'File not found.' });
  // Rows from before the bucket have their bytes on the task or standup itself.
  const old = record.storageKey ? null : record.source === 'task'
    ? (await prisma.taskFile.findUnique({ where: { itemId: record.sourceId }, select: { data: true } }))?.data
    : (await prisma.standupImage.findUnique({ where: { id: record.sourceId }, select: { data: true } }))?.data;
  const bytes = await readStoredFile(record.storageKey, old ?? null);
  if (!bytes) return res.status(404).json({ error: 'File not found.' });
  res.set({
    'Content-Type': record.contentType,
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(record.fileName)}`,
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Cache-Control': 'private, no-store',
  });
  return res.send(bytes);
});
