import express, { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { AccessToken } from 'livekit-server-sdk';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { requireAuth } from '../auth';
import { deleteBlobs, getBlob } from '../blobStore';
import { config } from '../config';
import { prisma } from '../db';
import { RoomControlError, applyControls, CAMERA_AND_MIC, closeRoom, closeVisits, muteRoom, removeFromRoom, recordingOn, roomName, roomsOn, settleRecordings } from '../meetingRoom';
import { meetingVisibility, entryDenied, attendance, pollView, ROOM_OPENS_MS, roomOpen } from '../meetingRules';
import { notify } from '../notify';
import { isMeetingApprover, isSuperAdmin } from '../roles';

/* Team meetings: when, who, the joining link and the agenda.
   Anyone may propose one. It waits for the Super Admin, a Co-Founder or an Admin to approve it; only then is it
   published to the people invited. Their own meetings are published straight away.
   Until it is approved, only its organiser and managers see it. The organiser may change or withdraw it until it is
   approved; changing one that was sent back sends it for approval again. */
export const meetingsRouter = Router();
meetingsRouter.use(requireAuth);

type Me = { id: string; name: string; role: string };
const include = {
  attendees: { include: { user: { select: { id: true, name: true, role: true, photoUpdatedAt: true } } } },
  _count: { select: { messages: true, boards: true, polls: true } },
  recordings: { orderBy: { startedAt: 'asc' as const } },
  visits: true,
};
type Row = Prisma.MeetingGetPayload<{ include: typeof include }>;

export const visibleMeetings = (me: Me): Prisma.MeetingWhereInput =>
  meetingVisibility(me);

/** Managers change any meeting; the organiser changes theirs until it is approved. */
const requireApprover: express.RequestHandler = (req, res, next) =>
  (req.user && isMeetingApprover(req.user.role) ? next() : res.status(403).json({ error: 'Only the Super Admin, a Co-Founder or an Admin can approve meetings.' }));

const mayChange = (m: Row, me: Me) => isMeetingApprover(me.role) || (m.createdById === me.id && m.status !== 'approved');

/** The organiser and the Super Admin run the meeting: they may end it, and delete it once it has a recording. */
const mayRun = (m: Row, me: Me) => m.createdById === me.id || isSuperAdmin(me.role);
/** Co-hosts help run it: mute, remove, lock, chat and screen sharing, and adding people. */
const mayModerate = (m: Row, me: Me) => mayRun(m, me) || m.coHostIds.includes(me.id);
const moderatorsOf = (m: Row) => [...(m.createdById ? [m.createdById] : []), ...m.coHostIds, ...m.attendees.filter((a) => isSuperAdmin(a.user.role)).map((a) => a.userId)];
/** Polls are asked and ended by the host, the Super Admin, Co-Founders and Admins. */
const mayPoll = (m: Row, me: Me) => m.createdById === me.id || isMeetingApprover(me.role);
/** Voice boost and noise cancellation are set by the host, the Super Admin, Co-Founders and Admins. */
const mayTune = (m: Row, me: Me) => m.createdById === me.id || isMeetingApprover(me.role);
/** The link for people outside is given out by those who run the meeting, and by managers. */
const mayInviteGuests = (m: Row, me: Me) => roomsOn && !m.link && !m.endedAt && m.status === 'approved' && (mayModerate(m, me) || isMeetingApprover(me.role));
const controlsOf = (m: Row) => ({ locked: m.locked, chatOff: m.chatOff, shareOff: m.shareOff, coHosts: m.coHostIds, voiceBoost: m.voiceBoost, noiseCancel: m.noiseCancel });
/** The chat is for the people invited and those who may hear the recording. */
const mayRead = (m: Row, me: Me) => mayHear(m, me) || m.attendees.some((a) => a.userId === me.id);
/** Recordings are for the organiser, Admins, Co-Founders and the Super Admin. */
const mayHear = (m: Row, me: Me) => m.createdById === me.id || isMeetingApprover(me.role);
/** A meeting with a recording is deleted only by someone who may hear it. */
const mayDelete = (m: Row, me: Me) => mayChange(m, me) && (!m.recordings.length || mayRun(m, me));
const attendeesOf = (m: Row) => m.attendees.map((a) => ({ id: a.user.id, name: a.user.name, photoVersion: a.user.photoUpdatedAt?.getTime() ?? null, lead: isMeetingApprover(a.user.role) })).sort((a, b) => a.name.localeCompare(b.name));
/** A meeting without an outside link is held in the portal's own room. Only the people invited may enter it. */
/** The organiser and managers may come in early; everyone else from the time set. */
const mayComeEarly = (m: Row, me: Me) => m.createdById === me.id || isMeetingApprover(me.role);
const opensAt = (m: Row, me: Me) => new Date(m.startsAt.getTime() - (mayComeEarly(m, me) ? ROOM_OPENS_MS : 0));
const istTime = (d: Date) => d.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }).toUpperCase();
/** Why this person cannot enter the meeting's room right now, or null when they can. */
const joinProblem = (m: Row, me: Me) => {
  if (!roomsOn || m.link) return 'This meeting is held in an outside app.';
  if (m.status !== 'approved') return 'This meeting is not approved yet.';
  if (!m.attendees.some((a) => a.userId === me.id)) return 'You are not invited to this meeting.';
  if (m.endedAt) return 'This meeting has ended.';
  if (Date.now() < opensAt(m, me).getTime()) return `You can join at ${istTime(opensAt(m, me))} IST.`;
  if (!roomOpen(m.startsAt, m.minutes)) return 'This meeting has ended.';
  return entryDenied(m, me.id, mayModerate(m, me));
};
const mayJoin = (m: Row, me: Me) => !joinProblem(m, me);

