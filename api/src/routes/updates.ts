import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { requireAuth } from '../auth';
import { prisma } from '../db';
import { notify, notifyManagers } from '../notify';
import { isManagerRole } from '../roles';

/* Daily updates: a work report. Each person writes one per day, as a list of work items (what, status) plus what is next and any blockers. A person sees their own; Founders, Co-Founders and Admins see
   everyone's, review them, and see who has not posted. */

export const updatesRouter = Router();
updatesRouter.use(requireAuth);

const DAY_MS = 86400000;
const BACKFILL_DAYS = 1;
const MAX_RANGE_DAYS = 62;
const MAX_ITEMS = 20;

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a valid date.');
const toDate = (s: string) => new Date(`${s}T00:00:00.000Z`);
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const isWeekday = (d: Date) => d.getUTCDay() !== 0 && d.getUTCDay() !== 6;

const text = (max: number) =>
  z.string().transform((s) => s.trim()).pipe(z.string().max(max, `Keep it under ${max} characters.`));

const itemSchema = z.object({
  title: text(500).pipe(z.string().min(1, 'Describe each piece of work.')),
  status: z.enum(['DONE', 'IN_PROGRESS', 'BLOCKED']).default('DONE'),
});
const bodySchema = z.object({
  items: z.array(itemSchema).min(1, 'Add at least one piece of work.').max(MAX_ITEMS, `Add up to ${MAX_ITEMS} items.`),
  plan: text(2000).optional().default(''),
  blockers: text(2000).optional().default(''),
});

const INCLUDE = {
  user: { select: { id: true, name: true, role: true, photoUpdatedAt: true } },
  reviewedBy: { select: { id: true, name: true } },
  items: { orderBy: { position: 'asc' as const } },
} satisfies Prisma.DailyUpdateInclude;
type Row = Prisma.DailyUpdateGetPayload<{ include: typeof INCLUDE }>;

const dto = (u: Row) => ({
  id: u.id,
  date: isoDay(u.date),
  items: u.items.map((i) => ({ id: i.id, title: i.title, status: i.status })),
  plan: u.plan ?? '',
  blockers: u.blockers ?? '',
  blocked: u.items.some((i) => i.status === 'BLOCKED') || !!u.blockers,
  review: u.reviewedAt && u.reviewedBy ? { by: { id: u.reviewedBy.id, name: u.reviewedBy.name }, at: u.reviewedAt.toISOString(), note: u.reviewNote ?? '' } : null,
  updatedAt: u.updatedAt.toISOString(),
  person: { id: u.user.id, name: u.user.name, role: u.user.role, photoVersion: u.user.photoUpdatedAt ? u.user.photoUpdatedAt.getTime() : null },
});

/** The date and minute of the day right now in India, which is when the posting window is measured. */
function istNow() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}
const shiftDay = (s: string, days: number) => isoDay(new Date(toDate(s).getTime() + days * DAY_MS));
const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const clock = (hhmm: string) => { const h = Number(hhmm.slice(0, 2)); return `${h % 12 || 12}:${hhmm.slice(3, 5)} ${h < 12 ? 'AM' : 'PM'}`; };

async function getSettings() {
  const s = await prisma.updateSettings.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
  return { enabled: s.windowEnabled, opensAt: s.opensAt, closesAt: s.closesAt, teamVisible: s.teamVisible };
}
type Settings = Awaited<ReturnType<typeof getSettings>>;

/** Where "now" sits against the posting window: open, before it opens, after it closes, or no window at all. */
function windowState(s: Settings): 'off' | 'open' | 'before' | 'after' {
  if (!s.enabled) return 'off';
  const m = istNow().minutes;
  return m < toMin(s.opensAt) ? 'before' : m >= toMin(s.closesAt) ? 'after' : 'open';
}

/** Returns an error message when updates cannot be written right now. */
function windowProblem(s: Settings): string | null {
  return windowState(s) === 'open' || !s.enabled ? null : `Daily updates can be posted between ${clock(s.opensAt)} and ${clock(s.closesAt)} (India time).`;
}

