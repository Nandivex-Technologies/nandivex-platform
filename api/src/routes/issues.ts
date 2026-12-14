import express, { Router } from 'express';
import type { Issue, IssueEvent, Prisma } from '@prisma/client';
import { z } from 'zod';
import { requireAuth, requireSuperAdmin } from '../auth';
import { prisma } from '../db';
import { readStoredFile, storeFile } from '../fileStore';
import { canFix, handlersOf, loadHandlers, notSuperAdmin, visibleIssues, type Handlers } from '../issueAccess';
import { notify, notifyManagers } from '../notify';
import { rawBody } from '../rawBody';
import { uploadType } from '../fileTypes';

/* Problems with any product or anything else. Anyone raises one; the people looking after that area fix it and send it for approval.
   Only the person who raised it can approve the fix (which closes it) or send it back. */
export const issuesRouter = Router();
issuesRouter.use(requireAuth);

// Always offered, so there is somewhere to put anything.
const OTHER = 'Other';
const listAreas = () => prisma.issueArea.findMany({ orderBy: { createdAt: 'asc' }, select: { id: true, name: true, handlers: { where: notSuperAdmin, select: { id: true, name: true }, orderBy: { name: 'asc' } } } });

export const issueCode = (number: number) => `ISS-${String(number).padStart(4, '0')}`;

type Me = { id: string; role: string };

/** Only the person who raised an issue can correct what it says; the people fixing it just fix it. */
const canEdit = (i: Pick<Issue, 'reporterId'>, me: Me) => i.reporterId === me.id;

/** Whether this person looks after the area, so an issue there is theirs to fix and not to raise. */
const looksAfter = (area: string, me: Me, map: Handlers) => (map.get(area) ?? []).some((h) => h.id === me.id);
const OWN_AREA = 'You look after this area, so you cannot raise an issue in it. Fix the issues others raise instead.';

const issueDto = (i: Issue, me: Me, map: Handlers) => ({
  id: i.id, code: issueCode(i.number), priority: i.priority.toLowerCase(),
  title: i.title, description: i.description, area: i.area,
  handlers: handlersOf(i, map).map((h) => h.name), canFix: canFix(i, me, map), handledByMe: handlersOf(i, map).some((h) => h.id === me.id),
  canEdit: i.status !== 'CLOSED' && canEdit(i, me),
  status: i.status.toLowerCase(), reporterId: i.reporterId, reporter: i.reporterName,
  fixer: i.fixerName, fixerId: i.fixerId, createdAt: i.createdAt.toISOString(), closedAt: i.closedAt?.toISOString() ?? null,
});
const eventDto = (e: IssueEvent) => ({ id: e.id, kind: e.kind.toLowerCase(), by: e.byName, note: e.note, at: e.createdAt.toISOString() });

async function fullDto(id: string, me: Me) {
  const map = await loadHandlers();
  const issue = await prisma.issue.findUnique({
    where: { id },
    include: { comments: { orderBy: { createdAt: 'asc' } }, events: { orderBy: { createdAt: 'asc' } }, images: { orderBy: { createdAt: 'asc' }, select: { id: true, fileName: true, uploaderId: true } } },
  });
  return issue ? { ...issueDto(issue, me, map), events: issue.events.map(eventDto), images: issue.images.map((i) => ({ id: i.id, name: i.fileName, uploaderId: i.uploaderId })), comments: issue.comments.map((c) => ({ id: c.id, authorId: c.authorId, by: c.authorName, body: c.body, at: c.createdAt.toISOString() })) } : null;
}

issuesRouter.get('/', async (req, res) => {
  const me = req.user!;
  const map = await loadHandlers();
  const rows = await prisma.issue.findMany({ where: visibleIssues(me, map), orderBy: { number: 'desc' }, take: 1000 });
  // The areas this person looks after, for the My issues filter.
  const myAreas = [...map].filter(([, people]) => people.some((p) => p.id === me.id)).map(([name]) => name).sort();
  res.json({ areas: (await listAreas()).map((a) => a.name), myAreas, issues: rows.map((i) => issueDto(i, me, map)) });
});

