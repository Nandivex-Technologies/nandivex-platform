import express, { Router } from 'express';
import type { Request, RequestHandler, Response } from 'express';
import type { Prisma, Task, TaskComment, TaskItem, TaskSubmission, User } from '@prisma/client';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { requireAuth } from '../auth';
import { rawBody } from '../rawBody';
import { prisma } from '../db';
import { readStoredFile, storeFile } from '../fileStore';
import { companyRoom } from '../companyQuota';
import { FILE_TYPES, INLINE, uploadType } from '../fileTypes';
import { getLinkPreview } from '../linkPreview';
import { notify } from '../notify';
import { canHaveTasks, isManagerRole, isSuperAdmin } from '../roles';
import { taskAssignmentNotification } from '../taskScheduler';
import { taskCode } from '../taskCode';

/* Tasks. Founders, Co-Founders and Admins give a task to anyone. The task is explained with items (text, links,
   files) and the assignee hands in proof the same way. A manager other than the assignee then approves it, or
   rejects it with a reason, and the assignee adds proof again. */

export const tasksRouter = Router();
tasksRouter.use(requireAuth);

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_ITEMS = 20;

const isManager = (u: User) => isManagerRole(u.role);
/** Managers always may give tasks; anyone else only when a manager has allowed it. */
const canAssign = (u: User) => isManager(u) || u.canAssignTasks;
/** The Super Admin manages and reviews every task; anyone else allowed to assign, only the tasks they gave. */
const canManageTask = (u: User, t: Pick<Task, 'createdById'>) => isSuperAdmin(u.role) || (canAssign(u) && t.createdById === u.id);

type TaskWithPeople = Task & {
  assignee: Pick<User, 'id' | 'name' | 'role' | 'photoUpdatedAt'>;
  createdBy: Pick<User, 'id' | 'name'> | null;
};
const PEOPLE = {
  assignee: { select: { id: true, name: true, role: true, photoUpdatedAt: true } },
  createdBy: { select: { id: true, name: true } },
} as const;

const dateOnly = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
/** Past its due date (a due date counts to the end of that day, India time): proof can no longer be given. */
const pastDue = (t: Pick<Task, 'dueDate'>) => !!t.dueDate && dateOnly(t.dueDate)! < new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const PAST_DUE = 'This task is overdue, so proof can no longer be added. Ask the person who gave it.';

const taskDto = (t: TaskWithPeople) => ({
  id: t.id,
  number: t.number,
  code: taskCode(t.number),
  title: t.title,
  description: t.description ?? '',
  status: t.scheduledAt ? 'scheduled' : t.status.toLowerCase(),
  dueDate: dateOnly(t.dueDate),
  scheduledAt: t.scheduledAt?.toISOString() ?? null,
  scheduleReady: t.scheduleReady,
  assignedAt: t.scheduledAt ? null : (t.assignedAt ?? t.createdAt).toISOString(),
  assignee: { id: t.assignee.id, name: t.assignee.name, role: t.assignee.role, photoVersion: t.assignee.photoUpdatedAt ? t.assignee.photoUpdatedAt.getTime() : null },
  createdBy: t.createdBy ? { id: t.createdBy.id, name: t.createdBy.name } : null,
  createdAt: t.createdAt.toISOString(),
  completedAt: t.completedAt ? t.completedAt.toISOString() : null,
});

const itemDto = (i: TaskItem) => ({
  id: i.id,
  kind: i.kind.toLowerCase(),
  text: i.text ?? '',
  url: i.url ?? '',
  description: i.description ?? '',
  fileName: i.fileName ?? '',
  contentType: i.contentType ?? '',
  size: i.size ?? 0,
  createdAt: i.createdAt.toISOString(),
});

type SubmissionWithReviewer = TaskSubmission & { reviewedBy: Pick<User, 'name'> | null; items: TaskItem[] };
const submissionDto = (s: SubmissionWithReviewer) => ({
  id: s.id,
  attempt: s.attempt,
  note: s.note ?? '',
  submittedAt: s.submittedAt.toISOString(),
  decision: s.decision ? s.decision.toLowerCase() : null,
  reviewNote: s.reviewNote ?? '',
  reviewedBy: s.reviewedBy?.name ?? null,
  reviewedAt: s.reviewedAt ? s.reviewedAt.toISOString() : null,
  items: s.items.map(itemDto),
});

