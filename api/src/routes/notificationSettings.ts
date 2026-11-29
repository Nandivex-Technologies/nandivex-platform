import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth';
import { isManagerRole } from '../roles';
import { NOTIFY_EVENTS, getMuted, saveMuted } from '../notifyEvents';

export const notificationSettingsRouter = Router();
notificationSettingsRouter.use(requireAuth);
notificationSettingsRouter.use((req, res, next) => {
  if (!isManagerRole(req.user!.role)) { res.status(403).json({ error: 'Only managers can change this.' }); return; }
  next();
});

notificationSettingsRouter.get('/', async (_req, res) => {
  res.json({ events: NOTIFY_EVENTS, muted: await getMuted() });
});

notificationSettingsRouter.put('/', async (req, res) => {
  const body = z.object({ muted: z.array(z.string().max(60)).max(100) }).safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: 'Invalid settings.' }); return; }
  res.json({ events: NOTIFY_EVENTS, muted: await saveMuted(body.data.muted) });
});