// An issue someone has no part in does not exist for them.
issuesRouter.use(['/:id'], async (req, res, next) => {
  const id = String(req.params.id);
  if (id === 'areas') return next();
  const found = await prisma.issue.findFirst({ where: { AND: [{ id }, visibleIssues(req.user!, await loadHandlers())] }, select: { id: true } });
  if (!found) return res.status(404).json({ error: 'Issue not found.' });
  next();
});

// --- Areas (managers) ---------------------------------------------------------------------------

const areaBody = z.object({ name: z.string().trim().min(2, 'Give the area a name of at least 2 characters.').max(40, 'Keep the name under 40 characters.') });

/** Why this name cannot be used, or ''. */
async function nameProblem(name: string, exceptId?: string) {
  if (name.toLowerCase() === OTHER.toLowerCase()) return '"Other" is already there.';
  const same = await prisma.issueArea.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) } });
  return same ? 'There is already an area with that name.' : '';
}

issuesRouter.get('/areas', requireSuperAdmin, async (_req, res) => {
  res.json({ areas: await listAreas() });
});

issuesRouter.post('/areas', requireSuperAdmin, async (req, res) => {
  const parsed = areaBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const problem = await nameProblem(parsed.data.name);
  if (problem) return res.status(409).json({ error: problem });
  await prisma.issueArea.create({ data: parsed.data });
  res.status(201).json({ areas: await listAreas() });
});

issuesRouter.patch('/areas/:areaId', requireSuperAdmin, async (req, res) => {
  const parsed = areaBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const area = await prisma.issueArea.findUnique({ where: { id: String(req.params.areaId) } });
  if (!area) return res.status(404).json({ error: 'Area not found.' });
  const problem = await nameProblem(parsed.data.name, area.id);
  if (problem) return res.status(409).json({ error: problem });
  await prisma.$transaction([
    prisma.issueArea.update({ where: { id: area.id }, data: parsed.data }),
    prisma.issue.updateMany({ where: { area: area.name }, data: { area: parsed.data.name } }),
  ]);
  res.json({ areas: await listAreas() });
});

issuesRouter.delete('/areas/:areaId', requireSuperAdmin, async (req, res) => {
  await prisma.issueArea.deleteMany({ where: { id: String(req.params.areaId) } });
  res.json({ areas: await listAreas() });
});

