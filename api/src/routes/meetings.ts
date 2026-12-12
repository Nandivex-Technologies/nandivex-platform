import express, { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { requireAuth } from '../auth';
import { prisma } from '../db';
import { notify } from '../notify';
import { isMeetingApprover } from '../roles';

/* Team meetings: when, who, the joining link and the agenda.
   Anyone may propose one. It waits for the Super Admin or an Admin to approve it; only then is it
   published to the people invited. Their own meetings are published straight away.
   Until it is approved, only its organiser and managers see it. The organiser may change or withdraw it until it is
   approved; changing one that was sent back sends it for approval again. */
export const meetingsRouter = Router();
meetingsRouter.use(requireAuth);

type Me = { id: string; name: string; role: string };
const include = { attendees: { include: { user: { select: { id: true, name: true, photoUpdatedAt: true } } } } };
type Row = Prisma.MeetingGetPayload<{ include: typeof include }>;

export const visibleMeetings = (me: Me): Prisma.MeetingWhereInput =>
  (isMeetingApprover(me.role) ? {} : { OR: [{ createdById: me.id }, { status: 'approved' }] });

/** Managers change any meeting; the organiser changes theirs until it is approved. */
const requireApprover: express.RequestHandler = (req, res, next) =>
  (req.user && isMeetingApprover(req.user.role) ? next() : res.status(403).json({ error: 'Only the Super Admin or an Admin can approve meetings.' }));

const mayChange = (m: Row, me: Me) => isMeetingApprover(me.role) || (m.createdById === me.id && m.status !== 'approved');

export const presentMeeting = (m: Row, me: Me) => ({
  id: m.id, title: m.title, startsAt: m.startsAt.toISOString(),
  link: m.link ?? '', agenda: m.agenda ?? '', by: m.createdByName, byId: m.createdById,
  attendees: m.attendees.map((a) => ({ id: a.user.id, name: a.user.name, photoVersion: a.user.photoUpdatedAt?.getTime() ?? null })).sort((a, b) => a.name.localeCompare(b.name)),
  status: m.status, reviewNote: m.reviewNote ?? '',
  canManage: mayChange(m, me),
  // A manager reviews other people's meetings, never their own.
  canReview: isMeetingApprover(me.role) && m.status === 'pending' && m.createdById !== me.id,
});

const findVisible = (id: string, me: Me) => prisma.meeting.findFirst({ where: { AND: [{ id }, visibleMeetings(me)] }, include });
const when = (d: Date) => d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const tell = (userIds: string[], meId: string, title: string, body: string) =>
  notify(userIds.filter((id) => id !== meId), { type: 'meeting', title, body, link: '/meetings' });
/** Tells every manager but the sender that a meeting is waiting. */
const askApprovers = async (meId: string, title: string, label: string) => {
  const managers = await prisma.user.findMany({ select: { id: true, role: true } });
  await tell(managers.filter((u) => isMeetingApprover(u.role)).map((u) => u.id), meId, title, label);
};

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
meetingsRouter.get('/people', async (_req, res) => {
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
  link: z.string().trim().min(1, 'Add the joining link.').max(500).regex(/^https?:\/\/\S+$/i, 'The link must start with http:// or https://.'),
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
    data: { ...rest, startsAt: new Date(startsAt), link, agenda: agenda || null },
    ids: [...new Set([me.id, ...found.map((u) => u.id)])],
  };
}

meetingsRouter.post('/', async (req, res) => {
  const me = req.user!;
  const input = await read(req.body, me);
  if (!input.data) return res.status(400).json({ error: input.error });
  if (input.data.startsAt.getTime() < Date.now()) return res.status(400).json({ error: 'Choose a time that is still to come.' });
  const manager = isMeetingApprover(me.role);
  const saved = await prisma.meeting.create({ data: { ...input.data, status: manager ? 'approved' : 'pending', createdById: me.id, createdByName: me.name, attendees: { create: input.ids.map((userId) => ({ userId })) } } });
  const label = `${saved.title} · ${when(saved.startsAt)}`;
  if (manager) await tell(input.ids, me.id, 'Meeting scheduled', label);
  else await askApprovers(me.id, 'Meeting waiting for approval', `${me.name}: ${label}`);
  res.status(201).json({ id: saved.id, status: saved.status });
});

meetingsRouter.put('/:id', async (req, res) => {
  const me = req.user!;
  const found = await findVisible(String(req.params.id), me);
  if (!found) return res.status(404).json({ error: 'Meeting not found.' });
  if (!mayChange(found, me)) return res.status(403).json({ error: 'This meeting is already approved. Ask a manager to change it.' });
  const input = await read(req.body, me);
  if (!input.data) return res.status(400).json({ error: input.error });
  const moved = input.data.startsAt.getTime() !== found.startsAt.getTime();
  if (moved && input.data.startsAt.getTime() < Date.now()) return res.status(400).json({ error: 'Choose a time that is still to come.' });
  const ids = [...new Set([found.createdById, ...req.body.attendeeIds as string[]])].filter((id): id is string => !!id);
  const users = (await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((u) => u.id);
  // A meeting the organiser changes goes back to the managers, unless a manager changes it.
  const status = isMeetingApprover(me.role) ? found.status : 'pending';
  await prisma.meeting.update({ where: { id: found.id }, data: { ...input.data, status, reviewNote: status === found.status ? found.reviewNote : null, attendees: { deleteMany: {}, create: users.map((userId) => ({ userId })) } } });

  const label = `${input.data.title} · ${when(input.data.startsAt)}`;
  if (status === 'pending') {
    if (found.status !== 'pending') await askApprovers(me.id, 'Meeting waiting for approval', `${found.createdByName}: ${label}`);
  } else if (status === 'approved') {
    const before = new Set(found.attendees.map((a) => a.userId));
    await tell(users.filter((id) => !before.has(id)), me.id, 'Meeting scheduled', label);
    if (moved) await tell(users.filter((id) => before.has(id)), me.id, 'Meeting time changed', label);
  }
  res.status(204).end();
});

/** A manager publishes a meeting that is waiting, or sends it back with a reason. Never their own. */
async function review(req: express.Request, res: express.Response, approve: boolean) {
  const me = req.user!;
  const note = z.string().trim().max(500, 'Keep the reason under 500 characters.').safeParse(approve ? '' : req.body?.note ?? '');
  if (!note.success) return res.status(400).json({ error: note.error.issues[0].message });
  if (!approve && !note.data) return res.status(400).json({ error: 'Say why it is being sent back.' });
  const found = await findVisible(String(req.params.id), me);
  if (!found) return res.status(404).json({ error: 'Meeting not found.' });
  if (found.createdById === me.id) return res.status(403).json({ error: 'Another manager approves your meetings.' });
  if (found.status !== 'pending') return res.status(409).json({ error: 'This meeting is not waiting for approval.' });
  if (approve && found.startsAt.getTime() < Date.now()) return res.status(409).json({ error: 'Its time has passed. Send it back and ask for a new time.' });
  const { count } = await prisma.meeting.updateMany({ where: { id: found.id, status: 'pending' }, data: { status: approve ? 'approved' : 'rejected', reviewNote: approve ? null : note.data } });
  if (!count) return res.status(409).json({ error: 'This meeting was already reviewed.' });
  const label = `${found.title} · ${when(found.startsAt)}`;
  if (approve) {
    await tell(found.attendees.map((a) => a.userId), me.id, 'Meeting scheduled', label);
  } else if (found.createdById) {
    await tell([found.createdById], me.id, 'Meeting sent back', `${label} — ${note.data}`);
  }
  res.status(204).end();
}
meetingsRouter.post('/:id/approve', requireApprover, (req, res) => review(req, res, true));
meetingsRouter.post('/:id/reject', requireApprover, (req, res) => review(req, res, false));

meetingsRouter.delete('/:id', async (req, res) => {
  const me = req.user!;
  const found = await findVisible(String(req.params.id), me);
  if (!found) return res.status(404).json({ error: 'Meeting not found.' });
  if (!mayChange(found, me)) return res.status(403).json({ error: 'This meeting is already approved. Ask a manager to cancel it.' });
  await prisma.meeting.delete({ where: { id: found.id } });
  if (found.status === 'approved' && found.startsAt.getTime() > Date.now()) await tell(found.attendees.map((a) => a.userId), me.id, 'Meeting cancelled', `${found.title} · ${when(found.startsAt)}`);
  res.status(204).end();
});
