import { Router } from 'express';
import { requireAuth } from '../auth';
import { z } from 'zod';
import { prisma } from '../db';
import { config } from '../config';
import { pushEnabled } from '../push';

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

const LIMIT = 30;
const MAX_LIMIT = 100;

notificationsRouter.get('/', async (req, res) => {
  const userId = req.user!.id;
  const asked = Number(req.query.limit);
  const take = Number.isInteger(asked) && asked > 0 ? Math.min(asked, MAX_LIMIT) : LIMIT;
  const page = Math.max(1, Math.min(Number.parseInt(String(req.query.page), 10) || 1, 100_000));
  // "New" = what was unread when the person opened the page: still unread, or read at that moment or later.
  const since = new Date(String(req.query.newSince ?? ''));
  const where = Number.isNaN(since.getTime()) ? { userId } : { userId, OR: [{ readAt: null }, { readAt: { gte: since } }] };
  const [rows, unread, total] = await Promise.all([
    prisma.notification.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take, skip: (page - 1) * take }),
    prisma.notification.count({ where: { userId, readAt: null } }),
    prisma.notification.count({ where }),
  ]);
  res.json({
    unread,
    total,
    now: new Date().toISOString(),
    notifications: rows.map((n) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      link: n.link,
      read: n.readAt !== null,
      readAt: n.readAt ? n.readAt.toISOString() : null,
      createdAt: n.createdAt.toISOString(),
    })),
  });
});

notificationsRouter.post('/read-all', async (req, res) => {
  await prisma.notification.updateMany({ where: { userId: req.user!.id, readAt: null }, data: { readAt: new Date() } });
  res.status(204).end();
});

notificationsRouter.post('/:id/read', async (req, res) => {
  await prisma.notification.updateMany({ where: { id: req.params.id, userId: req.user!.id, readAt: null }, data: { readAt: new Date() } });
  res.status(204).end();
});

// Phone / desktop alerts: the app asks for the public key, then registers this device.
notificationsRouter.get('/push/key', (_req, res) => {
  res.json({ enabled: pushEnabled, key: pushEnabled ? config.VAPID_PUBLIC_KEY : null });
});

const subscription = z.object({
  endpoint: z.string().url().max(2000),
  keys: z.object({ p256dh: z.string().min(1).max(500), auth: z.string().min(1).max(500) }),
});

notificationsRouter.post('/push/subscribe', async (req, res) => {
  if (!pushEnabled) return res.status(503).json({ error: 'Phone alerts are not switched on yet.' });
  const parsed = subscription.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid subscription.' });
  const { endpoint, keys } = parsed.data;
  await prisma.pushSubscription.upsert({
    where: { endpoint },
    create: { userId: req.user!.id, endpoint, p256dh: keys.p256dh, auth: keys.auth },
    update: { userId: req.user!.id, p256dh: keys.p256dh, auth: keys.auth },
  });
  res.status(204).end();
});

notificationsRouter.post('/push/unsubscribe', async (req, res) => {
  const endpoint = z.string().url().safeParse(req.body?.endpoint);
  if (endpoint.success) await prisma.pushSubscription.deleteMany({ where: { endpoint: endpoint.data, userId: req.user!.id } });
  res.status(204).end();
});