export const presentMeeting = (m: Row, me: Me) => ({
  id: m.id, title: m.title, startsAt: m.startsAt.toISOString(),
  link: m.link ?? '', agenda: m.agenda ?? '', by: m.createdByName, byId: m.createdById,
  attendees: attendeesOf(m),
  removedIds: mayModerate(m, me) ? m.removedIds : [],
  status: m.status, reviewNote: m.reviewNote ?? '',
  canManage: mayChange(m, me),
  // Held in the portal (no outside link), and whether this person can enter right now.
  inPortal: roomsOn && !m.link,
  canJoin: mayJoin(m, me),
  opensAt: opensAt(m, me).toISOString(),
  joinNote: roomsOn && !m.link ? joinProblem(m, me) ?? '' : '',
  ended: !!m.endedAt,
  recorded: recordingOn && roomsOn && !m.link,
  canDelete: mayDelete(m, me),
  canInviteGuests: mayInviteGuests(m, me),
  recordings: mayHear(m, me) ? m.recordings.map((r) => ({ id: r.id, status: r.status, seconds: r.seconds, size: r.size, startedAt: r.startedAt.toISOString() })) : [],
  // Who came and who did not, once the meeting is over. For those who may also hear its recording.
  attendance: mayHear(m, me) && m.visits.length && (m.endedAt || !roomOpen(m.startsAt, m.minutes)) ? attendance(m.visits, attendeesOf(m), m.startsAt, m.endedAt) : null,
  messages: mayRead(m, me) ? m._count.messages : 0,
  boardPages: mayRead(m, me) ? m._count.boards : 0,
  polls: mayRead(m, me) ? m._count.polls : 0,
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
  if (past) await settleRecordings();
  const rows = await prisma.meeting.findMany({
    where: { AND: [visibleMeetings(me), past ? { OR: [{ startsAt: { lt: new Date() } }, { endedAt: { not: null } }] } : { startsAt: { gte: new Date(Date.now() - 8 * 3600 * 1000) } }] },
    include, orderBy: { startsAt: past ? 'desc' : 'asc' }, take: 100,
  });
  const ended = (m: Row) => {
    if (m.endedAt) return true;
    if (roomsOn && !m.link) return Date.now() > m.startsAt.getTime() && !roomOpen(m.startsAt, m.minutes);
    return m.startsAt.getTime() + m.minutes * 60_000 < Date.now();
  };
  res.json({ meetings: rows.filter((m) => ended(m) === past).map((m) => presentMeeting(m, me)) });
});

