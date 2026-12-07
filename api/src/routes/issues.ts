import express, { Router } from 'express';
import type { Issue, IssueEvent, Prisma } from '@prisma/client';
import { z } from 'zod';
import { requireAuth, requireManager } from '../auth';
import { prisma } from '../db';
import { notify, notifyManagers } from '../notify';
import { isManagerRole } from '../roles';
import { rawBody } from '../rawBody';
import { uploadType } from '../fileTypes';

/* Problems with any product or anything else. Anyone raises one, and anyone else fixes it and sends it for approval.
   Only the person who raised it can approve the fix (which closes it) or send it back. */
export const issuesRouter = Router();
issuesRouter.use(requireAuth);

// Always offered, so there is somewhere to put anything.
const OTHER = 'Other';
const listAreas = () => prisma.issueArea.findMany({ orderBy: { createdAt: 'asc' }, select: { id: true, name: true } });

export const issueCode = (number: number) => `ISS-${String(number).padStart(4, '0')}`;

const issueDto = (i: Issue) => ({
  id: i.id, code: issueCode(i.number), priority: i.priority.toLowerCase(),
  assigneeId: i.assigneeId, assignee: i.assigneeId ? i.assigneeName : null, title: i.title, description: i.description, area: i.area,
  status: i.status.toLowerCase(), reporterId: i.reporterId, reporter: i.reporterName,
  fixer: i.fixerName, createdAt: i.createdAt.toISOString(), closedAt: i.closedAt?.toISOString() ?? null,
});
const eventDto = (e: IssueEvent) => ({ id: e.id, kind: e.kind.toLowerCase(), by: e.byName, note: e.note, at: e.createdAt.toISOString() });

async function fullDto(id: string) {
  const issue = await prisma.issue.findUnique({
    where: { id },
    include: { comments: { orderBy: { createdAt: 'asc' } }, events: { orderBy: { createdAt: 'asc' } }, images: { orderBy: { createdAt: 'asc' }, select: { id: true, fileName: true, uploaderId: true } } },
  });
  return issue ? { ...issueDto(issue), events: issue.events.map(eventDto), images: issue.images.map((i) => ({ id: i.id, name: i.fileName, uploaderId: i.uploaderId })), comments: issue.comments.map((c) => ({ id: c.id, authorId: c.authorId, by: c.authorName, body: c.body, at: c.createdAt.toISOString() })) } : null;
}

issuesRouter.get('/', async (_req, res) => {
  const rows = await prisma.issue.findMany({ orderBy: { number: 'desc' }, take: 1000 });
  res.json({ areas: [...(await listAreas()).map((a) => a.name), OTHER], issues: rows.map(issueDto) });
});

// --- Areas (managers) ---------------------------------------------------------------------------

const areaBody = z.object({ name: z.string().trim().min(2, 'Give the area a name of at least 2 characters.').max(40, 'Keep the name under 40 characters.') });

/** Why this name cannot be used, or ''. */
async function nameProblem(name: string, exceptId?: string) {
  if (name.toLowerCase() === OTHER.toLowerCase()) return '"Other" is already there.';
  const same = await prisma.issueArea.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) } });
  return same ? 'There is already an area with that name.' : '';
}

issuesRouter.get('/areas', requireManager, async (_req, res) => {
  res.json({ areas: await listAreas() });
});

issuesRouter.post('/areas', requireManager, async (req, res) => {
  const parsed = areaBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const problem = await nameProblem(parsed.data.name);
  if (problem) return res.status(409).json({ error: problem });
  await prisma.issueArea.create({ data: parsed.data });
  res.status(201).json({ areas: await listAreas() });
});