/** Returns an error message when the day is not one the person may write for. With a posting window only today counts. */
function dayProblem(date: string, s: Settings): string | null {
  const today = istNow().date;
  // One day of slack, so a time zone ahead of the server's is not refused.
  if (date > shiftDay(today, 1)) return 'You cannot write an update for a future day.';
  if (s.enabled) return date < today ? 'Updates can only be posted for today.' : null;
  if (date < shiftDay(today, -BACKFILL_DAYS)) return 'You can only write an update for today or yesterday.';
  return null;
}

const LOCKED = 'An update can only be changed on the day it was written.';
/** An update stays editable only on its own day; after that it is fixed. */
const isLocked = (date: string) => date < istNow().date;

const rangeSchema = z.object({ from: dateStr, to: dateStr }).superRefine((r, ctx) => {
  const span = (toDate(r.to).getTime() - toDate(r.from).getTime()) / DAY_MS;
  if (span < 0 || span > MAX_RANGE_DAYS) ctx.addIssue({ code: 'custom', message: `Pick a range of up to ${MAX_RANGE_DAYS} days.` });
});

/** Updates in a date range, newest first. A person gets their own (or everyone's when the team can see reports); a manager gets everyone's or one person's. */
updatesRouter.get('/', async (req, res) => {
  const me = req.user!;
  const q = rangeSchema.safeParse(req.query);
  const who = z.string().uuid().optional().safeParse(req.query.userId);
  if (!q.success || !who.success) return res.status(400).json({ error: q.success ? 'Could not read that request.' : q.error.issues[0].message });

  // Employees only see their own, unless a manager has opened reports up to the whole team.
  const canSeeOthers = isManagerRole(me.role) || (await getSettings()).teamVisible;
  const userId = canSeeOthers ? who.data : me.id;
  const rows = await prisma.dailyUpdate.findMany({
    where: { date: { gte: toDate(q.data.from), lte: toDate(q.data.to) }, ...(userId ? { userId } : {}) },
    include: INCLUDE,
    orderBy: [{ date: 'desc' }, { user: { name: 'asc' } }],
  });
  res.json({ updates: rows.map(dto) });
});

/** The posting window and whether it is open right now. */
updatesRouter.get('/settings', async (_req, res) => {
  const s = await getSettings();
  res.json({ ...s, state: windowState(s), today: istNow().date });
});

const clockStr = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Pick a valid time.');
/** A manager sets (or turns off) the posting window. */
updatesRouter.put('/settings', async (req, res) => {
  if (!isManagerRole(req.user!.role)) return res.status(403).json({ error: 'Only a Founder, Co-Founder or Admin can change the posting window.' });
  const b = z.object({ enabled: z.boolean(), opensAt: clockStr, closesAt: clockStr, teamVisible: z.boolean() }).safeParse(req.body);
  if (!b.success) return res.status(400).json({ error: b.error.issues[0].message });
  if (toMin(b.data.closesAt) <= toMin(b.data.opensAt)) return res.status(400).json({ error: 'The closing time must be after the opening time.' });
  await prisma.updateSettings.upsert({
    where: { id: 1 },
    create: { id: 1, windowEnabled: b.data.enabled, opensAt: b.data.opensAt, closesAt: b.data.closesAt, teamVisible: b.data.teamVisible },
    update: { windowEnabled: b.data.enabled, opensAt: b.data.opensAt, closesAt: b.data.closesAt, teamVisible: b.data.teamVisible },
  });
  const s = await getSettings();
  res.json({ ...s, state: windowState(s), today: istNow().date });
});

/** Everyone who should have posted on a weekday of the range, and did not. Created accounts count from their first day. */
async function weekdayGaps(from: string, to: string, today: string) {
  const users = await prisma.user.findMany({ select: { id: true, name: true, role: true, photoUpdatedAt: true, createdAt: true }, orderBy: { name: 'asc' } });
  const posted = await prisma.dailyUpdate.findMany({
    where: { date: { gte: toDate(from), lte: toDate(to) } },
    select: { userId: true, date: true },
  });
  const have = new Set(posted.map((p) => `${p.userId}|${isoDay(p.date)}`));
  const days: string[] = [];
  for (let t = toDate(from).getTime(); t <= toDate(to).getTime(); t += DAY_MS) {
    const d = new Date(t);
    if (isWeekday(d)) days.push(isoDay(d));
  }
  const gaps = users.map((u) => {
    const joined = isoDay(u.createdAt);
    // Past days count as missed. Today only counts as "not yet", and is reported separately.
    const missing = days.filter((d) => d < today && d >= joined && !have.has(`${u.id}|${d}`));
    const pendingToday = days.includes(today) && today >= joined && !have.has(`${u.id}|${today}`);
    return { user: u, missing, pendingToday };
  });
  return { gaps, have };
}

