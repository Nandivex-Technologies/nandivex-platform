import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { requireAuth } from '../auth';
import { prisma } from '../db';
import { loadHandlers, visibleIssues } from '../issueAccess';
import { isManagerRole } from '../roles';

/* One search box for tasks, issues, people, files and announcements. Each group follows the same visibility
   rules as its own page; other people's personal files are never searched. */
export const searchRouter = Router();
searchRouter.use(requireAuth);

const TAKE = 6;

searchRouter.get('/', async (req, res) => {
  const q = String(req.query.q ?? '').trim().slice(0, 80);
  if (q.length < 2) return res.json({ results: [] });
  const me = req.user!;
  const manager = isManagerRole(me.role);
  const has = { contains: q, mode: 'insensitive' as const };

  const visibleTasks: Prisma.TaskWhereInput = manager ? {}
    : me.canAssignTasks ? { OR: [{ assigneeId: me.id, scheduledAt: null }, { createdById: me.id }] }
    : { assigneeId: me.id, scheduledAt: null };
  // "ISS-0012" or "iss 12" finds that issue.
  const number = /^iss[\s-]*(\d{1,9})$/i.exec(q)?.[1];

  const seen = visibleIssues(me, await loadHandlers());

  const [tasks, issues, people, files, announcements] = await Promise.all([
    prisma.task.findMany({ where: { AND: [visibleTasks, { OR: [{ title: has }, { description: has }] }] }, take: TAKE, orderBy: { createdAt: 'desc' }, select: { id: true, title: true, assignee: { select: { name: true } } } }),
    prisma.issue.findMany({ where: { AND: [seen, number ? { number: Number(number) } : { OR: [{ title: has }, { description: has }] }] }, take: TAKE, orderBy: { number: 'desc' }, select: { id: true, number: true, title: true, area: true } }),
    manager ? prisma.user.findMany({ where: { OR: [{ name: has }, { email: has }] }, take: TAKE, orderBy: { name: 'asc' }, select: { id: true, name: true, role: true } }) : Promise.resolve([]),
    prisma.storageFile.findMany({ where: { name: has, OR: [{ scope: 'SHARED' }, { ownerId: me.id }] }, take: TAKE, orderBy: { updatedAt: 'desc' }, select: { id: true, name: true, scope: true, folderId: true } }),
    prisma.announcement.findMany({ where: { OR: [{ title: has }, { body: has }] }, take: TAKE, orderBy: { createdAt: 'desc' }, select: { id: true, title: true } }),
  ]);

  const fileLink = (f: { scope: string; folderId: string | null }) => {
    const params = new URLSearchParams({ ...(f.scope === 'PERSONAL' ? { tab: 'mine' } : {}), ...(f.folderId ? { folder: f.folderId } : {}) }).toString();
    return params ? `/storage?${params}` : '/storage';
  };

  res.json({
    results: [
      ...tasks.map((t) => ({ group: 'Tasks', id: t.id, title: t.title, hint: t.assignee.name, link: `/tasks/${t.id}` })),
      ...issues.map((i) => ({ group: 'Issues', id: i.id, title: i.title, hint: `ISS-${String(i.number).padStart(4, '0')} · ${i.area}`, link: `/issues/${i.id}` })),
      ...people.map((p) => ({ group: 'Employees', id: p.id, title: p.name, hint: p.role, link: `/admin/employees/${p.id}` })),
      ...files.map((f) => ({ group: 'Files', id: f.id, title: f.name, hint: f.scope === 'SHARED' ? 'Shared' : 'My storage', link: fileLink(f) })),
      ...announcements.map((a) => ({ group: 'Announcements', id: a.id, title: a.title, hint: '', link: '/announcements' })),
    ],
  });
});
