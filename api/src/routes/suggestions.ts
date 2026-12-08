import { Router } from 'express';
import type { Suggestion } from '@prisma/client';
import { z } from 'zod';
import { requireAuth } from '../auth';
import { prisma } from '../db';
import { canFix, handlersOf, loadHandlers, type Handlers } from '../issueAccess';
import { notify, notifyManagers } from '../notify';
import { isManagerRole } from '../roles';

/* Optional ideas for an area. The people looking after the area (the managers when it has nobody) accept or reject each one.
   The author hears only about an accepted idea; a rejected one is shown to nobody. */
export const suggestionsRouter = Router();
suggestionsRouter.use(requireAuth);

const OTHER = 'Other';
type Me = { id: string; role: string };

// The same rule as fixing an issue: never your own, the area's people first, otherwise a manager.
const canDecide = (s: Suggestion, me: Me, map: Handlers) => canFix({ area: s.area, reporterId: s.authorId }, me, map);

const dto = (s: Suggestion, me: Me, map: Handlers) => ({
  id: s.id, area: s.area, idea: s.idea, status: s.status.toLowerCase(), authorId: s.authorId, author: s.authorName,
  decidedBy: s.decidedByName, createdAt: s.createdAt.toISOString(), decidedAt: s.decidedAt?.toISOString() ?? null,
  canDecide: s.status === 'PENDING' && canDecide(s, me, map),
  mine: s.authorId === me.id || s.decidedById === me.id || handlersOf({ area: s.area, reporterId: s.authorId }, map).some((h) => h.id === me.id),
});

// Like issues: managers see every idea, others the ones they gave, answered or look after. Rejected ones are left out.
suggestionsRouter.get('/', async (req, res) => {
  const me = req.user!;
  const map = await loadHandlers();
  const myAreas = [...map].filter(([, people]) => people.some((p) => p.id === me.id)).map(([name]) => name).sort();
  const [areas, rows] = await Promise.all([
    prisma.issueArea.findMany({ orderBy: { createdAt: 'asc' }, select: { name: true } }),
    prisma.suggestion.findMany({
      where: {
        status: { not: 'REJECTED' },
        ...(isManagerRole(me.role) ? {} : { OR: [{ authorId: me.id }, { decidedById: me.id }, { area: { in: myAreas } }] }),
      },
      orderBy: { createdAt: 'desc' }, take: 1000,
    }),
  ]);
  res.json({ areas: [...areas.map((a) => a.name), OTHER], myAreas, suggestions: rows.map((s) => dto(s, me, map)) });
});

const newSuggestion = z.object({
  area: z.string().trim().min(1, 'Choose what the idea is about.').max(40),
  idea: z.string().trim().min(5, 'Write your idea.').max(2000, 'Keep the idea under 2000 characters.'),
});

suggestionsRouter.post('/', async (req, res) => {
  const parsed = newSuggestion.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const me = req.user!;
  if (parsed.data.area !== OTHER && !(await prisma.issueArea.findUnique({ where: { name: parsed.data.area } }))) {
    return res.status(400).json({ error: 'Choose what the idea is about.' });
  }
  const s = await prisma.suggestion.create({ data: { ...parsed.data, authorId: me.id, authorName: me.name } });
  const ids = handlersOf({ area: s.area, reporterId: me.id }, await loadHandlers()).map((h) => h.id);
  const message = { type: 'suggestion_new', title: `${me.name} shared a suggestion`, body: `${s.area}: ${s.idea.slice(0, 150)}`, link: '/suggestions' };
  if (ids.length) await notify(ids, message);
  else await notifyManagers(message, me.id);
  res.status(201).json({ id: s.id });
});

suggestionsRouter.post('/:id/decide', async (req, res) => {
  const parsed = z.object({ decision: z.enum(['accept', 'reject']) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid request.' });
  const me = req.user!;
  const s = await prisma.suggestion.findUnique({ where: { id: String(req.params.id) } });
  if (!s || !canDecide(s, me, await loadHandlers())) return res.status(404).json({ error: 'Suggestion not found.' });
  const accept = parsed.data.decision === 'accept';
  const { count } = await prisma.suggestion.updateMany({
    where: { id: s.id, status: 'PENDING' },
    data: { status: accept ? 'ACCEPTED' : 'REJECTED', decidedById: me.id, decidedByName: me.name, decidedAt: new Date() },
  });
  if (!count) return res.status(409).json({ error: 'Someone has already answered this one.' });
  if (accept && s.authorId) {
    await notify([s.authorId], { type: 'suggestion_accepted', title: `${me.name} accepted your suggestion`, body: s.idea.slice(0, 150), link: '/suggestions' });
  }
  res.json({ ok: true });
});
