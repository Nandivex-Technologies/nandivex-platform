import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireManager } from '../auth';
import { prisma } from '../db';
import { isManagerRole } from '../roles';

/* The daily standup, written at the end of the day: what you did, what comes next (optional), and what is in the way.
   Each person writes only their own, and only for today. Managers read everyone's; others read the team's
   only when a manager has switched that on. */
export const standupsRouter = Router();
standupsRouter.use(requireAuth);

/** Today's date in India, as YYYY-MM-DD. */
export const todayIst = () => new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
const asDate = (day: string) => new Date(`${day}T00:00:00.000Z`);
const teamVisible = async () => (await prisma.updateSettings.findUnique({ where: { id: 1 } }))?.teamVisible ?? false;

const include = { items: { orderBy: { position: 'asc' as const } }, user: { select: { id: true, name: true, role: true } } };
type Row = NonNullable<Awaited<ReturnType<typeof find>>>;
const find = (userId: string, day: string) => prisma.dailyUpdate.findUnique({ where: { userId_date: { userId, date: asDate(day) } }, include });

const present = (u: Row) => ({
  id: u.id, userId: u.userId, name: u.user.name, role: u.user.role,
  date: u.date.toISOString().slice(0, 10),
  items: u.items.map((i) => ({ title: i.title, status: i.status })),
  plan: u.plan ?? '', blockers: u.blockers ?? '',
  updatedAt: u.updatedAt.toISOString(),
});

standupsRouter.get('/', async (req, res) => {
  const me = req.user!;
  const today = todayIst();
  const asked = String(req.query.date ?? '');
  const day = /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(asDate(asked).getTime()) && asked <= today ? asked : today;
  const manager = isManagerRole(me.role);
  const shared = await teamVisible();
  const seesTeam = manager || shared;

  const [previous, mine, rows, people] = await Promise.all([
    // What they said they would do next, last time.
    prisma.dailyUpdate.findFirst({ where: { userId: me.id, date: { lt: asDate(today) }, plan: { not: null } }, orderBy: { date: 'desc' }, select: { date: true, plan: true } }),
    find(me.id, today),
    prisma.dailyUpdate.findMany({ where: { date: asDate(day), ...(seesTeam ? {} : { userId: me.id }) }, include, orderBy: { user: { name: 'asc' } } }),
    seesTeam ? prisma.user.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }) : Promise.resolve([]),
  ]);
  const written = new Set(rows.map((r) => r.userId));
  res.json({
    today, date: day, seesTeam, teamVisible: shared,
    mine: mine ? present(mine) : null,
    previous: previous?.plan ? { date: previous.date.toISOString().slice(0, 10), plan: previous.plan } : null,
    updates: rows.map(present),
    missing: people.filter((p) => !written.has(p.id)).map((p) => p.name),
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

standupsRouter.put('/visibility', requireManager, async (req, res) => {
  const parsed = z.object({ teamVisible: z.boolean() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid request.' });
  await prisma.updateSettings.upsert({ where: { id: 1 }, create: { id: 1, ...parsed.data }, update: parsed.data });
  res.status(204).end();
});
