import { Router } from 'express';
import { requireAuth } from '../auth';
import { prisma } from '../db';
import { templateOf } from '../documentTemplates';
import { seesCompanyFiles } from '../roles';

/* Company files: one list, for the Founder and Co-Founder, of what people have attached to tasks and standups and
   of the HR letters sent out. It only lists. Each file is opened through the route that already serves it, so who
   may read a file is decided in one place. Nothing here changes or deletes anything. */

const LIMIT = 1000;

export const companyFilesRouter = Router();
companyFilesRouter.use(requireAuth);
companyFilesRouter.use((req, res, next) => {
  if (req.user!.offerPending || !seesCompanyFiles(req.user!.role)) return res.status(403).json({ error: 'You do not have access to this.' });
  return next();
});

companyFilesRouter.get('/', async (_req, res) => {
  const [items, images, letters] = await Promise.all([
    prisma.taskItem.findMany({
      where: { kind: 'FILE', file: { isNot: null } },
      orderBy: { createdAt: 'desc' },
      take: LIMIT,
      select: { id: true, role: true, fileName: true, contentType: true, size: true, createdAt: true, task: { select: { id: true, title: true, assignee: { select: { name: true } } } } },
    }),
    prisma.standupImage.findMany({
      orderBy: { createdAt: 'desc' },
      take: LIMIT,
      select: { id: true, fileName: true, contentType: true, createdAt: true, update: { select: { user: { select: { name: true } } } } },
    }),
    prisma.hrDocument.findMany({
      where: { sentAt: { not: null } },
      orderBy: { sentAt: 'desc' },
      take: LIMIT,
      select: { id: true, kind: true, name: true, status: true, sentAt: true },
    }),
  ]);

  const files = [
    ...items.map((i) => ({
      id: `task:${i.id}`, type: 'task', person: i.task.assignee.name, name: i.fileName ?? 'file',
      context: `${i.task.title} (${i.role === 'PROOF' ? 'proof' : 'task material'})`,
      contentType: i.contentType ?? 'application/octet-stream', size: i.size, date: i.createdAt.toISOString(),
      path: `/tasks/${i.task.id}/items/${i.id}/file`,
    })),
    ...images.map((i) => ({
      id: `standup:${i.id}`, type: 'standup', person: i.update.user.name, name: i.fileName, context: 'Daily standup',
      contentType: i.contentType, size: null, date: i.createdAt.toISOString(), path: `/standups/images/${i.id}`,
    })),
    ...letters.map((d) => {
      const title = templateOf(d.kind)?.title ?? 'Document';
      return {
        id: `hr:${d.id}`, type: 'hr', person: d.name, name: `${title} - ${d.name}.pdf`, context: `HR letter, ${d.status}`,
        contentType: 'application/pdf', size: null, date: d.sentAt!.toISOString(), path: `/documents/${d.id}/pdf`,
      };
    }),
  ].sort((a, b) => b.date.localeCompare(a.date));

  res.set('Cache-Control', 'no-store').json({ files });
});