/** Whether meetings can be held in the portal, so the form knows if a link is required. */
meetingsRouter.get('/room-status', (_req, res) => {
  res.json({ enabled: roomsOn });
});

/** Names to invite from. */
meetingsRouter.get('/people', async (_req, res) => {
  const people = await prisma.user.findMany({ select: { id: true, name: true, photoUpdatedAt: true }, orderBy: { name: 'asc' } });
  res.json({ people: people.map((p) => ({ id: p.id, name: p.name, photoVersion: p.photoUpdatedAt?.getTime() ?? null })) });
});

meetingsRouter.get('/:id', async (req, res) => {
  const found = await findVisible(String(req.params.id), req.user!);
  if (!found) return res.status(404).json({ error: 'Meeting not found.' });
  res.json({ meeting: presentMeeting(found, req.user!) });
});

const body = z.object({
  title: z.string().trim().min(2, 'Give it a title of at least 2 characters.').max(120, 'Keep the title under 120 characters.'),
  startsAt: z.string().datetime({ offset: true, message: 'Choose a date and time.' }),
  // Empty means the meeting is held in the portal.
  link: z.string().trim().max(500).regex(/^(https?:\/\/\S+)?$/i, 'The link must start with http:// or https://.'),
  agenda: z.string().trim().max(2000, 'Keep the agenda under 2000 characters.'),
  attendeeIds: z.array(z.string()).min(1, 'Invite at least one person.').max(100),
});