/** Loads the task if this person may see it (managers see all, everyone else only their own); otherwise answers 404. */
async function load(req: Request, res: Response, db: Prisma.TransactionClient = prisma): Promise<TaskWithPeople | null> {
  const id = String(req.params.id);
  const task = await db.task.findUnique({ where: { id }, include: PEOPLE });
  const me = req.user!;
  const mayOpen = !!task && (isManager(me) || canManageTask(me, task) || (task.assigneeId === me.id && !task.scheduledAt) || (canAssign(me) && !task.scheduledAt));
  // Routes that change the task set this flag first: then only someone who manages it gets through.
  if (!task || !mayOpen || (res.locals.manage && !canManageTask(me, task))) {
    res.status(404).json({ error: 'Task not found.' });
    return null;
  }
  return task;
}

function mutation(handler: (req: Request, res: Response) => Promise<unknown>): RequestHandler {
  return (req, res, next) => { void handler(req, res).catch(next); };
}

// Serialize proof changes, hand-in, and review for the same task.
function withTaskLock<T>(req: Request, res: Response, change: (db: Prisma.TransactionClient, task: TaskWithPeople) => Promise<T>, timeout = 5000) {
  return prisma.$transaction(async (db) => {
    await db.$queryRaw`SELECT "id" FROM "Task" WHERE "id" = ${String(req.params.id)} FOR UPDATE`;
    const task = await load(req, res, db);
    return task ? change(db, task) : null;
  }, { timeout });
}

const nextVersion = (task: Task) => new Date(Math.max(Date.now(), task.updatedAt.getTime() + 1));

const commentDto = (c: TaskComment) => ({ id: c.id, authorId: c.authorId, by: c.authorName, body: c.body, at: c.createdAt.toISOString() });

async function fullDto(task: TaskWithPeople) {
  const [items, submissions, edits, comments] = await Promise.all([
    prisma.taskItem.findMany({ where: { taskId: task.id, OR: [{ role: 'BRIEF' }, { submissionId: null }] }, orderBy: { createdAt: 'asc' } }),
    prisma.taskSubmission.findMany({
      where: { taskId: task.id },
      orderBy: { attempt: 'asc' },
      include: { reviewedBy: { select: { name: true } }, items: { orderBy: { createdAt: 'asc' } } },
    }),
    prisma.taskEdit.findMany({ where: { taskId: task.id }, orderBy: { createdAt: 'desc' }, take: 100 }),
    prisma.taskComment.findMany({ where: { taskId: task.id }, orderBy: { createdAt: 'desc' }, take: 200 }),
  ]);
  return {
    ...taskDto(task),
    reviewVersion: task.updatedAt.toISOString(),
    brief: items.filter((i) => i.role === 'BRIEF').map(itemDto),
    draft: items.filter((i) => i.role === 'PROOF').map(itemDto),
    submissions: submissions.map(submissionDto),
    edits: edits.map((e) => ({ id: e.id, by: e.editedByName, summary: e.summary, at: e.createdAt.toISOString() })),
    comments: comments.reverse().map(commentDto),
  };
}

// --- Create, list, read -------------------------------------------------------------------------

const title = z.string().trim().min(2, 'Give the task a title of at least 2 characters.').max(120, 'Keep the title under 120 characters.');
const description = z.string().trim().max(4000, 'Keep the description under 4000 characters.');
const dueDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a valid due date.')
  .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), 'Pick a valid due date.');
const scheduledTime = z.string().datetime({ message: 'Pick an assignment date and time.' });

function scheduleProblem(scheduledAt: Date | null, due: string | null | undefined, mustBeFuture: boolean) {
  if (!scheduledAt) return '';
  if (mustBeFuture && scheduledAt.getTime() <= Date.now()) return 'Choose an assignment date and time in the future.';
  const assignmentDay = new Date(scheduledAt.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  return due && due < assignmentDay ? 'The due date must be on or after the scheduled assignment date.' : '';
}

/** For routes that change a task: the person must be allowed to assign. Which tasks they may change is checked in load(). */
function requireManagerHere(req: Request, res: Response): boolean {
  if (canAssign(req.user!)) { res.locals.manage = true; return true; }
  res.status(403).json({ error: 'You are not allowed to do this. Ask an admin to allow you to assign tasks.' });
  return false;
}

// People a task can be given to, for anyone allowed to assign (the Employees list is for managers only).
tasksRouter.get('/assignees', async (req, res) => {
  if (!canAssign(req.user!)) return res.status(403).json({ error: 'You are not allowed to assign tasks.' });
  const users = await prisma.user.findMany({
    where: { deactivatedAt: null, inviteRequired: false, offerPending: false },
    orderBy: { name: 'asc' },
    select: { id: true, name: true, email: true, role: true, photoUpdatedAt: true },
  });
  res.json({ people: users.filter((u) => canHaveTasks(u.role)).map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, photoVersion: u.photoUpdatedAt ? u.photoUpdatedAt.getTime() : null })) });
});

