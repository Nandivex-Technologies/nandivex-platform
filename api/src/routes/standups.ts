import express, { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth';
import { prisma } from '../db';
import { readStoredFile, storeFile } from '../fileStore';
import { companyRoom } from '../companyQuota';
import { uploadType } from '../fileTypes';
import { rawBody } from '../rawBody';
import { isSuperAdmin } from '../roles';

/* The daily standup, written at the end of the day: what you did, what comes next (optional), and what is in the way.
   Each person writes only their own, and only for today. Everyone reads everyone's. */
export const standupsRouter = Router();
standupsRouter.use(requireAuth);

/** Today's date in India, as YYYY-MM-DD. */
export const todayIst = () => new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
const asDate = (day: string) => new Date(`${day}T00:00:00.000Z`);

const include = { items: { orderBy: { position: 'asc' as const } }, images: { orderBy: { createdAt: 'asc' as const }, select: { id: true, fileName: true } }, user: { select: { id: true, name: true, role: true } } };
type Row = NonNullable<Awaited<ReturnType<typeof find>>>;
const find = (userId: string, day: string) => prisma.dailyUpdate.findUnique({ where: { userId_date: { userId, date: asDate(day) } }, include });

const present = (u: Row) => ({
  id: u.id, userId: u.userId, name: u.user.name, role: u.user.role,
  date: u.date.toISOString().slice(0, 10),
  items: u.items.map((i) => ({ title: i.title, status: i.status })),
  plan: u.plan ?? '', blockers: u.blockers ?? '',
  images: u.images.map((i) => ({ id: i.id, name: i.fileName })),
  updatedAt: u.updatedAt.toISOString(),
});

standupsRouter.get('/', async (req, res) => {
  const me = req.user!;
  const today = todayIst();
  const asked = String(req.query.date ?? '');
  const day = /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(asDate(asked).getTime()) && asked <= today ? asked : today;

  const [previous, mine, rows, people, recent] = await Promise.all([
    // What they said they would do next, last time.
    prisma.dailyUpdate.findFirst({ where: { userId: me.id, date: { lt: asDate(today) }, plan: { not: null } }, orderBy: { date: 'desc' }, select: { date: true, plan: true } }),
    find(me.id, today),
    prisma.dailyUpdate.findMany({ where: { date: asDate(day)}, include, orderBy: { user: { name: 'asc' } } }),
    prisma.user.findMany({ where: { NOT: { role: { equals: 'Founder', mode: 'insensitive' } } }, select: { id: true, name: true, photoUpdatedAt: true }, orderBy: { name: 'asc' } }),
    // The days in the last two weeks this person wrote one, for their home page.
    prisma.dailyUpdate.findMany({ where: { userId: me.id, date: { gte: new Date(asDate(today).getTime() - 13 * 86400000) } }, select: { date: true, items: { select: { status: true } } } }),
  ]);
  const written = new Set(rows.map((r) => r.userId));
  res.json({
    today, date: day,
    mine: mine ? present(mine) : null,
    previous: previous?.plan ? { date: previous.date.toISOString().slice(0, 10), plan: previous.plan } : null,
    updates: rows.map(present),
    myDays: recent.map((r) => r.date.toISOString().slice(0, 10)),
    // Finished work per day. A line left as in progress or blocked is never updated later, so it is not counted.
    myWork: recent.map((r) => ({ date: r.date.toISOString().slice(0, 10), done: r.items.filter((i) => i.status === 'DONE').length })),
    missing: people.filter((p) => !written.has(p.id)).map((p) => p.name),
    missingPeople: people.filter((p) => !written.has(p.id)).map((p) => ({ id: p.id, name: p.name, photoVersion: p.photoUpdatedAt?.getTime() ?? null })),
  });
});

const body = z.object({
  items: z.array(z.object({
    title: z.string().trim().min(1).max(200, 'Keep each line under 200 characters.'),
    status: z.enum(['DONE', 'IN_PROGRESS', 'BLOCKED']),
  })).min(1, 'Write what you did today.').max(20, 'Keep it to 20 lines.'),
  plan: z.string().trim().max(2000, 'Keep the plan under 2000 characters.'),
  blockers: z.string().trim().max(2000, 'Keep blockers under 2000 characters.'),
});

standupsRouter.put('/today', async (req, res) => {
  const parsed = body.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const me = req.user!;
  if (isSuperAdmin(me.role)) return res.status(403).json({ error: 'The Super Admin does not write a standup.' });
  const date = asDate(todayIst());
  const { plan, blockers } = parsed.data;
  const items = parsed.data.items.map((i, position) => ({ ...i, position }));
  await prisma.dailyUpdate.upsert({
    where: { userId_date: { userId: me.id, date } },
    create: { userId: me.id, date, plan: plan || null, blockers: blockers || null, items: { create: items } },
    update: { plan: plan || null, blockers: blockers || null, items: { deleteMany: {}, create: items } },
  });
  res.status(204).end();
});

// --- Images -------------------------------------------------------------------------------------
// Pictures of the work, kept on today's update. Add and remove only your own, and only today; everyone reads them.

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const MAX_IMAGES = 5;
const rawImage = express.raw({ type: (req) => IMAGE_TYPES.has(uploadType(req)), limit: 5 * 1024 * 1024 });

standupsRouter.put('/today/images', rawImage, async (req, res) => {
  const me = req.user!;
  if (isSuperAdmin(me.role)) return res.status(403).json({ error: 'The Super Admin does not write a standup.' });
  const body = rawBody(req);
  if (!body) return res.status(400).json({ error: 'Choose a PNG, JPG, WebP or GIF image up to 5 MB.' });
  const update = await prisma.dailyUpdate.findUnique({ where: { userId_date: { userId: me.id, date: asDate(todayIst()) } }, select: { id: true, _count: { select: { images: true } } } });
  if (!update) return res.status(409).json({ error: 'Post your update first, then add images.' });
  if (update._count.images >= MAX_IMAGES) return res.status(400).json({ error: `An update can have up to ${MAX_IMAGES} images.` });
  const fileName = String(req.query.name ?? 'image').replace(/[\\/\r\n"]/g, '_').trim().slice(0, 120) || 'image';
  if (!(await companyRoom(res, body.length))) return;
  const stored = await storeFile(`standup/${me.id}`, body, uploadType(req));
  const image = await prisma.standupImage.create({ data: { updateId: update.id, fileName, contentType: uploadType(req), size: body.length, ...stored }, select: { id: true, fileName: true } });
  res.status(201).json({ image: { id: image.id, name: image.fileName } });
});

standupsRouter.get('/images/:imageId', async (req, res) => {
  const image = await prisma.standupImage.findUnique({ where: { id: String(req.params.imageId) } });
  const bytes = image && await readStoredFile(image.storageKey, image.data);
  if (!image || !bytes) return res.status(404).json({ error: 'Image not found.' });
  res.setHeader('Content-Type', image.contentType);
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(bytes);
});

standupsRouter.delete('/today/images/:imageId', async (req, res) => {
  const me = req.user!;
  const { count } = await prisma.standupImage.deleteMany({ where: { id: String(req.params.imageId), update: { userId: me.id, date: asDate(todayIst()) } } });
  if (!count) return res.status(404).json({ error: 'Image not found.' });
  res.status(204).end();
});