async function read(input: unknown, me: Me) {
  const parsed = body.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { attendeeIds, startsAt, link, agenda, ...rest } = parsed.data;
  if (!link && !roomsOn) return { error: 'Add the joining link.' };
  const found = await prisma.user.findMany({ where: { id: { in: attendeeIds } }, select: { id: true } });
  if (!found.length) return { error: 'Invite at least one person.' };
  return {
    data: { ...rest, startsAt: new Date(startsAt), link: link || null, agenda: agenda || null },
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
  await prisma.meeting.update({ where: { id: found.id }, data: { ...input.data, status, ...(moved ? { endedAt: null } : {}), reviewNote: status === found.status ? found.reviewNote : null, attendees: { deleteMany: {}, create: users.map((userId) => ({ userId })) } } });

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

/** A short-lived pass into this meeting's room. */
meetingsRouter.post('/:id/join', async (req, res) => {
  const me = req.user!;
  const found = await findVisible(String(req.params.id), me);
  if (!found) return res.status(404).json({ error: 'Meeting not found.' });
  const problem = joinProblem(found, me);
  if (problem) return res.status(403).json({ error: problem });
  const pass = new AccessToken(config.LIVEKIT_API_KEY, config.LIVEKIT_API_SECRET, { identity: me.id, name: me.name, ttl: '10m' });
  const noShare = found.shareOff && !moderatorsOf(found).includes(me.id);
  pass.addGrant({ roomJoin: true, room: roomName(found.id), ...(noShare ? { canPublishSources: CAMERA_AND_MIC } : {}) });
  res.json({ url: config.LIVEKIT_URL, token: await pass.toJwt(), title: found.title, startsAt: found.startsAt.toISOString(), hostId: found.createdById, canEnd: mayRun(found, me), controls: controlsOf(found), recorded: recordingOn, attendees: attendeesOf(found), canInviteGuests: mayInviteGuests(found, me), canTune: mayTune(found, me) });
});

/** The secret part of the guest link, made the first time it is asked for. `reset` makes a new one, so the old link stops. */
meetingsRouter.post('/:id/guest-link', async (req, res) => {
  const me = req.user!;
  const found = await findVisible(String(req.params.id), me);
  if (!found) return res.status(404).json({ error: 'Meeting not found.' });
  if (!mayInviteGuests(found, me)) return res.status(403).json({ error: 'Only the host or an Admin can invite guests to this meeting.' });
  if (found.guestKey && req.body?.reset !== true) return res.json({ key: found.guestKey });
  const key = randomBytes(18).toString('base64url');
  await prisma.meeting.update({ where: { id: found.id }, data: { guestKey: key } });
  res.json({ key });
});

/** Ends a portal meeting for everyone. Nobody can join it afterwards. */
meetingsRouter.post('/:id/end', async (req, res) => {
  const me = req.user!;
  const found = await findVisible(String(req.params.id), me);
  if (!found) return res.status(404).json({ error: 'Meeting not found.' });
  if (!mayRun(found, me)) return res.status(403).json({ error: 'Only the organiser or the Super Admin can end this meeting.' });
  await closeRoom(found.id);
  await prisma.meeting.updateMany({ where: { id: found.id, endedAt: null }, data: { endedAt: new Date() } });
  await closeVisits(found.id);
  res.status(204).end();
});

/** The organiser or Super Admin mutes one person, or everyone else when none is named. Nobody can be unmuted by another. */
meetingsRouter.post('/:id/mute', async (req, res) => {
  const me = req.user!;
  const found = await findVisible(String(req.params.id), me);
  if (!found) return res.status(404).json({ error: 'Meeting not found.' });
  if (!mayModerate(found, me)) return res.status(403).json({ error: 'Only the host or a co-host can mute people.' });
  const identity = typeof req.body?.identity === 'string' ? req.body.identity : null;
  await muteRoom(found.id, identity, me.id);
  res.status(204).end();
});

/** Puts someone out of the running meeting. */
meetingsRouter.post('/:id/remove', async (req, res) => {
  const me = req.user!;
  const found = await findVisible(String(req.params.id), me);
  if (!found) return res.status(404).json({ error: 'Meeting not found.' });
  if (!mayModerate(found, me)) return res.status(403).json({ error: 'Only the host or a co-host can remove people.' });
  const identity = typeof req.body?.identity === 'string' ? req.body.identity : '';
  if (!identity || identity === me.id) return res.status(400).json({ error: 'Choose someone else in the meeting.' });
  if (identity === found.createdById && !mayRun(found, me)) return res.status(403).json({ error: 'The host cannot be removed.' });
  await prisma.meeting.update({ where: { id: found.id }, data: { removedIds: found.removedIds.includes(identity) ? undefined : { push: identity }, coHostIds: found.coHostIds.filter((id) => id !== identity) } });
  await removeFromRoom(found.id, identity);
  if (found.coHostIds.includes(identity)) {
    const updated = await findVisible(found.id, me);
    if (updated) await applyControls(updated.id, controlsOf(updated), moderatorsOf(updated));
  }
  res.status(204).end();
});

/** The meeting for someone who runs it while it is on, or the answer why not. */
async function moderated(req: express.Request, res: express.Response) {
  const found = await findVisible(String(req.params.id), req.user!);
  if (!found) { res.status(404).json({ error: 'Meeting not found.' }); return null; }
  if (!mayModerate(found, req.user!)) { res.status(403).json({ error: 'Only the host or a co-host can do this.' }); return null; }
  if (found.endedAt) { res.status(409).json({ error: 'This meeting has ended.' }); return null; }
  return found;
}

/** How the meeting sounds, for everyone in it, also while it runs. */
meetingsRouter.post('/:id/sound', async (req, res) => {
  const found = await findVisible(String(req.params.id), req.user!);
  if (!found) return res.status(404).json({ error: 'Meeting not found.' });
  if (!mayTune(found, req.user!)) return res.status(403).json({ error: 'Only the host or an admin can change the sound.' });
  if (found.endedAt) return res.status(409).json({ error: 'This meeting has ended.' });
  const parsed = z.object({ voiceBoost: z.boolean().optional(), noiseCancel: z.boolean().optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Check the request.' });
  const saved = await prisma.meeting.update({ where: { id: found.id }, data: parsed.data, include });
  await applyControls(saved.id, controlsOf(saved), moderatorsOf(saved));
  res.json({ controls: controlsOf(saved) });
});

/** Lock, chat, screen sharing and co-hosts. */
meetingsRouter.post('/:id/controls', async (req, res) => {
  const found = await moderated(req, res);
  if (!found) return;
  const parsed = z.object({ locked: z.boolean().optional(), chatOff: z.boolean().optional(), shareOff: z.boolean().optional(), coHost: z.object({ identity: z.string(), on: z.boolean() }).optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Check the request.' });
  const { coHost, ...switches } = parsed.data;
  let coHostIds = found.coHostIds;
  if (coHost) {
    // Only the host (or Super Admin) chooses co-hosts.
    if (!mayRun(found, req.user!)) return res.status(403).json({ error: 'Only the host can choose co-hosts.' });
    if (!found.attendees.some((a) => a.userId === coHost.identity)) return res.status(400).json({ error: 'That person is not in this meeting.' });
    coHostIds = coHost.on ? [...new Set([...coHostIds, coHost.identity])] : coHostIds.filter((id) => id !== coHost.identity);
  }
  const saved = await prisma.meeting.update({ where: { id: found.id }, data: { ...switches, coHostIds }, include });
  await applyControls(saved.id, controlsOf(saved), moderatorsOf(saved));
  res.json({ controls: controlsOf(saved) });
});

/** Adds people to a meeting that is running; they are told and can join straight away. */
meetingsRouter.post('/:id/invite', async (req, res) => {
  const found = await moderated(req, res);
  if (!found) return;
  const ids = z.array(z.string()).min(1).max(100).safeParse(req.body?.userIds);
  if (!ids.success) return res.status(400).json({ error: 'Choose who to add.' });
  if (found.status !== 'approved') return res.status(409).json({ error: 'This meeting is not approved yet.' });
  const there = new Set(found.attendees.map((a) => a.userId));
  const users = await prisma.user.findMany({ where: { id: { in: ids.data.filter((id) => !there.has(id) || found.removedIds.includes(id)) } }, select: { id: true, name: true, role: true, photoUpdatedAt: true } });
  const invited = new Set(users.map((u) => u.id));
  const removedIds = found.removedIds.filter((id) => !invited.has(id));
  const saved = await prisma.$transaction(async (tx) => {
    // A simultaneous removal must never be undone by a stale invite form.
    if (removedIds.length !== found.removedIds.length) {
      const result = await tx.meeting.updateMany({
        where: { id: found.id, endedAt: null, removedIds: { equals: found.removedIds } },
        data: { removedIds },
      });
      if (!result.count) return false;
    }
    await tx.meetingAttendee.createMany({ data: users.map((u) => ({ meetingId: found.id, userId: u.id })), skipDuplicates: true });
    return true;
  });
  if (!saved) return res.status(409).json({ error: 'The guest list changed. Open Add people and try again.' });
  await notify(users.map((u) => u.id), { type: 'meeting', title: 'Join the meeting now', body: found.title, link: `/meetings/${found.id}/room` });
  res.json({ added: users.map((u) => ({ id: u.id, name: u.name, photoVersion: u.photoUpdatedAt?.getTime() ?? null, lead: isMeetingApprover(u.role) })) });
});

/** A chat message sent in the room is also kept here, under the sender's own name. */
meetingsRouter.post('/:id/chat', async (req, res) => {
  const me = req.user!;
  const found = await findVisible(String(req.params.id), me);
  if (!found) return res.status(404).json({ error: 'Meeting not found.' });
  const text = z.string().trim().min(1).max(1000).safeParse(req.body?.text);
  if (!text.success) return res.status(400).json({ error: 'Write something first.' });
  if (found.endedAt || found.removedIds.includes(me.id) || !found.attendees.some((a) => a.userId === me.id)) return res.status(403).json({ error: 'You are not in this meeting.' });
  if (found.chatOff && !mayModerate(found, me)) return res.status(403).json({ error: 'The host turned chat off.' });
  await prisma.meetingMessage.create({ data: { meetingId: found.id, userId: me.id, name: me.name, text: text.data } });
  res.status(204).end();
});

meetingsRouter.get('/:id/chat', async (req, res) => {
  const me = req.user!;
  const found = await findVisible(String(req.params.id), me);
  if (!found || !mayRead(found, me)) return res.status(404).json({ error: 'Meeting not found.' });
  const rows = await prisma.meetingMessage.findMany({ where: { meetingId: found.id }, orderBy: { sentAt: 'asc' }, take: 1000 });
  res.json({ messages: rows.map((r) => ({ id: r.id, userId: r.userId, name: r.name, text: r.text, sentAt: r.sentAt.toISOString() })) });
});

/* The whiteboard is drawn and shared in the room itself; whoever holds the pen saves the page here, so it can be read
   afterwards and comes back if everyone leaves and returns. */
const point = z.tuple([z.number().finite(), z.number().finite()]);
const boardItem = z.object({
  id: z.string().min(1).max(64),
  page: z.number().int().min(0).max(29),
  type: z.enum(['pen', 'erase', 'line', 'arrow', 'rect', 'ellipse', 'text', 'note', 'table', 'image']),
  color: z.string().max(20).optional(),
  width: z.number().min(0).max(200).optional(),
  points: z.array(point).min(1).max(6000),
  text: z.string().max(600).optional(),
  rows: z.number().int().min(1).max(8).optional(),
  cols: z.number().int().min(1).max(8).optional(),
  cells: z.array(z.string().max(200)).max(64).optional(),
  src: z.string().max(600_000).regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/).optional(),
});

meetingsRouter.put('/:id/board/:page', async (req, res) => {
  const me = req.user!;
  const found = await findVisible(String(req.params.id), me);
  if (!found) return res.status(404).json({ error: 'Meeting not found.' });
  const page = z.coerce.number().int().min(0).max(29).safeParse(req.params.page);
  const items = z.array(boardItem).max(3000).safeParse(req.body?.items);
  if (!page.success || !items.success) return res.status(400).json({ error: 'This page could not be saved.' });
  if (found.endedAt || found.removedIds.includes(me.id) || !found.attendees.some((a) => a.userId === me.id)) return res.status(403).json({ error: 'You are not in this meeting.' });
  const key = { meetingId: found.id, page: page.data };
  if (!items.data.length) await prisma.meetingBoard.deleteMany({ where: key });
  else await prisma.meetingBoard.upsert({ where: { meetingId_page: key }, create: { ...key, items: items.data }, update: { items: items.data } });
  res.status(204).end();
});

meetingsRouter.get('/:id/board', async (req, res) => {
  const me = req.user!;
  const found = await findVisible(String(req.params.id), me);
  if (!found || !mayRead(found, me)) return res.status(404).json({ error: 'Meeting not found.' });
  const rows = await prisma.meetingBoard.findMany({ where: { meetingId: found.id }, orderBy: { page: 'asc' } });
  res.json({ pages: rows.map((r) => ({ page: r.page, items: r.items })) });
});

/* Polls. The room is told to look again by the person who changed something; the answers live here. */
meetingsRouter.get('/:id/polls', async (req, res) => {
  const me = req.user!;
  const found = await findVisible(String(req.params.id), me);
  if (!found || !mayRead(found, me)) return res.status(404).json({ error: 'Meeting not found.' });
  const rows = await prisma.meetingPoll.findMany({ where: { meetingId: found.id }, include: { votes: true }, orderBy: { createdAt: 'desc' } });
  res.json({ polls: rows.map((p) => pollView(p, me.id, !!found.endedAt)), canRun: mayPoll(found, me) && !found.endedAt });
});

/** The running meeting this person is invited to, or an answer saying why not. */
async function inMeeting(req: express.Request, res: express.Response) {
  const found = await findVisible(String(req.params.id), req.user!);
  if (!found) { res.status(404).json({ error: 'Meeting not found.' }); return null; }
  if (found.endedAt) { res.status(409).json({ error: 'This meeting has ended.' }); return null; }
  if (found.removedIds.includes(req.user!.id) || !found.attendees.some((a) => a.userId === req.user!.id)) { res.status(403).json({ error: 'You are not in this meeting.' }); return null; }
  return found;
}

meetingsRouter.post('/:id/polls', async (req, res) => {
  const me = req.user!;
  const found = await inMeeting(req, res);
  if (!found) return;
  if (!mayPoll(found, me)) return res.status(403).json({ error: 'Only the host, an Admin or the Super Admin can start a poll.' });
  const parsed = z.object({ question: z.string().trim().min(2).max(200), options: z.array(z.string().trim().min(1).max(80)).min(2).max(6) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Write a question and at least two answers.' });
  if (found._count.polls >= 30) return res.status(400).json({ error: 'This meeting has enough polls.' });
  await prisma.meetingPoll.create({ data: { ...parsed.data, meetingId: found.id, createdById: me.id, createdName: me.name } });
  res.status(204).end();
});

meetingsRouter.post('/:id/polls/:pollId/vote', async (req, res) => {
  const me = req.user!;
  const found = await inMeeting(req, res);
  if (!found) return;
  const poll = await prisma.meetingPoll.findFirst({ where: { id: String(req.params.pollId), meetingId: found.id } });
  if (!poll) return res.status(404).json({ error: 'Poll not found.' });
  if (poll.closedAt) return res.status(409).json({ error: 'This poll has ended.' });
  const option = z.number().int().min(0).max(poll.options.length - 1).safeParse(req.body?.option);
  if (!option.success) return res.status(400).json({ error: 'Choose one of the answers.' });
  const key = { pollId: poll.id, userId: me.id };
  await prisma.meetingPollVote.upsert({ where: { pollId_userId: key }, create: { ...key, option: option.data }, update: { option: option.data } });
  res.status(204).end();
});

meetingsRouter.post('/:id/polls/:pollId/close', async (req, res) => {
  const found = await inMeeting(req, res);
  if (!found) return;
  if (!mayPoll(found, req.user!)) return res.status(403).json({ error: 'Only the host, an Admin or the Super Admin can end a poll.' });
  await prisma.meetingPoll.updateMany({ where: { id: String(req.params.pollId), meetingId: found.id, closedAt: null }, data: { closedAt: new Date() } });
  res.status(204).end();
});

meetingsRouter.get('/:id/recordings/:recordingId', async (req, res) => {
  const me = req.user!;
  const found = await findVisible(String(req.params.id), me);
  const recording = found?.recordings.find((r) => r.id === req.params.recordingId);
  if (!found || !recording || !mayHear(found, me)) return res.status(404).json({ error: 'Recording not found.' });
  const data = recording.key ? await getBlob(recording.key) : null;
  if (!data) return res.status(404).json({ error: 'This recording is not ready.' });
  res.set({ 'Content-Type': 'audio/mp4', 'Cache-Control': 'private, no-store' }).send(data);
});

meetingsRouter.delete('/:id', async (req, res) => {
  const me = req.user!;
  const found = await findVisible(String(req.params.id), me);
  if (!found) return res.status(404).json({ error: 'Meeting not found.' });
  if (!mayChange(found, me)) return res.status(403).json({ error: 'This meeting is already approved. Ask a manager to cancel it.' });
  if (!mayDelete(found, me)) return res.status(403).json({ error: 'This meeting has a recording. Only its organiser or the Super Admin can delete it.' });
  if (!found.link && roomsOn) await closeRoom(found.id);
  await prisma.meeting.delete({ where: { id: found.id } });
  await deleteBlobs(found.recordings.flatMap((r) => (r.key ? [r.key] : [])));
  if (found.status === 'approved' && found.startsAt.getTime() > Date.now()) await tell(found.attendees.map((a) => a.userId), me.id, 'Meeting cancelled', `${found.title} · ${when(found.startsAt)}`);
  res.status(204).end();
});

meetingsRouter.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (!(err instanceof RoomControlError)) return next(err);
  console.error('Meeting control failed', err.cause);
  res.status(502).json({ error: err.message });
});
