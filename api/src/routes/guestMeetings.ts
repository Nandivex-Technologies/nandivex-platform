import { createHash } from 'node:crypto';
import express, { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AccessToken } from 'livekit-server-sdk';
import { z } from 'zod';
import { boardItem } from '../boardItem';
import { config } from '../config';
import { prisma } from '../db';
import { CAMERA_AND_MIC, recordingOn, roomName, roomsOn } from '../meetingRoom';
import { pollView, entryDenied } from '../meetingRules';
import { isSuperAdmin } from '../roles';

/* People from outside the company, who have no account. The meeting's guest link is all they need; it works only while
   that meeting is on. A guest may talk, show video, chat, vote and use the whiteboard, and can reach nothing else in the portal. */
export const guestMeetingsRouter = Router();
guestMeetingsRouter.use(rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please wait a moment and try again.' } }));

// `key` is the link's; `secret` is made by the guest's browser and keeps them the same person after a refresh.
const ticket = z.object({ key: z.string().min(10).max(80), secret: z.string().uuid() });

/** The meeting the link belongs to and who this guest is, or null after answering why not. */
async function guestOf(req: express.Request, res: express.Response) {
  const parsed = ticket.safeParse(req.body);
  const found = parsed.success ? await prisma.meeting.findFirst({
    where: { id: String(req.params.id), guestKey: parsed.data.key },
    include: { attendees: { include: { user: { select: { role: true } } } } },
  }) : null;
  if (!parsed.success || !found) { res.status(404).json({ error: 'This link does not work any more. Ask the host for a new one.' }); return null; }
  const identity = `guest-${createHash('sha256').update(`${found.id}:${parsed.data.secret}`).digest('hex').slice(0, 24)}`;
  return { found, identity };
}
type Guest = NonNullable<Awaited<ReturnType<typeof guestOf>>>;

// guestOf has already matched the current key against this meeting.
function problem({ found: m }: Guest) {
  if (!roomsOn || m.link) return 'This meeting is held in an outside app.';
  return entryDenied(m, true, m.startsAt);
}

guestMeetingsRouter.post('/:id', async (req, res) => {
  const guest = await guestOf(req, res);
  if (!guest) return;
  const { found } = guest;
  res.json({ title: found.title, startsAt: found.startsAt.toISOString(), by: found.createdByName, recorded: recordingOn, problem: problem(guest) });
});

guestMeetingsRouter.post('/:id/join', async (req, res) => {
  const guest = await guestOf(req, res);
  if (!guest) return;
  const why = problem(guest);
  if (why) return res.status(403).json({ error: why });
  const name = z.string().transform((s) => s.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()).pipe(z.string().min(2).max(40)).safeParse(req.body?.name);
  if (!name.success) return res.status(400).json({ error: 'Write your name, 2 to 40 letters.' });
  const { found, identity } = guest;
  const pass = new AccessToken(config.LIVEKIT_API_KEY, config.LIVEKIT_API_SECRET, { identity, name: `${name.data} (Guest)`, ttl: '10m' });
  pass.addGrant({ roomJoin: true, room: roomName(found.id), ...(found.shareOff ? { canPublishSources: CAMERA_AND_MIC } : {}) });
  // The list of people invited stays inside the company.
  res.json({
    url: config.LIVEKIT_URL, token: await pass.toJwt(), title: found.title, startsAt: found.startsAt.toISOString(), hostId: found.createdById, canEnd: false,
    controls: { chatOff: found.chatOff, shareOff: found.shareOff, coHosts: found.coHostIds, voiceBoost: found.voiceBoost, noiseCancel: found.noiseCancel }, recorded: recordingOn, attendees: [],
  });
});

/** Chat, votes and the whiteboard are open only from a guest who has been in the room. */
async function insideRoom(req: express.Request, res: express.Response) {
  const guest = await guestOf(req, res);
  if (!guest) return null;
  const why = problem(guest);
  const visit = why ? null : await prisma.meetingVisit.findFirst({ where: { meetingId: guest.found.id, userId: guest.identity }, orderBy: { joinedAt: 'desc' } });
  if (!visit) { res.status(403).json({ error: why ?? 'You are not in this meeting yet. Try again.' }); return null; }
  return { ...guest, name: visit.name };
}

guestMeetingsRouter.post('/:id/chat', async (req, res) => {
  const guest = await insideRoom(req, res);
  if (!guest) return;
  const text = z.string().trim().min(1).max(1000).safeParse(req.body?.text);
  if (!text.success) return res.status(400).json({ error: 'Write something first.' });
  const moderators = guest.found.attendees.filter((a) => isSuperAdmin(a.user.role)).map((a) => a.userId);
  if (guest.found.chatOff && !moderators.includes(guest.identity)) return res.status(403).json({ error: 'The host turned chat off.' });
  await prisma.meetingMessage.create({ data: { meetingId: guest.found.id, userId: guest.identity, name: guest.name, text: text.data } });
  res.status(204).end();
});

guestMeetingsRouter.post('/:id/board', async (req, res) => {
  const guest = await insideRoom(req, res);
  if (!guest) return;
  const rows = await prisma.meetingBoard.findMany({ where: { meetingId: guest.found.id }, orderBy: { page: 'asc' } });
  res.json({ pages: rows.map((r) => ({ page: r.page, items: r.items })) });
});

guestMeetingsRouter.post('/:id/board/:page', async (req, res) => {
  const guest = await insideRoom(req, res);
  if (!guest) return;
  const page = z.coerce.number().int().min(0).max(29).safeParse(req.params.page);
  const items = z.array(boardItem).max(3000).safeParse(req.body?.items);
  if (!page.success || !items.success) return res.status(400).json({ error: 'This page could not be saved.' });
  const key = { meetingId: guest.found.id, page: page.data };
  if (!items.data.length) await prisma.meetingBoard.deleteMany({ where: key });
  else await prisma.meetingBoard.upsert({ where: { meetingId_page: key }, create: { ...key, items: items.data }, update: { items: items.data } });
  res.status(204).end();
});

guestMeetingsRouter.post('/:id/polls', async (req, res) => {
  const guest = await guestOf(req, res);
  if (!guest) return;
  const why = problem(guest);
  if (why) return res.status(403).json({ error: why });
  const rows = await prisma.meetingPoll.findMany({ where: { meetingId: guest.found.id }, include: { votes: true }, orderBy: { createdAt: 'desc' } });
  res.json({ polls: rows.map((p) => pollView(p, guest.identity, false)), canRun: false });
});

guestMeetingsRouter.post('/:id/polls/:pollId/vote', async (req, res) => {
  const guest = await insideRoom(req, res);
  if (!guest) return;
  const poll = await prisma.meetingPoll.findFirst({ where: { id: String(req.params.pollId), meetingId: guest.found.id } });
  if (!poll) return res.status(404).json({ error: 'Poll not found.' });
  if (poll.closedAt) return res.status(409).json({ error: 'This poll has ended.' });
  const option = z.number().int().min(0).max(poll.options.length - 1).safeParse(req.body?.option);
  if (!option.success) return res.status(400).json({ error: 'Choose one of the answers.' });
  const key = { pollId: poll.id, userId: guest.identity };
  await prisma.meetingPollVote.upsert({ where: { pollId_userId: key }, create: { ...key, option: option.data }, update: { option: option.data } });
  res.status(204).end();
});
