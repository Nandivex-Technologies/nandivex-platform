import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { requireAuth, requireSuperAdmin } from '../auth';
import { prisma } from '../db';
import { notify } from '../notify';
import { isManagerRole, isSuperAdmin } from '../roles';

/* Team meetings: when, who, the joining link, the agenda and the notes afterwards.
   Only managers schedule, change or cancel one. It is seen by the people invited and managers,
   and anyone who can see it may write the notes. */
export const meetingsRouter = Router();
meetingsRouter.use(requireAuth);

type Me = { id: string; name: string; role: string };
const include = { attendees: { include: { user: { select: { id: true, name: true, photoUpdatedAt: true } } } } };
type Row = Prisma.MeetingGetPayload<{ include: typeof include }>;

export const visibleMeetings = (me: Me): Prisma.MeetingWhereInput =>
  (isManagerRole(me.role) ? {} : { OR: [{ createdById: me.id }, { attendees: { some: { userId: me.id } } }] });

export const presentMeeting = (m: Row, me: Me) => ({
  id: m.id, title: m.title, startsAt: m.startsAt.toISOString(), minutes: m.minutes,
  link: m.link ?? '', agenda: m.agenda ?? '', notes: m.notes ?? '', by: m.createdByName, byId: m.createdById,
  attendees: m.attendees.map((a) => ({ id: a.user.id, name: a.user.name, photoVersion: a.user.photoUpdatedAt?.getTime() ?? null })).sort((a, b) => a.name.localeCompare(b.name)),
  canManage: isSuperAdmin(me.role),
});

const findVisible = (id: string, me: Me) => prisma.meeting.findFirst({ where: { AND: [{ id }, visibleMeetings(me)] }, include });
const when = (d: Date) => d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const tell = (userIds: string[], meId: string, title: string, body: string) =>
  notify(userIds.filter((id) => id !== meId), { type: 'meeting', title, body, link: '/meetings' });

// A meeting stays under "Upcoming" until it ends. The longest one is 8 hours.
meetingsRouter.get('/', async (req, res) => {
  const me = req.user!;
  const past = req.query.past === '1';
  const rows = await prisma.meeting.findMany({
    where: { AND: [visibleMeetings(me), { startsAt: past ? { lt: new Date() } : { gte: new Date(Date.now() - 8 * 3600 * 1000) } }] },
    include, orderBy: { startsAt: past ? 'desc' : 'asc' }, take: 100,
  });
  const ended = (m: Row) => m.startsAt.getTime() + m.minutes * 60_000 < Date.now();
  res.json({ meetings: rows.filter((m) => ended(m) === past).map((m) => presentMeeting(m, me)) });
});

/** Names to invite from. */
meetingsRouter.get('/people', requireSuperAdmin, async (_req, res) => {
  res.json({ people: await prisma.user.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }) });
});

meetingsRouter.get('/:id', async (req, res) => {
  const found = await findVisible(String(req.params.id), req.user!);
  if (!found) return res.status(404).json({ error: 'Meeting not found.' });
  res.json({ meeting: presentMeeting(found, req.user!) });
});

const body = z.object({
  title: z.string().trim().min(2, 'Give it a title of at least 2 characters.').max(120, 'Keep the title under 120 characters.'),
  startsAt: z.string().datetime({ offset: true, message: 'Choose a date and time.' }),
  minutes: z.number().int().min(5).max(480),
  link: z.string().trim().max(500).refine((v) => !v || /^https?:\/\/\S+$/i.test(v), 'The link must start with http:// or https://.'),
  agenda: z.string().trim().max(2000, 'Keep the agenda under 2000 characters.'),
  attendeeIds: z.array(z.string()).min(1, 'Invite at least one person.').max(100),
});

async function read(input: unknown, me: Me) {
  const parsed = body.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { attendeeIds, startsAt, link, agenda, ...rest } = parsed.data;
  const found = await prisma.user.findMany({ where: { id: { in: attendeeIds } }, select: { id: true } });
  if (!found.length) return { error: 'Invite at least one person.' };
  return {
    data: { ...rest, startsAt: new Date(startsAt), link: link || null, agenda: agenda || null },
    ids: [...new Set([me.id, ...found.map((u) => u.id)])],
  };
}

meetingsRouter.post('/', requireSuperAdmin, async (req, res) => {
  const me = req.user!;
  const input = await read(req.body, me);
  if (!input.data) return res.status(400).json({ error: input.error });
  if (input.data.startsAt.getTime() < Date.now()) return res.status(400).json({ error: 'Choose a time that is still to come.' });
  const saved = await prisma.meeting.create({ data: { ...input.data, createdById: me.id, createdByName: me.name, attendees: { create: input.ids.map((userId) => ({ userId })) } } });
  await tell(input.ids, me.id, 'Meeting scheduled', `${saved.title} · ${when(saved.startsAt)}`);
  res.status(201).json({ id: saved.id });
});

meetingsRouter.put('/:id', requireSuperAdmin, async (req, res) => {
  const me = req.user!;
  const found = await findVisible(String(req.params.id), me);
  if (!found) return res.status(404).json({ error: 'Meeting not found.' });
  const input = await read(req.body, me);
  if (!input.data) return res.status(400).json({ error: input.error });
  const moved = input.data.startsAt.getTime() !== found.startsAt.getTime();
  if (moved && input.data.startsAt.getTime() < Date.now()) return res.status(400).json({ error: 'Choose a time that is still to come.' });
  const ids = [...new Set([found.createdById, ...req.body.attendeeIds as string[]])].filter((id): id is string => !!id);
  const users = (await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((u) => u.id);
  await prisma.meeting.update({ where: { id: found.id }, data: { ...input.data, attendees: { deleteMany: {}, create: users.map((userId) => ({ userId })) } } });

  const before = new Set(found.attendees.map((a) => a.userId));
  const label = `${input.data.title} · ${when(input.data.startsAt)}`;
  await tell(users.filter((id) => !before.has(id)), me.id, 'Meeting scheduled', label);
  if (moved) await tell(users.filter((id) => before.has(id)), me.id, 'Meeting time changed', label);
  res.status(204).end();
});

meetingsRouter.put('/:id/notes', async (req, res) => {
  const parsed = z.object({ notes: z.string().trim().max(8000, 'Keep the notes under 8000 characters.') }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const found = await findVisible(String(req.params.id), req.user!);
  if (!found) return res.status(404).json({ error: 'Meeting not found.' });
  await prisma.meeting.update({ where: { id: found.id }, data: { notes: parsed.data.notes || null } });
  res.status(204).end();
});

meetingsRouter.delete('/:id', requireSuperAdmin, async (req, res) => {
  const me = req.user!;
  const found = await findVisible(String(req.params.id), me);
  if (!found) return res.status(404).json({ error: 'Meeting not found.' });
  await prisma.meeting.delete({ where: { id: found.id } });
  if (found.startsAt.getTime() > Date.now()) await tell(found.attendees.map((a) => a.userId), me.id, 'Meeting cancelled', `${found.title} · ${when(found.startsAt)}`);
  res.status(204).end();
});