tasksRouter.get('/', async (req, res) => {
  const me = req.user!;
  const where: Prisma.TaskWhereInput = isManager(me) ? {}
    // Someone allowed to assign sees every task that has been given, and can change only the ones they gave.
    : me.canAssignTasks ? { OR: [{ scheduledAt: null }, { createdById: me.id }] }
    : { assigneeId: me.id, scheduledAt: null };
  const rows = await prisma.task.findMany({ where, include: PEOPLE, orderBy: { createdAt: 'desc' }, take: 1000 });
  res.json({ tasks: rows.map(taskDto) });
});

tasksRouter.post('/', async (req, res) => {
  if (!requireManagerHere(req, res)) return;
  const parsed = z
    .object({
      title, description: description.optional().default(''), assigneeId: z.string().min(1, 'Choose who this task is for.'),
      dueDate: dueDate.nullish(), scheduledAt: scheduledTime.nullish(), prepareSchedule: z.boolean().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check the form and try again.' });
  const d = parsed.data;
  const scheduledAt = d.scheduledAt ? new Date(d.scheduledAt) : null;
  const problem = scheduleProblem(scheduledAt, d.dueDate, true);
  if (problem) return res.status(400).json({ error: problem });
  if (d.prepareSchedule && !scheduledAt) return res.status(400).json({ error: 'Pick an assignment date and time before preparing a schedule.' });
  const assignee = await prisma.user.findFirst({
    where: { id: d.assigneeId, deactivatedAt: null, inviteRequired: false, offerPending: false },
    select: { id: true, role: true },
  });
  if (!assignee) return res.status(400).json({ error: 'Choose someone with active portal access.' });
  if (!canHaveTasks(assignee.role)) return res.status(400).json({ error: 'Tasks cannot be given to the Super Admin.' });
  const task = await prisma.task.create({
    data: {
      title: d.title,
      description: d.description || null,
      assigneeId: assignee.id,
      createdById: req.user!.id,
      dueDate: d.dueDate ? new Date(`${d.dueDate}T00:00:00Z`) : null,
      scheduledAt,
      scheduleReady: !d.prepareSchedule,
    },
    include: PEOPLE,
  });
  if (!scheduledAt && assignee.id !== req.user!.id) {
    await notify([assignee.id], taskAssignmentNotification(task));
  }
  return res.status(201).json({ task: taskDto(task) });
});

tasksRouter.post('/:id/confirm-schedule', mutation(async (req, res) => {
  if (!requireManagerHere(req, res)) return;
  const saved = await withTaskLock(req, res, async (db, task) => {
    if (!task.scheduledAt || task.scheduleReady) return task;
    return db.task.update({
      where: { id: task.id },
      data: { scheduleReady: true, updatedAt: nextVersion(task) },
    });
  });
  if (saved) res.status(204).end();
}));

tasksRouter.get('/:id', async (req, res) => {
  const task = await load(req, res);
  if (!task) return;
  res.json({ task: await fullDto(task) });
});

tasksRouter.delete('/:id', async (req, res) => {
  if (!requireManagerHere(req, res)) return;
  const task = await load(req, res);
  if (!task) return;
  if (task.status === 'APPROVED') return res.status(409).json({ error: 'An approved task cannot be deleted.' });
  await prisma.task.delete({ where: { id: task.id } });
  res.status(204).end();
});

// --- Comments ----------------------------------------------------------------------------------

const commentBody = z.object({ body: z.string().trim().min(1, 'Write something first.').max(2000, 'Keep a comment under 2000 characters.') });

// Anyone who can open the task may comment, until it is approved.
tasksRouter.post('/:id/comments', mutation(async (req, res) => {
  const parsed = commentBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const task = await load(req, res);
  if (!task) return;
  if (task.status === 'APPROVED') return res.status(409).json({ error: 'This task is already approved.' });
  const me = req.user!;
  // Someone who is only looking at another person's task cannot comment on it.
  if (!isManager(me) && !canManageTask(me, task) && task.assigneeId !== me.id) return res.status(403).json({ error: 'You can only view this task.' });
  const comment = await prisma.taskComment.create({ data: { taskId: task.id, authorId: me.id, authorName: me.name, body: parsed.data.body } });
  const message = { title: `${me.name} commented on a task`, body: `${taskCode(task.number)} · ${task.title}`, link: `/tasks/${task.id}` };
  // A scheduled task has not reached the assignee yet.
  if (task.assigneeId !== me.id && !task.scheduledAt) await notify([task.assigneeId], { ...message, type: 'task_comment' });
  if (task.createdById && task.createdById !== me.id && task.createdById !== task.assigneeId) await notify([task.createdById], { ...message, type: 'task_reply' });
  res.status(201).json({ comment: commentDto(comment) });
}));

// --- Items: the explanation (brief) and the proof ----------------------------------------------

type ItemScope = Pick<TaskItem, 'taskId' | 'role' | 'submissionId'>;

async function itemScope(req: Request, res: Response, db: Prisma.TransactionClient, task: TaskWithPeople): Promise<ItemScope | null> {
  const role = req.query.role === 'proof' ? 'PROOF' : req.query.role === 'brief' ? 'BRIEF' : null;
  if (!role) { res.status(400).json({ error: 'Say whether this is for the task or for the proof.' }); return null; }
  if (task.status === 'APPROVED') { res.status(409).json({ error: 'This task is already approved.' }); return null; }
  if (role === 'BRIEF') {
    if (!canManageTask(req.user!, task)) { res.status(403).json({ error: 'Only the person who gave the task, or the Super Admin, can change it.' }); return null; }
    return { taskId: task.id, role, submissionId: null };
  }
  if (task.assigneeId !== req.user!.id) { res.status(403).json({ error: 'Only the person the task is for can change proof.' }); return null; }
  if (task.scheduledAt) { res.status(409).json({ error: 'This task has not been assigned yet.' }); return null; }
  if ((task.status === 'PENDING' || task.status === 'REJECTED') && pastDue(task)) { res.status(409).json({ error: PAST_DUE }); return null; }
  const submissionId = req.query.submissionId;
  if (task.status !== 'SUBMITTED' && submissionId === undefined) return { taskId: task.id, role, submissionId: null };
  if (task.status === 'SUBMITTED' && typeof submissionId === 'string') {
    const latest = await db.taskSubmission.findFirst({ where: { taskId: task.id }, orderBy: { attempt: 'desc' }, select: { id: true, decision: true } });
    if (latest?.id === submissionId && latest.decision === null) return { taskId: task.id, role, submissionId };
  }
  res.status(409).json({ error: 'The proof status changed. Reopen the task to see the latest version.' });
  return null;
}

function changeItems<T>(req: Request, res: Response, change: (db: Prisma.TransactionClient, scope: ItemScope) => Promise<T | null>, timeout?: number) {
  return withTaskLock(req, res, async (db, task) => {
    const scope = await itemScope(req, res, db, task);
    if (!scope) return null;
    const result = await change(db, scope);
    if (result !== null && (scope.submissionId || scope.role === 'BRIEF')) {
      await db.task.update({ where: { id: task.id }, data: { updatedAt: nextVersion(task) } });
    }
    return result;
  }, timeout);
}

async function checkRoom(db: Prisma.TransactionClient, scope: ItemScope, res: Response): Promise<boolean> {
  const count = await db.taskItem.count({ where: scope });
  if (count >= MAX_ITEMS) { res.status(400).json({ error: `You can add up to ${MAX_ITEMS} items.` }); return false; }
  return true;
}

const textItem = z.object({ kind: z.literal('text'), text: z.string().trim().min(1, 'Write something first.').max(4000, 'Keep each text under 4000 characters.') });
const itemDescription = z.string().trim().max(240, 'Keep the material description under 240 characters.').optional();
const linkItem = z.object({
  kind: z.literal('link'),
  description: itemDescription,
  url: z.string().trim().max(500, 'That link is too long.').refine((v) => {
    try { return ['http:', 'https:'].includes(new URL(v).protocol); } catch { return false; }
  }, 'Enter a full link that starts with http:// or https://'),
});

tasksRouter.post('/link-preview', rateLimit({
  windowMs: 60_000,
  limit: 60,
  keyGenerator: (req) => req.user!.id,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
}), mutation(async (req, res) => {
  const parsed = linkItem.safeParse({ kind: 'link', url: req.body?.url });
  if (!parsed.success) return res.status(400).json({ error: 'Enter a valid link.' });
  res.json({ preview: await getLinkPreview(parsed.data.url) });
}));

tasksRouter.post('/:id/items', mutation(async (req, res) => {
  const parsed = z.discriminatedUnion('kind', [textItem, linkItem]).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check what you entered.' });
  const d = parsed.data;
  const item = await changeItems(req, res, async (db, scope) => {
    if (!(await checkRoom(db, scope, res))) return null;
    return db.taskItem.create({ data: d.kind === 'text' ? { ...scope, kind: 'TEXT', text: d.text } : { ...scope, kind: 'LINK', url: d.url, description: d.description || null } });
  });
  if (item) res.status(201).json({ item: itemDto(item) });
}));

tasksRouter.patch('/:id/items/:itemId', mutation(async (req, res) => {
  const parsed = z.discriminatedUnion('kind', [textItem, linkItem]).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check what you entered.' });
  const d = parsed.data;
  const item = await changeItems(req, res, async (db, scope) => {
    const kind = d.kind === 'text' ? 'TEXT' : 'LINK';
    const id = String(req.params.itemId);
    const current = await db.taskItem.findFirst({ where: { ...scope, id, kind }, select: { id: true } });
    if (!current) { res.status(404).json({ error: 'Item not found.' }); return null; }
    return db.taskItem.update({ where: { id }, data: d.kind === 'text' ? { text: d.text } : { url: d.url, description: d.description === undefined ? undefined : d.description || null } });
  });
  if (item) res.json({ item: itemDto(item) });
}));

const rawFile = express.raw({ type: (req) => FILE_TYPES.has(uploadType(req)), limit: MAX_FILE_BYTES });

function uploadData(req: Request, res: Response) {
  const body = rawBody(req);
  if (!body) {
    res.status(400).json({ error: 'Choose a nonempty image, audio, video, PDF, text, Office document or zip file.' });
    return null;
  }
  const fileName = String(req.query.name ?? 'file').replace(/[\\/\r\n"]/g, '_').trim().slice(0, 120) || 'file';
  return { fileName, contentType: uploadType(req), size: body.length, data: new Uint8Array(body) };
}

const materialId = z.string().uuid();
const materialItem = z.discriminatedUnion('kind', [
  textItem.extend({ id: materialId }),
  linkItem.extend({ id: materialId.optional() }),
  z.object({ kind: z.literal('file'), id: materialId.optional(), uploadId: materialId.optional(), description: itemDescription }),
]);

/** The task material as plain text, to tell whether a save really changed anything. */
async function materialSnapshot(db: Prisma.TransactionClient, taskId: string) {
  const rows = await db.taskItem.findMany({
    where: { taskId, role: 'BRIEF', submissionId: null }, orderBy: { createdAt: 'asc' },
    select: { id: true, kind: true, text: true, url: true, description: true, fileName: true, size: true },
  });
  return JSON.stringify(rows);
}

async function saveMaterial(db: Prisma.TransactionClient, taskId: string, ownerId: string, items: z.infer<typeof materialItem>[]) {
  const scope = { taskId, role: 'BRIEF' as const, submissionId: null };
  const current = await db.taskItem.findMany({ where: scope, select: { id: true, kind: true } });
  const existing = new Map(current.map((item) => [item.id, item.kind.toLowerCase()]));
  const itemIds = items.flatMap((item) => item.id ? [item.id] : []);
  const uploadIds = items.flatMap((item) => item.kind === 'file' && item.uploadId ? [item.uploadId] : []);
  if (new Set(itemIds).size !== itemIds.length || new Set(uploadIds).size !== uploadIds.length ||
      items.some((item) => item.id && existing.get(item.id) !== item.kind) ||
      items.some((item) => item.kind === 'file' && !item.id && !item.uploadId)) return false;

  const uploads = await db.taskMaterialUpload.findMany({
    where: { id: { in: uploadIds }, taskId, ownerId, expiresAt: { gt: new Date() } },
    select: { id: true, fileName: true, contentType: true, size: true },
  });
  if (uploads.length !== uploadIds.length) return false;
  const files = new Map(uploads.map(({ id, ...metadata }) => [id, metadata]));

  await db.taskItem.deleteMany({ where: { ...scope, id: { notIn: itemIds } } });
  const addedAt = Date.now();
  for (const [index, item] of items.entries()) {
    const file = item.kind === 'file' && item.uploadId ? files.get(item.uploadId) : undefined;
    const changes = item.kind === 'text' ? { text: item.text }
      : item.kind === 'link' ? { url: item.url, description: item.description || null }
      : { ...file, description: item.description || null };
    const saved = item.id
      ? await db.taskItem.update({ where: { id: item.id }, data: changes, select: { id: true } })
      : await db.taskItem.create({ data: { ...scope, ...changes, kind: item.kind === 'file' ? 'FILE' : 'LINK', createdAt: new Date(addedAt + index) }, select: { id: true } });
    if (item.kind === 'file' && item.uploadId) {
      // Hand the staged file over within PostgreSQL (its key, or its bytes for older rows), never loading it into the API.
      const copied = await db.$executeRaw`INSERT INTO "TaskFile" ("itemId", "data", "storageKey")
        SELECT ${saved.id}, "data", "storageKey" FROM "TaskMaterialUpload" WHERE "id" = ${item.uploadId}
        ON CONFLICT ("itemId") DO UPDATE SET "data" = EXCLUDED."data", "storageKey" = EXCLUDED."storageKey"`;
      if (copied !== 1) throw new Error('Staged material expired while saving.');
    }
  }
  await db.taskMaterialUpload.deleteMany({ where: { id: { in: uploadIds }, taskId, ownerId } });
  return true;
}

tasksRouter.patch('/:id', mutation(async (req, res) => {
  if (!requireManagerHere(req, res)) return;
  const parsed = z.object({
    title, description, dueDate: dueDate.nullable(), reviewVersion: z.string().datetime().optional(),
    scheduledAt: scheduledTime.nullable().optional(),
    material: z.array(materialItem).max(MAX_ITEMS).optional(),
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check the form and try again.' });
  const d = parsed.data;
  const saved = await withTaskLock(req, res, async (db, task) => {
    if ((d.material || d.reviewVersion || d.scheduledAt !== undefined) && d.reviewVersion !== task.updatedAt.toISOString()) {
      res.status(409).json({ error: 'This task changed while you were editing. Reopen the editor to see the latest version.' });
      return null;
    }
    if (d.scheduledAt !== undefined && !task.scheduledAt) {
      res.status(409).json({ error: 'This task has already been assigned.' });
      return null;
    }
    const scheduledAt = d.scheduledAt === undefined ? task.scheduledAt : d.scheduledAt ? new Date(d.scheduledAt) : null;
    if (task.status === 'APPROVED') { res.status(409).json({ error: 'An approved task cannot be edited.' }); return null; }
    const problem = scheduleProblem(scheduledAt, d.dueDate, d.scheduledAt !== undefined);
    if (problem) { res.status(400).json({ error: problem }); return null; }
    const materialBefore = d.material ? await materialSnapshot(db, task.id) : '';
    if (d.material && (!(await saveMaterial(db, task.id, req.user!.id, d.material)))) {
      res.status(409).json({ error: 'The material could not be saved. Check the task status and selected files, then try again.' });
      return null;
    }
    const changed: string[] = [];
    if (d.title !== task.title) changed.push('title');
    if (d.description !== (task.description ?? '')) changed.push('description');
    if (dateOnly(task.dueDate) !== (d.dueDate ?? null)) changed.push('due date');
    if (scheduledAt?.getTime() !== task.scheduledAt?.getTime()) changed.push('assignment time');
    if (d.material && materialBefore !== await materialSnapshot(db, task.id)) changed.push('material');
    const assignNow = !!task.scheduledAt && d.scheduledAt === null;
    const saved = await db.task.update({
      where: { id: task.id },
      data: {
        title: d.title, description: d.description || null, dueDate: d.dueDate ? new Date(`${d.dueDate}T00:00:00Z`) : null, updatedAt: nextVersion(task),
        scheduledAt, scheduleReady: d.scheduledAt === undefined ? undefined : true, assignedAt: assignNow ? new Date() : undefined,
      },
      include: PEOPLE,
    });
    if (assignNow && saved.assigneeId !== saved.createdById) {
      await db.notification.create({ data: { userId: saved.assigneeId, ...taskAssignmentNotification(saved) } });
    }
    // Once the task has reached the assignee, every change is written down for them and for managers.
    if (changed.length && !task.scheduledAt) {
      const summary = changed.join(', ');
      await db.taskEdit.create({ data: { taskId: task.id, editedById: req.user!.id, editedByName: req.user!.name, summary: summary[0].toUpperCase() + summary.slice(1) } });
    }
    return saved;
  }, 30_000);
  if (saved) res.json({ task: await fullDto(saved) });
}));

tasksRouter.put('/:id/material-files/:uploadId', (req, res, next) => {
  if (requireManagerHere(req, res)) next();
}, rawFile, mutation(async (req, res) => {
  const parsed = materialId.safeParse(req.params.uploadId);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid draft upload.' });
  const upload = uploadData(req, res);
  if (!upload) return;
  const id = parsed.data;
  const ownerId = req.user!.id;
  if (!(await companyRoom(res, upload.size))) return;
  await prisma.taskMaterialUpload.deleteMany({ where: { expiresAt: { lte: new Date() } } });
  const saved = await withTaskLock(req, res, async (db, task) => {
    if (task.status === 'APPROVED') { res.status(409).json({ error: 'This task is already approved.' }); return null; }
    const scope = { taskId: task.id, ownerId };
    const current = await db.taskMaterialUpload.findUnique({ where: { id }, select: { taskId: true, ownerId: true } });
    if (current && (current.taskId !== scope.taskId || current.ownerId !== ownerId)) {
      res.status(409).json({ error: 'That draft upload is not available.' });
      return null;
    }
    if (!current && await db.taskMaterialUpload.count({ where: scope }) >= MAX_ITEMS) {
      res.status(400).json({ error: 'You can stage up to 20 files per task.' });
      return null;
    }
    const { data: bytes, ...metadata } = upload;
    const data = { ...metadata, ...await storeFile(`tasks/${task.id}`, bytes, metadata.contentType), expiresAt: new Date(Date.now() + 3_600_000) };
    return db.taskMaterialUpload.upsert({ where: { id }, create: { ...scope, ...data, id }, update: data, select: { id: true } });
  }, 30_000);
  if (saved) res.status(204).end();
}));

tasksRouter.delete('/:id/material-files', mutation(async (req, res) => {
  if (!requireManagerHere(req, res)) return;
  const ids = z.array(materialId).max(MAX_ITEMS).safeParse(req.body?.uploadIds);
  if (!ids.success) return res.status(400).json({ error: 'Invalid draft uploads.' });
  await prisma.taskMaterialUpload.deleteMany({ where: { taskId: req.params.id, ownerId: req.user!.id, id: { in: ids.data } } });
  res.status(204).end();
}));

tasksRouter.put('/:id/files/:itemId?', rawFile, mutation(async (req, res) => {
  const upload = uploadData(req, res);
  if (!upload) return;
  const description = itemDescription.safeParse(req.query.description);
  if (!description.success) return res.status(400).json({ error: description.error.issues[0].message });
  if (!(await companyRoom(res, upload.size))) return;
  const { data: bytes, ...metadata } = upload;
  const data = { ...metadata, description: description.data === undefined ? undefined : description.data || null };
  const itemId = req.params.itemId;
  const item = await changeItems(req, res, async (db, scope) => {
    if (itemId) {
      const current = await db.taskItem.findFirst({ where: { ...scope, id: itemId, kind: 'FILE' }, select: { id: true } });
      if (!current) { res.status(404).json({ error: 'File not found.' }); return null; }
      const stored = await storeFile(`tasks/${scope.taskId}`, bytes, metadata.contentType);
      return db.taskItem.update({ where: { id: itemId }, data: { ...data, file: { upsert: { create: stored, update: stored } } } });
    }
    if (!(await checkRoom(db, scope, res))) return null;
    const stored = await storeFile(`tasks/${scope.taskId}`, bytes, metadata.contentType);
    return db.taskItem.create({ data: { ...scope, ...data, kind: 'FILE', file: { create: stored } } });
  }, 30_000);
  if (item) res.status(itemId ? 200 : 201).json({ item: itemDto(item) });
}));

tasksRouter.delete('/:id/items/:itemId', mutation(async (req, res) => {
  const removed = await changeItems(req, res, async (db, scope) => {
    const where = { ...scope, id: String(req.params.itemId) };
    if (!(await db.taskItem.findFirst({ where, select: { id: true } }))) {
      res.status(404).json({ error: 'Item not found.' });
      return null;
    }
    if (scope.submissionId && await db.taskItem.count({ where: scope }) <= 1) {
      res.status(409).json({ error: 'Keep at least one item in submitted proof.' });
      return null;
    }
    await db.taskItem.delete({ where: { id: where.id } });
    return true;
  });
  if (removed) res.status(204).end();
}));

tasksRouter.get('/:id/items/:itemId/file', async (req, res) => {
  const task = await load(req, res);
  if (!task) return;
  const item = await prisma.taskItem.findFirst({ where: { id: String(req.params.itemId), taskId: task.id, kind: 'FILE' }, include: { file: true } });
  if (!item?.file || !item.contentType) return res.status(404).json({ error: 'File not found.' });
  const data = await readStoredFile(item.file.storageKey, item.file.data);
  if (!data) return res.status(404).json({ error: 'File not found.' });
  const type = item.contentType;
  res.setHeader('Content-Type', type);
  res.setHeader('Content-Disposition', `${INLINE(type) ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(item.fileName ?? 'file')}`);
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Accept-Ranges', 'bytes');
  // Audio and video players ask for slices so they can skip ahead.
  const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, data.length - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1;
    if (start > end || start >= data.length) {
      res.setHeader('Content-Range', `bytes */${data.length}`);
      return res.status(416).end();
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${data.length}`);
    return res.send(data.subarray(start, end + 1));
  }
  return res.send(data);
});

// --- Hand in proof, review ---------------------------------------------------------------------

const proofNote = z.string().trim().max(1000, 'Keep the note under 1000 characters.');

tasksRouter.patch('/:id/proof-note', mutation(async (req, res) => {
  const parsed = z.object({ note: proofNote }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check the note.' });
  if (req.query.role !== 'proof' || typeof req.query.submissionId !== 'string') return res.status(400).json({ error: 'Choose the proof submission to edit.' });
  const { note } = parsed.data;
  const saved = await changeItems(req, res, async (db, scope) => {
    if (!scope.submissionId) return null;
    return db.taskSubmission.update({ where: { id: scope.submissionId }, data: { note: note || null }, select: { id: true } });
  });
  if (saved) res.json({ note });
}));

tasksRouter.post('/:id/submit', mutation(async (req, res) => {
  const parsed = z.object({ note: proofNote.optional().default('') }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check the note.' });
  const saved = await withTaskLock(req, res, async (db, task) => {
    if (task.assigneeId !== req.user!.id) { res.status(403).json({ error: 'Only the person the task is for can hand in proof.' }); return null; }
    if (task.scheduledAt) { res.status(409).json({ error: 'This task has not been assigned yet.' }); return null; }
    if (task.status !== 'PENDING' && task.status !== 'REJECTED') { res.status(409).json({ error: 'This task is not waiting for proof.' }); return null; }
    if (pastDue(task)) { res.status(409).json({ error: PAST_DUE }); return null; }
    const draft = await db.taskItem.findMany({ where: { taskId: task.id, role: 'PROOF', submissionId: null }, select: { id: true } });
    if (draft.length === 0) { res.status(400).json({ error: 'Add some proof first: text, a link or a file.' }); return null; }
    const attempts = await db.taskSubmission.count({ where: { taskId: task.id } });
    await db.taskSubmission.create({
      data: { taskId: task.id, attempt: attempts + 1, note: parsed.data.note || null, items: { connect: draft.map((i) => ({ id: i.id })) } },
    });
    return db.task.update({ where: { id: task.id }, data: { status: 'SUBMITTED', completedAt: null, updatedAt: nextVersion(task) }, include: PEOPLE });
  });
  if (!saved) return;
  // Only those who can decide are told: the person who gave the task and the Super Admin.
  const reviewers = await prisma.user.findMany({
    where: { id: { not: req.user!.id }, OR: [{ role: { equals: 'Founder', mode: 'insensitive' } }, ...(saved.createdById ? [{ id: saved.createdById }] : [])] },
    select: { id: true },
  });
  await notify(reviewers.map((r) => r.id), { type: 'task_submitted', title: `${req.user!.name} handed in proof`, body: `${taskCode(saved.number)} · ${saved.title}`, link: `/tasks/${saved.id}` });
  res.json({ task: await fullDto(saved) });
}));

tasksRouter.post('/:id/review', mutation(async (req, res) => {
  if (!requireManagerHere(req, res)) return;
  const parsed = z
    .object({ decision: z.enum(['approve', 'reject']), note: proofNote.optional().default(''), reviewVersion: z.string().datetime() })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check the decision.' });
  const { decision, note, reviewVersion } = parsed.data;
  if (decision === 'reject' && !note) return res.status(400).json({ error: 'Tell them what is missing, so they know what to add.' });
  const approved = decision === 'approve';
  const saved = await withTaskLock(req, res, async (db, task) => {
    if (task.assigneeId === req.user!.id) { res.status(403).json({ error: 'Someone else has to review your own task.' }); return null; }
    if (!canManageTask(req.user!, task)) { res.status(403).json({ error: 'Only the person who gave this task, or the Super Admin, can review it.' }); return null; }
    if (task.status !== 'SUBMITTED') { res.status(409).json({ error: 'There is no proof waiting for a decision.' }); return null; }
    if (task.updatedAt.toISOString() !== reviewVersion) { res.status(409).json({ error: 'The task changed. Check the latest proof before reviewing.' }); return null; }
    const latest = await db.taskSubmission.findFirst({ where: { taskId: task.id }, orderBy: { attempt: 'desc' } });
    if (!latest || latest.decision) { res.status(409).json({ error: 'There is no proof waiting for a decision.' }); return null; }
    await db.taskSubmission.update({
      where: { id: latest.id },
      data: { decision: approved ? 'APPROVED' : 'REJECTED', reviewNote: note || null, reviewedById: req.user!.id, reviewedAt: new Date() },
    });
    return db.task.update({ where: { id: task.id }, data: { status: approved ? 'APPROVED' : 'REJECTED', completedAt: approved ? new Date() : null, updatedAt: nextVersion(task) }, include: PEOPLE });
  });
  if (!saved) return;
  await notify([saved.assigneeId], {
    type: approved ? 'task_approved' : 'task_rejected',
    title: approved ? 'Your task was approved' : 'Your task needs more proof',
    body: approved ? `${taskCode(saved.number)} · ${saved.title}` : `${taskCode(saved.number)} · ${saved.title}: ${note}`,
    link: `/tasks/${saved.id}`,
  });
  res.json({ task: await fullDto(saved) });
}));