issuesRouter.patch('/areas/:areaId', requireManager, async (req, res) => {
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

issuesRouter.delete('/areas/:areaId', requireManager, async (req, res) => {
  await prisma.issueArea.deleteMany({ where: { id: String(req.params.areaId) } });
  res.json({ areas: await listAreas() });
});

// --- Issues --------------------------------------------------------------------------------------

const priority = z.enum(['urgent', 'normal', 'low']);
const PRIORITY = { urgent: 'URGENT', normal: 'NORMAL', low: 'LOW' } as const;

/** Tells everyone except the person who did it. Two types, so managers and employees can each be switched off. */
async function tellTeam(exceptId: string, message: { title: string; body: string; link: string }, managerType: string, employeeType: string) {
  await notifyManagers({ ...message, type: managerType }, exceptId);
  const others = await prisma.user.findMany({ where: { id: { not: exceptId } }, select: { id: true, role: true } });
  await notify(others.filter((u) => !isManagerRole(u.role)).map((u) => u.id), { ...message, type: employeeType });
}

/** Tells the team about a new issue, as anyone may fix it. */
export async function announceIssue(issue: Issue, by: { id: string; name: string }) {
  const title = `${by.name} raised ${issue.priority === 'URGENT' ? 'an urgent' : 'an'} issue`;
  await tellTeam(by.id, { title, body: `${issue.area}: ${issue.title}`, link: `/issues/${issue.id}` }, 'issue_new', 'issue_open');
}

issuesRouter.get('/:id', async (req, res) => {
  const issue = await fullDto(String(req.params.id));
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
  if (parsed.data.area !== OTHER && !(await prisma.issueArea.findUnique({ where: { name: parsed.data.area } }))) {
    return res.status(400).json({ error: 'Choose where the problem is.' });
  }
  const issue = await prisma.issue.create({ data: { ...parsed.data, priority: PRIORITY[parsed.data.priority], reporterId: me.id, reporterName: me.name } });
  await announceIssue(issue, me);
  res.status(201).json({ id: issue.id });
});

const note = z.string().trim().max(2000, 'Keep the note under 2000 characters.');

/** Moves an issue from one status to the next, only if it is still in the expected one. */
function move(id: string, from: Issue['status'], data: Prisma.IssueUncheckedUpdateManyInput, event: { kind: 'FIXED' | 'SENT_BACK' | 'APPROVED'; byName: string; note: string }) {
  return prisma.$transaction(async (db) => {
    const { count } = await db.issue.updateMany({ where: { id, status: from }, data });
    if (count) await db.issueEvent.create({ data: { issueId: id, ...event } });
    return count > 0;
  });
}

const STALE = 'This issue changed. Reload to see the latest version.';

issuesRouter.post('/:id/fix', async (req, res) => {
  const parsed = z.object({ note: note.min(3, 'Say what you fixed, so it can be checked.') }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const issue = await prisma.issue.findUnique({ where: { id: String(req.params.id) } });
  if (!issue) return res.status(404).json({ error: 'Issue not found.' });
  const me = req.user!;
  // Someone else has to fix it, so that the check by the reporter means something.
  if (issue.reporterId === me.id) return res.status(403).json({ error: 'You raised this issue, so someone else has to fix it.' });
  if (issue.assigneeId && issue.assigneeId !== me.id) return res.status(403).json({ error: `${issue.assigneeName} is working on this issue.` });
  const done = await move(issue.id, 'OPEN', { status: 'REVIEW', fixerId: me.id, fixerName: me.name, assigneeId: me.id, assigneeName: me.name }, { kind: 'FIXED', byName: me.name, note: parsed.data.note });
  if (!done) return res.status(409).json({ error: STALE });
  if (issue.reporterId) {
    await notify([issue.reporterId], { type: 'issue_fixed', title: `${me.name} fixed your issue. Please check it`, body: issue.title, link: `/issues/${issue.id}` });
  }
  res.json({ issue: await fullDto(issue.id) });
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
  res.json({ issue: await fullDto(issue.id) });
});

// --- Images -------------------------------------------------------------------------------------

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const MAX_IMAGES = 5;
const rawImage = express.raw({ type: (req) => IMAGE_TYPES.has(uploadType(req)), limit: 5 * 1024 * 1024 });

issuesRouter.put('/:id/images', rawImage, async (req, res) => {
  const body = rawBody(req);
  if (!body) return res.status(400).json({ error: 'Choose a PNG, JPG, WebP or GIF image up to 5 MB.' });
  const issue = await prisma.issue.findUnique({ where: { id: String(req.params.id) }, select: { id: true, status: true, _count: { select: { images: true } } } });
  if (!issue) return res.status(404).json({ error: 'Issue not found.' });
  if (issue.status === 'CLOSED') return res.status(409).json({ error: 'This issue is closed.' });
  if (issue._count.images >= MAX_IMAGES) return res.status(400).json({ error: `An issue can have up to ${MAX_IMAGES} images.` });
  const fileName = String(req.query.name ?? 'image').replace(/[\\/\r\n"]/g, '_').trim().slice(0, 120) || 'image';
  await prisma.issueImage.create({ data: { issueId: issue.id, uploaderId: req.user!.id, fileName, contentType: uploadType(req), data: new Uint8Array(body) } });
  res.status(201).json({ issue: await fullDto(issue.id) });
});

issuesRouter.get('/:id/images/:imageId', async (req, res) => {
  const image = await prisma.issueImage.findFirst({ where: { id: String(req.params.imageId), issueId: String(req.params.id) } });
  if (!image) return res.status(404).json({ error: 'Image not found.' });
  res.setHeader('Content-Type', image.contentType);
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(Buffer.from(image.data));
});

issuesRouter.delete('/:id/images/:imageId', async (req, res) => {
  const id = String(req.params.id);
  const { count } = await prisma.issueImage.deleteMany({ where: { id: String(req.params.imageId), issueId: id, uploaderId: req.user!.id, issue: { status: { not: 'CLOSED' } } } });
  if (!count) return res.status(404).json({ error: 'Image not found.' });
  res.json({ issue: await fullDto(id) });
});

// --- Priority, who is working on it, comments -----------------------------------------------------

/** The issue, if it exists and is not closed; otherwise answers. */
async function stillOpen(id: string, res: express.Response) {
  const issue = await prisma.issue.findUnique({ where: { id } });
  if (!issue) { res.status(404).json({ error: 'Issue not found.' }); return null; }
  if (issue.status === 'CLOSED') { res.status(409).json({ error: 'This issue is closed.' }); return null; }
  return issue;
}

issuesRouter.put('/:id/priority', async (req, res) => {
  const parsed = z.object({ priority }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Choose a priority.' });
  const issue = await stillOpen(String(req.params.id), res);
  if (!issue) return;
  if (issue.reporterId !== req.user!.id && !isManagerRole(req.user!.role)) return res.status(403).json({ error: 'Only the person who raised it, or a manager, can change the priority.' });
  await prisma.issue.update({ where: { id: issue.id }, data: { priority: PRIORITY[parsed.data.priority] } });
  res.json({ issue: await fullDto(issue.id) });
});

// "I am working on this": a person puts only their own name, which locks the issue to them. Nobody assigns anyone.
// The holder can leave it, and a manager can unlock it so an abandoned issue does not stay stuck.
issuesRouter.put('/:id/working', async (req, res) => {
  const parsed = z.object({ working: z.boolean() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid request.' });
  const issue = await stillOpen(String(req.params.id), res);
  if (!issue) return;
  if (issue.status !== 'OPEN') return res.status(409).json({ error: 'A fix is waiting for approval.' });
  const me = req.user!;
  const { working } = parsed.data;
  if (working) {
    if (issue.reporterId === me.id) return res.status(403).json({ error: 'You raised this issue, so someone else has to fix it.' });
    if (issue.assigneeId && issue.assigneeId !== me.id) return res.status(403).json({ error: `${issue.assigneeName} is working on this issue.` });
  } else if (issue.assigneeId !== me.id && !isManagerRole(me.role)) {
    return res.status(403).json({ error: 'Only the person working on it can leave it.' });
  }
  if (working === !!issue.assigneeId && (!working || issue.assigneeId === me.id)) return res.json({ issue: await fullDto(issue.id) });
  // Only if nobody else took it in the meantime.
  const { count } = await prisma.issue.updateMany({ where: { id: issue.id, status: 'OPEN', assigneeId: issue.assigneeId }, data: { assigneeId: working ? me.id : null, assigneeName: working ? me.name : null } });
  if (!count) return res.status(409).json({ error: STALE });
  // Tell everyone, so nobody else starts on it, or someone picks it up again.
  {
    const title = working ? `${me.name} is working on ${issueCode(issue.number)}`
      : issue.assigneeId === me.id ? `${me.name} left ${issueCode(issue.number)}, it is free again`
      : `${me.name} unlocked ${issueCode(issue.number)}, it is free again`;
    await tellTeam(me.id, { title, body: issue.title, link: `/issues/${issue.id}` }, 'issue_lock', 'issue_lock_team');
  }
  res.json({ issue: await fullDto(issue.id) });
});

issuesRouter.post('/:id/comments', async (req, res) => {
  const parsed = z.object({ body: note.min(1, 'Write something first.') }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const issue = await stillOpen(String(req.params.id), res);
  if (!issue) return;
  const me = req.user!;
  await prisma.issueComment.create({ data: { issueId: issue.id, authorId: me.id, authorName: me.name, body: parsed.data.body } });
  const involved = [...new Set([issue.reporterId, issue.assigneeId, issue.fixerId])].filter((id): id is string => !!id && id !== me.id);
  await notify(involved, { type: 'issue_comment', title: `${me.name} commented on an issue`, body: issue.title, link: `/issues/${issue.id}` });
  res.status(201).json({ issue: await fullDto(issue.id) });
});
