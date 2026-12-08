import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireSuperAdmin } from '../auth';
import { prisma } from '../db';
import { notifyEveryone } from '../notify';
import { isManagerRole, isSuperAdmin } from '../roles';

/* Notices for the whole team. The Super Admin posts and removes them; managers see who has read each one. */
export const announcementsRouter = Router();
announcementsRouter.use(requireAuth);

// The Super Admin can take a notice back only for a short while; after that it stays on record.
const DELETE_WINDOW_MS = 2 * 60 * 60 * 1000;
const canDelete = (createdAt: Date) => Date.now() - createdAt.getTime() < DELETE_WINDOW_MS;

announcementsRouter.get('/', async (req, res) => {
  const me = req.user!;
  const manager = isManagerRole(me.role);
  const [rows, users] = await Promise.all([
    prisma.announcement.findMany({ orderBy: { createdAt: 'desc' }, take: 100, include: { reads: true } }),
    manager ? prisma.user.findMany({ select: { id: true, name: true, photoUpdatedAt: true }, orderBy: { name: 'asc' } }) : Promise.resolve([]),
  ]);
  res.json({
    announcements: rows.map((a) => {
      const read = new Set(a.reads.map((r) => r.userId));
      const others = users.filter((u) => u.id !== a.createdById);
      return {
        id: a.id, title: a.title, body: a.body, by: a.createdByName, at: a.createdAt.toISOString(),
        read: a.createdById === me.id || read.has(me.id),
        ...(manager ? { canDelete: isSuperAdmin(me.role) && canDelete(a.createdAt), readBy: others.filter((u) => read.has(u.id)).map((u) => ({ id: u.id, name: u.name, photoVersion: u.photoUpdatedAt?.getTime() ?? null })), notReadBy: others.filter((u) => !read.has(u.id)).map((u) => u.name) } : {}),
      };
    }),
  });
});

const body = z.object({
  title: z.string().trim().min(2, 'Give it a title of at least 2 characters.').max(120, 'Keep the title under 120 characters.'),
  body: z.string().trim().min(1, 'Write the announcement.').max(4000, 'Keep it under 4000 characters.'),
});

announcementsRouter.post('/', requireSuperAdmin, async (req, res) => {
  const parsed = body.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const me = req.user!;
  const saved = await prisma.announcement.create({ data: { ...parsed.data, createdById: me.id, createdByName: me.name } });
  await notifyEveryone({ type: 'announcement', title: 'New announcement', body: saved.title, link: '/announcements' }, me.id);
  res.status(201).json({ id: saved.id });
});

announcementsRouter.post('/read', async (req, res) => {
  const parsed = z.object({ ids: z.array(z.string().uuid()).max(100) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid request.' });
  const found = await prisma.announcement.findMany({ where: { id: { in: parsed.data.ids } }, select: { id: true } });
  await prisma.announcementRead.createMany({ data: found.map((a) => ({ announcementId: a.id, userId: req.user!.id })), skipDuplicates: true });
  res.status(204).end();
});

announcementsRouter.delete('/:id', requireSuperAdmin, async (req, res) => {
  const found = await prisma.announcement.findUnique({ where: { id: String(req.params.id) }, select: { id: true, createdAt: true } });
  if (!found) return res.status(404).json({ error: 'Announcement not found.' });
  if (!canDelete(found.createdAt)) return res.status(409).json({ error: 'An announcement can only be deleted within 2 hours of posting.' });
  await prisma.announcement.deleteMany({ where: { id: found.id } });
  res.status(204).end();
});