/** Manager report: per person blockers and missed days, plus company totals. */
updatesRouter.get('/report', async (req, res) => {
  if (!isManagerRole(req.user!.role)) return res.status(403).json({ error: 'Only a Founder, Co-Founder or Admin can see the team report.' });
  const q = rangeSchema.safeParse(req.query);
  const today = dateStr.safeParse(req.query.today);
  if (!q.success || !today.success) return res.status(400).json({ error: q.success ? 'Could not read that request.' : q.error.issues[0].message });

  const rows = await prisma.dailyUpdate.findMany({
    where: { date: { gte: toDate(q.data.from), lte: toDate(q.data.to) } },
    include: INCLUDE,
  });
  const { gaps } = await weekdayGaps(q.data.from, q.data.to, today.data);

  const people = gaps.map(({ user, missing, pendingToday }) => {
    const mine = rows.filter((r) => r.userId === user.id);
    return {
      id: user.id,
      name: user.name,
      role: user.role,
      photoVersion: user.photoUpdatedAt ? user.photoUpdatedAt.getTime() : null,
      submitted: mine.length,
      blocked: mine.filter((r) => dto(r).blocked).length,
      awaitingReview: mine.filter((r) => !r.reviewedAt && r.userId !== req.user!.id).length,
      missing,
      pendingToday,
      postedToday: mine.some((r) => isoDay(r.date) === today.data),
    };
  });

  res.json({
    people,
    totals: {
      blocked: people.reduce((n, p) => n + p.blocked, 0),
      awaitingReview: people.reduce((n, p) => n + p.awaitingReview, 0),
      pendingToday: people.filter((p) => p.pendingToday).length,
      postedToday: people.filter((p) => p.postedToday).length,
      missedDays: people.reduce((n, p) => n + p.missing.length, 0),
      people: people.length,
    },
  });
});

/** Reminds people who have not posted for a day (everyone missing, or just the listed people). */
updatesRouter.post('/remind', async (req, res) => {
  if (!isManagerRole(req.user!.role)) return res.status(403).json({ error: 'Only a Founder, Co-Founder or Admin can send reminders.' });
  const b = z.object({ date: dateStr, userIds: z.array(z.string().uuid()).max(500).optional() }).safeParse(req.body);
  if (!b.success) return res.status(400).json({ error: 'Could not read that request.' });

  const { gaps } = await weekdayGaps(b.data.date, b.data.date, '9999-12-31');
  // On a weekend there is nothing to post; weekdayGaps then has no day and nobody is missing.
  const missing = gaps.filter((g) => g.missing.includes(b.data.date) && (!b.data.userIds || b.data.userIds.includes(g.user.id))).map((g) => g.user.id);
  const label = toDate(b.data.date).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });
  await notify(missing, { type: 'update_reminder', title: 'Please post your daily update', body: `Your update for ${label} is missing.`, link: '/updates' });
  res.json({ sent: missing.length });
});