issuesRouter.put('/areas/:areaId/handlers', requireSuperAdmin, async (req, res) => {
  const parsed = z.object({ userIds: z.array(z.string()).max(100) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid request.' });
  const area = await prisma.issueArea.findUnique({ where: { id: String(req.params.areaId) } });
  if (!area) return res.status(404).json({ error: 'Area not found.' });
  const users = await prisma.user.findMany({ where: { id: { in: parsed.data.userIds }, ...notSuperAdmin }, select: { id: true } });
  await prisma.issueArea.update({ where: { id: area.id }, data: { handlers: { set: users } } });
  res.json({ areas: await listAreas() });
});

// --- Issues --------------------------------------------------------------------------------------

const priority = z.enum(['urgent', 'normal', 'low']);
const PRIORITY = { urgent: 'URGENT', normal: 'NORMAL', low: 'LOW' } as const;

/** Tells the people looking after the area, and the managers, who see every issue. */
export async function announceIssue(issue: Issue, by: { id: string; name: string }) {
  const ids = handlersOf(issue, await loadHandlers()).map((h) => h.id).filter((id) => id !== by.id);
  const message = { title: `${by.name} raised ${issue.priority === 'URGENT' ? 'an urgent' : 'an'} issue`, body: `${issue.area}: ${issue.title}`, link: `/issues/${issue.id}` };
  await notify(ids, { ...message, type: 'issue_open' });
  await notifyManagers({ ...message, type: 'issue_new' }, by.id, ...ids);
}

issuesRouter.get('/:id', async (req, res) => {
  const issue = await fullDto(String(req.params.id), req.user!);
  if (!issue) return res.status(404).json({ error: 'Issue not found.' });
  res.json({ issue });
});

const newIssue = z.object({
  title: z.string().trim().min(3, 'Give the issue a title of at least 3 characters.').max(150, 'Keep the title under 150 characters.'),
  description: z.string().trim().min(5, 'Describe what is wrong.').max(4000, 'Keep the description under 4000 characters.'),
  area: z.string().trim().min(1, 'Choose where the problem is.').max(40),
  priority: priority.default('normal'),
});

issuesRouter.post('/', async (req, res) => {
  const parsed = newIssue.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const me = req.user!;
  if (!(await prisma.issueArea.findUnique({ where: { name: parsed.data.area } }))) {
    return res.status(400).json({ error: 'Choose where the problem is.' });
  }
  if (looksAfter(parsed.data.area, me, await loadHandlers())) return res.status(400).json({ error: OWN_AREA });
  const issue = await prisma.issue.create({ data: { ...parsed.data, priority: PRIORITY[parsed.data.priority], reporterId: me.id, reporterName: me.name } });
  await announceIssue(issue, me);
  res.status(201).json({ id: issue.id });
});

const note = z.string().trim().max(2000, 'Keep the note under 2000 characters.');

/** Moves an issue from one status to the next, only if it is still in the expected one. */
function move(id: string, from: Issue['status'], data: Prisma.IssueUncheckedUpdateManyInput, event: { kind: 'FIXED' | 'SENT_BACK' | 'APPROVED' | 'WITHDRAWN'; byName: string; note: string }) {
  return prisma.$transaction(async (db) => {
    const { count } = await db.issue.updateMany({ where: { id, status: from }, data });
    if (count) await db.issueEvent.create({ data: { issueId: id, ...event } });
    // Screenshots are only needed while the issue is being worked on; closing it deletes them.
    if (count && data.status === 'CLOSED') await db.issueImage.deleteMany({ where: { issueId: id } });
    return count > 0;
  });
}

const STALE = 'This issue changed. Reload to see the latest version.';

issuesRouter.post('/:id/fix', async (req, res) => {
  const parsed = z.object({ note: note.default('') }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const issue = await prisma.issue.findUnique({ where: { id: String(req.params.id) } });
  if (!issue) return res.status(404).json({ error: 'Issue not found.' });
  const me = req.user!;
  // Someone else has to fix it, so that the check by the reporter means something.
  if (issue.reporterId === me.id) return res.status(403).json({ error: 'You raised this issue, so someone else has to fix it.' });
  if (!canFix(issue, me, await loadHandlers())) return res.status(403).json({ error: `Only the people looking after ${issue.area} can fix this.` });
  const done = await move(issue.id, 'OPEN', { status: 'REVIEW', fixerId: me.id, fixerName: me.name }, { kind: 'FIXED', byName: me.name, note: parsed.data.note });
  if (!done) return res.status(409).json({ error: STALE });
  if (issue.reporterId) {
    await notify([issue.reporterId], { type: 'issue_fixed', title: `${me.name} fixed your issue. Please check it`, body: issue.title, link: `/issues/${issue.id}` });
  }
  res.json({ issue: await fullDto(issue.id, req.user!) });
});

// A fix sent by mistake can be taken back until it has been checked.
issuesRouter.post('/:id/withdraw', async (req, res) => {
  const issue = await prisma.issue.findUnique({ where: { id: String(req.params.id) } });
  if (!issue) return res.status(404).json({ error: 'Issue not found.' });
  const me = req.user!;
  if (issue.fixerId !== me.id) return res.status(403).json({ error: 'Only the person who sent the fix can take it back.' });
  const done = await move(issue.id, 'REVIEW', { status: 'OPEN', fixerId: null, fixerName: null }, { kind: 'WITHDRAWN', byName: me.name, note: '' });
  if (!done) return res.status(409).json({ error: STALE });
  if (issue.reporterId) await notify([issue.reporterId], { type: 'issue_withdrawn', title: `${me.name} took back the fix. Nothing to check now`, body: issue.title, link: `/issues/${issue.id}` });
  res.json({ issue: await fullDto(issue.id, me) });
});

issuesRouter.post('/:id/review', async (req, res) => {
  const parsed = z.object({ decision: z.enum(['approve', 'reject']), note: note.default('') }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const issue = await prisma.issue.findUnique({ where: { id: String(req.params.id) } });
  if (!issue) return res.status(404).json({ error: 'Issue not found.' });
  const me = req.user!;
  // No exception for managers: only the person who saw the problem can say it is gone.
  if (issue.reporterId !== me.id) return res.status(403).json({ error: `Only ${issue.reporterName}, who raised this issue, can approve it.` });
  const approved = parsed.data.decision === 'approve';
  if (!approved && !parsed.data.note) return res.status(400).json({ error: 'Say what is still wrong.' });
  const done = await move(issue.id, 'REVIEW',
    approved ? { status: 'CLOSED', closedAt: new Date() } : { status: 'OPEN' },
    { kind: approved ? 'APPROVED' : 'SENT_BACK', byName: me.name, note: parsed.data.note });
  if (!done) return res.status(409).json({ error: STALE });
  if (issue.fixerId && issue.fixerId !== me.id) {
    await notify([issue.fixerId], { type: approved ? 'issue_closed' : 'issue_sent_back', title: approved ? 'Your fix was approved' : 'Your fix was sent back', body: issue.title, link: `/issues/${issue.id}` });
  }
  res.json({ issue: await fullDto(issue.id, req.user!) });
});

// --- Images -------------------------------------------------------------------------------------

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const MAX_IMAGES = 5;
const rawImage = express.raw({ type: (req) => IMAGE_TYPES.has(uploadType(req)), limit: 5 * 1024 * 1024 });

issuesRouter.put('/:id/images', rawImage, async (req, res) => {
  const body = rawBody(req);
  if (!body) return res.status(400).json({ error: 'Choose a PNG, JPG, WebP or GIF image up to 5 MB.' });
  const issue = await prisma.issue.findUnique({ where: { id: String(req.params.id) }, select: { id: true, status: true, reporterId: true, reporterName: true, _count: { select: { images: true } } } });
  if (!issue) return res.status(404).json({ error: 'Issue not found.' });
  if (issue.reporterId !== req.user!.id) return res.status(403).json({ error: `Only ${issue.reporterName}, who raised this issue, can add images.` });
  if (issue.status === 'CLOSED') return res.status(409).json({ error: 'This issue is closed.' });
  if (issue._count.images >= MAX_IMAGES) return res.status(400).json({ error: `An issue can have up to ${MAX_IMAGES} images.` });
  const fileName = String(req.query.name ?? 'image').replace(/[\\/\r\n"]/g, '_').trim().slice(0, 120) || 'image';
  const stored = await storeFile(`issues/${issue.id}`, body, uploadType(req));
  await prisma.issueImage.create({ data: { issueId: issue.id, uploaderId: req.user!.id, fileName, contentType: uploadType(req), ...stored } });
  res.status(201).json({ issue: await fullDto(issue.id, req.user!) });
});

issuesRouter.get('/:id/images/:imageId', async (req, res) => {
  const image = await prisma.issueImage.findFirst({ where: { id: String(req.params.imageId), issueId: String(req.params.id) } });
  const bytes = image && await readStoredFile(image.storageKey, image.data);
  if (!image || !bytes) return res.status(404).json({ error: 'Image not found.' });
  res.setHeader('Content-Type', image.contentType);
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(bytes);
});

issuesRouter.delete('/:id/images/:imageId', async (req, res) => {
  const id = String(req.params.id);
  const { count } = await prisma.issueImage.deleteMany({ where: { id: String(req.params.imageId), issueId: id, uploaderId: req.user!.id, issue: { status: { not: 'CLOSED' } } } });
  if (!count) return res.status(404).json({ error: 'Image not found.' });
  res.json({ issue: await fullDto(id, req.user!) });
});

// --- Priority and comments -----------------------------------------------------

/** The issue, if it exists and is not closed; otherwise answers. */
async function stillOpen(id: string, res: express.Response) {
  const issue = await prisma.issue.findUnique({ where: { id } });
  if (!issue) { res.status(404).json({ error: 'Issue not found.' }); return null; }
  if (issue.status === 'CLOSED') { res.status(409).json({ error: 'This issue is closed.' }); return null; }
  return issue;
}

const editBody = newIssue.extend({ priority });

// Every change is written to the history.
issuesRouter.put('/:id', async (req, res) => {
  const parsed = editBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const issue = await stillOpen(String(req.params.id), res);
  if (!issue) return;
  const me = req.user!;
  const map = await loadHandlers();
  if (!canEdit(issue, me)) return res.status(403).json({ error: `Only ${issue.reporterName}, who raised this issue, can edit it.` });
  const { title, description, area } = parsed.data;
  const level = PRIORITY[parsed.data.priority];
  if (area !== issue.area && looksAfter(area, me, map)) return res.status(400).json({ error: OWN_AREA });
  if (area !== issue.area && !(await prisma.issueArea.findUnique({ where: { name: area } }))) return res.status(400).json({ error: 'Choose where the problem is.' });

  const changes = [
    title !== issue.title && `Title was "${issue.title}"`,
    description !== issue.description && `Description was "${issue.description.length > 500 ? `${issue.description.slice(0, 500)}…` : issue.description}"`,
    area !== issue.area && `Area: ${issue.area} → ${area}`,
    level !== issue.priority && `Priority: ${issue.priority.toLowerCase()} → ${parsed.data.priority}`,
  ].filter(Boolean);
  if (!changes.length) return res.json({ issue: await fullDto(issue.id, me) });

  await prisma.$transaction([
    prisma.issue.update({ where: { id: issue.id }, data: { title, description, area, priority: level } }),
    prisma.issueEvent.create({ data: { issueId: issue.id, kind: 'EDITED', byName: me.name, note: changes.join('\n') } }),
  ]);
  const link = `/issues/${issue.id}`;
  // Moved to another area: its people get it now.
  if (area !== issue.area) {
    const ids = handlersOf({ area, reporterId: issue.reporterId }, map).map((h) => h.id).filter((id) => id !== me.id);
    await notify(ids, { type: 'issue_open', title: `${me.name} moved an issue to ${area}`, body: title, link });
  }
  res.json({ issue: await fullDto(issue.id, me) });
});

issuesRouter.put('/:id/priority', async (req, res) => {
  const parsed = z.object({ priority }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Choose a priority.' });
  const issue = await stillOpen(String(req.params.id), res);
  if (!issue) return;
  if (issue.reporterId !== req.user!.id) return res.status(403).json({ error: `Only ${issue.reporterName}, who raised this issue, can change the priority.` });
  await prisma.issue.update({ where: { id: issue.id }, data: { priority: PRIORITY[parsed.data.priority] } });
  res.json({ issue: await fullDto(issue.id, req.user!) });
});

issuesRouter.post('/:id/comments', async (req, res) => {
  const parsed = z.object({ body: note.min(1, 'Write something first.') }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const issue = await stillOpen(String(req.params.id), res);
  if (!issue) return;
  const me = req.user!;
  await prisma.issueComment.create({ data: { issueId: issue.id, authorId: me.id, authorName: me.name, body: parsed.data.body } });
  const involved = [...new Set([issue.reporterId, issue.fixerId, ...handlersOf(issue, await loadHandlers()).map((h) => h.id)])].filter((id): id is string => !!id && id !== me.id);
  await notify(involved, { type: 'issue_comment', title: `${me.name} commented on an issue`, body: issue.title, link: `/issues/${issue.id}` });
  res.status(201).json({ issue: await fullDto(issue.id, req.user!) });
});
