import express, { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { requireAuth } from '../auth';
import { prisma } from '../db';
import { notify, notifyEveryone } from '../notify';
import { isManagerRole } from '../roles';

/* Daily updates: what each person did and plans to do, with optional pictures. Everyone writes their own,
   one per day. Every update is visible to everyone in the company. An update may be pictures only. */

export const updatesRouter = Router();
updatesRouter.use(requireAuth);

const PAGE = 60;
const BACKFILL_DAYS = 1;
const DAY_MS = 86400000;
const MAX_IMAGES = 6;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
/** Only pictures a browser shows as a picture; nothing it would run as a page (SVG, HTML). */
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
/** The emojis people can react with. */
export const REACTIONS = ['👍', '❤️', '🎉', '👏', '🔥', '😮'];
const MAX_COMMENT = 1000;

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a valid date.');
const toDate = (s: string) => new Date(`${s}T00:00:00.000Z`);
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

const text = (max: number) =>
  z.string().transform((s) => s.trim()).pipe(z.string().max(max, `Keep it under ${max} characters.`));
const bodySchema = z.object({
  done: text(4000).optional().default(''),
  plan: text(4000).optional().default(''),
  blockers: text(2000).optional().default(''),
  /** The pictures are uploaded right after this call, so an update with no text is fine when this is true. */
  hasImages: z.boolean().optional().default(false),
});

const INCLUDE = {
  user: { select: { id: true, name: true, role: true, photoUpdatedAt: true } },
  images: { select: { id: true, contentType: true }, orderBy: { createdAt: 'asc' } },
  reactions: { orderBy: { createdAt: 'asc' as const }, select: { emoji: true, userId: true, user: { select: { name: true } } } },
  _count: { select: { comments: true } },
} satisfies Prisma.DailyUpdateInclude;
type Row = Prisma.DailyUpdateGetPayload<{ include: typeof INCLUDE }>;

/** Reactions as one entry per emoji with how many people chose it and whether the viewer did. */
const reactionSummary = (rows: { emoji: string; userId: string; user: { name: string } }[], viewerId: string) =>
  REACTIONS.map((emoji) => {
    const mine = rows.filter((r) => r.emoji === emoji);
    return { emoji, count: mine.length, mine: mine.some((r) => r.userId === viewerId), by: mine.map((r) => (r.userId === viewerId ? 'You' : r.user.name)) };
  }).filter((r) => r.count > 0);

const dto = (u: Row, viewerId: string) => ({
  id: u.id,
  date: isoDay(u.date),
  done: u.done,
  plan: u.plan ?? '',
  blockers: u.blockers ?? '',
  images: u.images.map((i) => ({ id: i.id, contentType: i.contentType })),
  reactions: reactionSummary(u.reactions, viewerId),
  commentCount: u._count.comments,
  updatedAt: u.updatedAt.toISOString(),
  person: { id: u.user.id, name: u.user.name, role: u.user.role, photoVersion: u.user.photoUpdatedAt ? u.user.photoUpdatedAt.getTime() : null },
});

/** Returns an error message when the day is not one the person may write for. */
function dayProblem(day: Date): string | null {
  const today = toDate(isoDay(new Date()));
  // One day of slack, so a time zone ahead of the server's is not refused.
  if (day.getTime() > today.getTime() + DAY_MS) return 'You cannot write an update for a future day.';
  if (day.getTime() < today.getTime() - (BACKFILL_DAYS + 1) * DAY_MS) return 'You can only write an update for today or yesterday.';
  return null;
}

const LOCKED = 'An update can only be changed on the day it was written.';
/** An update stays editable only on its own day; after that it is fixed. */
const isLocked = (day: Date) => day.getTime() < toDate(isoDay(new Date())).getTime();

/** Latest first. `before` (a date) continues from the oldest day of the previous page; days are never split. */
updatesRouter.get('/', async (req, res) => {
  const q = z.object({ before: dateStr.optional(), userId: z.string().uuid().optional() }).safeParse(req.query);
  if (!q.success) return res.status(400).json({ error: 'Could not read that request.' });

  const where: Prisma.DailyUpdateWhereInput = {
    ...(q.data.before ? { date: { lt: toDate(q.data.before) } } : {}),
    ...(q.data.userId ? { userId: q.data.userId } : {}),
  };
  const rows = await prisma.dailyUpdate.findMany({
    where,
    include: INCLUDE,
    orderBy: [{ date: 'desc' }, { updatedAt: 'desc' }],
    take: PAGE + 1,
  });
  if (rows.length <= PAGE) return res.json({ updates: rows.map((r) => dto(r, req.user!.id)), next: null });

  // More exist. Cut at a day boundary so the next page starts on a whole day.
  const lastDay = isoDay(rows[PAGE - 1].date);
  const whole = rows.slice(0, PAGE).filter((r) => isoDay(r.date) !== lastDay);
  if (whole.length === 0) return res.json({ updates: rows.slice(0, PAGE).map((r) => dto(r, req.user!.id)), next: lastDay });
  res.json({ updates: whole.map((r) => dto(r, req.user!.id)), next: isoDay(whole[whole.length - 1].date) });
});

/** One picture of an update. */
updatesRouter.get('/images/:id', async (req, res) => {
  const id = z.string().uuid().safeParse(req.params.id);
  if (!id.success) return res.status(404).json({ error: 'Not found.' });
  const img = await prisma.updateImage.findUnique({ where: { id: id.data } });
  if (!img) return res.status(404).json({ error: 'Not found.' });
  res.setHeader('Content-Type', img.contentType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.end(Buffer.from(img.data));
});

/** Removes one picture from the signed-in person's own update. An update left with nothing in it is removed too. */
updatesRouter.delete('/images/:id', async (req, res) => {
  const id = z.string().uuid().safeParse(req.params.id);
  if (!id.success) return res.status(404).json({ error: 'Not found.' });
  const img = await prisma.updateImage.findUnique({ where: { id: id.data }, include: { update: true } });
  if (!img || img.update.userId !== req.user!.id) return res.status(404).json({ error: 'Not found.' });
  if (isLocked(img.update.date)) return res.status(403).json({ error: LOCKED });
  await prisma.updateImage.delete({ where: { id: img.id } });
  const left = await prisma.updateImage.count({ where: { updateId: img.updateId } });
  if (left === 0 && !img.update.done && !img.update.plan && !img.update.blockers) {
    await prisma.dailyUpdate.delete({ where: { id: img.updateId } });
  }
  res.status(204).end();
});

/** Writes (or rewrites) the signed-in person's update for a day. */
updatesRouter.put('/:date', async (req, res) => {
  const me = req.user!;
  const d = dateStr.safeParse(req.params.date);
  if (!d.success) return res.status(400).json({ error: d.error.issues[0].message });
  const b = bodySchema.safeParse(req.body);
  if (!b.success) return res.status(400).json({ error: b.error.issues[0].message });

  const day = toDate(d.data);
  const problem = dayProblem(day);
  if (problem) return res.status(400).json({ error: problem });

  const existing = await prisma.dailyUpdate.findUnique({ where: { userId_date: { userId: me.id, date: day } }, include: { _count: { select: { images: true } } } });
  if (existing && isLocked(day)) return res.status(403).json({ error: LOCKED });
  const hasPictures = b.data.hasImages || (existing?._count.images ?? 0) > 0;
  if (!b.data.done && !b.data.plan && !b.data.blockers && !hasPictures) return res.status(400).json({ error: 'Write something or add a picture.' });

  const data = { done: b.data.done, plan: b.data.plan || null, blockers: b.data.blockers || null };
  const row = await prisma.dailyUpdate.upsert({
    where: { userId_date: { userId: me.id, date: day } },
    create: { userId: me.id, date: day, ...data },
    update: data,
    include: INCLUDE,
  });
  // Tell the team when someone posts a day's update for the first time (not on every edit).
  if (!existing) {
    void notifyEveryone({ type: 'update_posted', title: `${me.name} posted an update`, body: (b.data.done || b.data.plan || b.data.blockers || '').slice(0, 120) || undefined, link: '/updates' }, me.id);
  }
  res.json({ update: dto(row, me.id) });
});

const rawImage = express.raw({ type: (req) => IMAGE_TYPES.has((req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()), limit: MAX_IMAGE_BYTES });

/** Adds a picture (the request body is the picture itself) to the signed-in person's update for a day. */
updatesRouter.put('/:date/images', (req, res, next) => {
  // A bigger body than allowed is answered in plain words instead of the generic 413.
  rawImage(req, res, (err) => {
    if (err && (err as { status?: number }).status === 413) return res.status(413).json({ error: 'That picture is too large (8 MB at most).' });
    next(err);
  });
}, async (req, res) => {
  const d = dateStr.safeParse(req.params.date);
  if (!d.success) return res.status(400).json({ error: d.error.issues[0].message });
  const type = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (!IMAGE_TYPES.has(type) || !Buffer.isBuffer(req.body) || req.body.length === 0) {
    return res.status(400).json({ error: 'Pictures must be JPG, PNG, WebP or GIF.' });
  }
  const day = toDate(d.data);
  const problem = dayProblem(day);
  if (problem) return res.status(400).json({ error: problem });

  const update = await prisma.dailyUpdate.findUnique({ where: { userId_date: { userId: req.user!.id, date: day } }, include: { _count: { select: { images: true } } } });
  if (!update) return res.status(404).json({ error: 'Post the update first.' });
  if (isLocked(day)) return res.status(403).json({ error: LOCKED });
  if (update._count.images >= MAX_IMAGES) return res.status(400).json({ error: `You can add up to ${MAX_IMAGES} pictures.` });

  const img = await prisma.updateImage.create({
    data: { updateId: update.id, contentType: type, size: req.body.length, data: new Uint8Array(req.body) },
    select: { id: true, contentType: true },
  });
  await prisma.dailyUpdate.update({ where: { id: update.id }, data: { updatedAt: new Date() } });
  res.json({ image: img });
});

/** Removes the signed-in person's own update for a day, pictures included. */
updatesRouter.delete('/:date', async (req, res) => {
  const d = dateStr.safeParse(req.params.date);
  if (!d.success) return res.status(400).json({ error: d.error.issues[0].message });
  if (isLocked(toDate(d.data))) return res.status(403).json({ error: LOCKED });
  await prisma.dailyUpdate.deleteMany({ where: { userId: req.user!.id, date: toDate(d.data) } });
  res.status(204).end();
});

const commentSelect = { id: true, body: true, createdAt: true, user: { select: { id: true, name: true, role: true, photoUpdatedAt: true } } } as const;
type CommentRow = Prisma.UpdateCommentGetPayload<{ select: typeof commentSelect }>;
const commentDto = (c: CommentRow) => ({
  id: c.id,
  body: c.body,
  createdAt: c.createdAt.toISOString(),
  person: { id: c.user.id, name: c.user.name, role: c.user.role, photoVersion: c.user.photoUpdatedAt ? c.user.photoUpdatedAt.getTime() : null },
});

const idParam = z.string().uuid();

/** Puts your emoji on an update (replacing an earlier one), or takes it back when it is the same. Returns the new summary. */
updatesRouter.post('/:id/reactions', async (req, res) => {
  const me = req.user!;
  const id = idParam.safeParse(req.params.id);
  const body = z.object({ emoji: z.string() }).safeParse(req.body);
  if (!id.success || !body.success || !REACTIONS.includes(body.data.emoji)) return res.status(400).json({ error: 'Could not read that request.' });
  const update = await prisma.dailyUpdate.findUnique({ where: { id: id.data }, select: { id: true } });
  if (!update) return res.status(404).json({ error: 'Not found.' });

  // One emoji per person: picking another one replaces it, picking the same one takes it back.
  const had = await prisma.updateReaction.findUnique({ where: { updateId_userId_emoji: { updateId: id.data, userId: me.id, emoji: body.data.emoji } } });
  await prisma.$transaction([
    prisma.updateReaction.deleteMany({ where: { updateId: id.data, userId: me.id } }),
    ...(had ? [] : [prisma.updateReaction.create({ data: { updateId: id.data, userId: me.id, emoji: body.data.emoji } })]),
  ]);

  const rows = await prisma.updateReaction.findMany({ where: { updateId: id.data }, orderBy: { createdAt: 'asc' }, select: { emoji: true, userId: true, user: { select: { name: true } } } });
  res.json({ reactions: reactionSummary(rows, me.id) });
});

updatesRouter.get('/:id/comments', async (req, res) => {
  const id = idParam.safeParse(req.params.id);
  if (!id.success) return res.status(404).json({ error: 'Not found.' });
  const rows = await prisma.updateComment.findMany({ where: { updateId: id.data }, select: commentSelect, orderBy: { createdAt: 'asc' }, take: 200 });
  res.json({ comments: rows.map(commentDto) });
});

updatesRouter.post('/:id/comments', async (req, res) => {
  const me = req.user!;
  const id = idParam.safeParse(req.params.id);
  const body = z.object({ body: text(MAX_COMMENT).pipe(z.string().min(1, 'Write a comment first.')) }).safeParse(req.body);
  if (!id.success) return res.status(404).json({ error: 'Not found.' });
  if (!body.success) return res.status(400).json({ error: body.error.issues[0].message });
  const update = await prisma.dailyUpdate.findUnique({ where: { id: id.data }, select: { id: true, userId: true } });
  if (!update) return res.status(404).json({ error: 'Not found.' });

  const row = await prisma.updateComment.create({ data: { updateId: update.id, userId: me.id, body: body.data.body }, select: commentSelect });
  if (update.userId !== me.id) {
    await notify([update.userId], { type: 'update_comment', title: `${me.name} commented on your update`, body: body.data.body.slice(0, 120), link: '/updates' });
  }
  res.json({ comment: commentDto(row) });
});

/** The author deletes their own comment; a Founder, Co-Founder or Admin may delete any. */
updatesRouter.delete('/comments/:id', async (req, res) => {
  const me = req.user!;
  const id = idParam.safeParse(req.params.id);
  if (!id.success) return res.status(404).json({ error: 'Not found.' });
  const c = await prisma.updateComment.findUnique({ where: { id: id.data } });
  if (!c || (c.userId !== me.id && !isManagerRole(me.role))) return res.status(404).json({ error: 'Not found.' });
  await prisma.updateComment.delete({ where: { id: c.id } });
  res.status(204).end();
});