/** Writes (or rewrites) the signed-in person's update for a day. Changing it clears an earlier review. */
updatesRouter.put('/:date', async (req, res) => {
  const me = req.user!;
  const d = dateStr.safeParse(req.params.date);
  if (!d.success) return res.status(400).json({ error: d.error.issues[0].message });
  const b = bodySchema.safeParse(req.body);
  if (!b.success) return res.status(400).json({ error: b.error.issues[0].message });

  const settings = await getSettings();
  const closed = windowProblem(settings);
  if (closed) return res.status(403).json({ error: closed });
  const day = toDate(d.data);
  const problem = dayProblem(d.data, settings);
  if (problem) return res.status(400).json({ error: problem });

  const existing = await prisma.dailyUpdate.findUnique({ where: { userId_date: { userId: me.id, date: day } }, include: { items: { select: { status: true } } } });
  if (existing && isLocked(d.data)) return res.status(403).json({ error: LOCKED });

  const data = { plan: b.data.plan || null, blockers: b.data.blockers || null, reviewedById: null, reviewedAt: null, reviewNote: null };
  const items = b.data.items.map((i, position) => ({ title: i.title, status: i.status, position }));
  const row = await prisma.$transaction(async (tx) => {
    const u = await tx.dailyUpdate.upsert({
      where: { userId_date: { userId: me.id, date: day } },
      create: { userId: me.id, date: day, ...data },
      update: data,
      select: { id: true },
    });
    await tx.updateItem.deleteMany({ where: { updateId: u.id } });
    await tx.updateItem.createMany({ data: items.map((i) => ({ ...i, updateId: u.id })) });
    return tx.dailyUpdate.findUniqueOrThrow({ where: { id: u.id }, include: INCLUDE });
  });

  // Managers hear about a new report (or a changed one that had been reviewed) so it can be reviewed, and about a new blocker.
  const wasBlocked = !!existing && (existing.items.some((i) => i.status === 'BLOCKED') || !!existing.blockers);
  const out = dto(row);
  if (out.blocked && !wasBlocked) {
    const what = row.items.find((i) => i.status === 'BLOCKED')?.title || row.blockers || '';
    void notifyManagers({ type: 'update_blocked', title: `${me.name} reported a blocker`, body: what.slice(0, 120) || undefined, link: '/updates' }, me.id);
  } else if (!existing || existing.reviewedAt) {
    const first = row.items[0]?.title || '';
    void notifyManagers({ type: 'update_submitted', title: existing ? `${me.name} changed a reviewed report` : `${me.name} submitted a report`, body: first.slice(0, 120) || undefined, link: '/updates' }, me.id);
  }
  res.json({ update: out });
});

/** Removes the signed-in person's own update for a day. */
updatesRouter.delete('/:date', async (req, res) => {
  const d = dateStr.safeParse(req.params.date);
  if (!d.success) return res.status(400).json({ error: d.error.issues[0].message });
  if (isLocked(d.data)) return res.status(403).json({ error: LOCKED });
  const closed = windowProblem(await getSettings());
  if (closed) return res.status(403).json({ error: closed });
  await prisma.dailyUpdate.deleteMany({ where: { userId: req.user!.id, date: toDate(d.data) } });
  res.status(204).end();
});

const idParam = z.string().uuid();

/** A manager marks someone else's update as reviewed, with an optional remark. */
updatesRouter.post('/:id/review', async (req, res) => {
  const me = req.user!;
  if (!isManagerRole(me.role)) return res.status(403).json({ error: 'Only a Founder, Co-Founder or Admin can review updates.' });
  const id = idParam.safeParse(req.params.id);
  const b = z.object({ note: text(1000).optional().default('') }).safeParse(req.body);
  if (!id.success) return res.status(404).json({ error: 'Not found.' });
  if (!b.success) return res.status(400).json({ error: b.error.issues[0].message });
  const u = await prisma.dailyUpdate.findUnique({ where: { id: id.data }, select: { id: true, userId: true, date: true } });
  if (!u) return res.status(404).json({ error: 'Not found.' });
  if (u.userId === me.id) return res.status(403).json({ error: 'You cannot review your own update.' });

  const row = await prisma.dailyUpdate.update({
    where: { id: u.id },
    data: { reviewedById: me.id, reviewedAt: new Date(), reviewNote: b.data.note || null },
    include: INCLUDE,
  });
  await notify([u.userId], { type: 'update_reviewed', title: `${me.name} reviewed your update`, body: b.data.note.slice(0, 120) || undefined, link: '/updates' });
  res.json({ update: dto(row) });
});

/** Takes a review back. */
updatesRouter.delete('/:id/review', async (req, res) => {
  if (!isManagerRole(req.user!.role)) return res.status(403).json({ error: 'Only a Founder, Co-Founder or Admin can review updates.' });
  const id = idParam.safeParse(req.params.id);
  if (!id.success) return res.status(404).json({ error: 'Not found.' });
  const u = await prisma.dailyUpdate.findUnique({ where: { id: id.data }, select: { id: true } });
  if (!u) return res.status(404).json({ error: 'Not found.' });
  const row = await prisma.dailyUpdate.update({ where: { id: u.id }, data: { reviewedById: null, reviewedAt: null, reviewNote: null }, include: INCLUDE });
  res.json({ update: dto(row) });
});
