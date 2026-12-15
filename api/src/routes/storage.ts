import express, { Router } from 'express';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { StorageFile, StorageFolder } from '@prisma/client';
import { z } from 'zod';
import { requireAuth } from '../auth';
import { deleteBlobs, getBlob, newKey, putBlob } from '../blobStore';
import { rawBody } from '../rawBody';
import { prisma } from '../db';
import { notifyManagers } from '../notify';
import { FILE_TYPES, INLINE, uploadType } from '../fileTypes';
import { isManagerRole, isSuperAdmin } from '../roles';
import { PERSONAL_QUOTA_BYTES, SHARED_QUOTA_BYTES, canAdd, canChange, canCopy, canView, freeName } from '../storageAccess';
import type { StorageNode, StorageScope } from '../storageAccess';

/* Storage. Everyone has a personal space and there is one shared space. Managers can look into anyone's personal space
   (read only, and every visit is logged). See storageAccess.ts for the rules. */

export const storageRouter = Router();
storageRouter.use(requireAuth);

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_DEPTH = 8;
const NOT_FOUND = { error: 'Not found.' };

const wrap = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

const nameSchema = z.string().trim().min(1, 'Enter a name.').max(120, 'That name is too long.')
  .refine((s) => !/[\\/\r\n"\u0000-\u001f]/.test(s), 'A name cannot contain / \\ or quotes.')
  .refine((s) => s !== '.' && s !== '..', 'Choose a different name.');

const audit = (actorId: string, targetId: string, action: string) =>
  prisma.auditLog.create({ data: { actorId, targetId, action } }).catch(() => undefined);

const nodeOf = (x: StorageFolder | StorageFile): StorageNode => ({
  scope: x.scope,
  ownerId: x.ownerId,
  createdById: 'uploadedById' in x ? x.uploadedById : x.createdById,
});

/** The place (a folder, or the top of a personal or shared space) a request is about. */
type Place = { scope: StorageScope; ownerId: string | null; folder: StorageFolder | null };

async function resolvePlace(req: Request, res: Response, input: { folderId?: unknown; scope?: unknown; userId?: unknown }): Promise<Place | null> {
  const me = req.user!;
  if (typeof input.folderId === 'string' && input.folderId) {
    const folder = await prisma.storageFolder.findUnique({ where: { id: input.folderId } });
    if (!folder || !canView(me, folder)) { res.status(404).json(NOT_FOUND); return null; }
    return { scope: folder.scope, ownerId: folder.ownerId, folder };
  }
  if (input.scope === 'shared') return { scope: 'SHARED', ownerId: null, folder: null };
  if (input.scope === 'personal') {
    const ownerId = typeof input.userId === 'string' && input.userId ? input.userId : me.id;
    if (ownerId !== me.id) {
      if (!isSuperAdmin(me.role) || !(await prisma.user.findUnique({ where: { id: ownerId }, select: { id: true } }))) {
        res.status(404).json(NOT_FOUND);
        return null;
      }
    }
    return { scope: 'PERSONAL', ownerId, folder: null };
  }
  res.status(400).json({ error: 'Choose personal or shared storage.' });
  return null;
}

const placeWhere = (p: Place) => ({ scope: p.scope, ownerId: p.ownerId });

const folderNames = async (p: Place, parentId: string | null, except?: string) =>
  new Set((await prisma.storageFolder.findMany({ where: { ...placeWhere(p), parentId, NOT: except ? { id: except } : undefined }, select: { name: true } })).map((f) => f.name.toLowerCase()));
const fileNames = async (p: Place, folderId: string | null, except?: string) =>
  new Set((await prisma.storageFile.findMany({ where: { ...placeWhere(p), folderId, NOT: except ? { id: except } : undefined }, select: { name: true } })).map((f) => f.name.toLowerCase()));

/** Names from the top down, ending with this folder. */
async function pathTo(folder: StorageFolder | null) {
  const trail: { id: string; name: string }[] = [];
  let cur = folder;
  for (let i = 0; cur && i < 50; i += 1) {
    trail.unshift({ id: cur.id, name: cur.name });
    cur = cur.parentId ? await prisma.storageFolder.findUnique({ where: { id: cur.parentId } }) : null;
  }
  return trail;
}

const personName = async (ids: (string | null)[]) => {
  const list = [...new Set(ids.filter((x): x is string => !!x))];
  const users = list.length ? await prisma.user.findMany({ where: { id: { in: list } }, select: { id: true, name: true } }) : [];
  return new Map(users.map((u) => [u.id, u.name]));
};

// --- Browse --------------------------------------------------------------------------------------

storageRouter.get('/browse', wrap(async (req, res) => {
  const me = req.user!;
  const place = await resolvePlace(req, res, req.query);
  if (!place) return;
  const parentId = place.folder?.id ?? null;
  const [folders, files] = await Promise.all([
    prisma.storageFolder.findMany({ where: { ...placeWhere(place), parentId }, orderBy: { name: 'asc' } }),
    prisma.storageFile.findMany({ where: { ...placeWhere(place), folderId: parentId }, orderBy: { name: 'asc' } }),
  ]);
  // What is inside each folder, so its icon can show it: the newest image, else the newest file.
  const inside = folders.length ? await prisma.storageFile.findMany({ where: { folderId: { in: folders.map((f) => f.id) } }, orderBy: { createdAt: 'desc' }, select: { id: true, name: true, contentType: true, size: true, folderId: true } }) : [];
  const peek = new Map<string, (typeof inside)[number]>();
  for (const f of inside) {
    const have = peek.get(f.folderId!);
    const image = /^image\/(png|jpe?g|gif|webp|avif|bmp)/.test(f.contentType);
    if (!have || (image && !/^image\//.test(have.contentType))) peek.set(f.folderId!, f);
  }
  const names = await personName([...folders.map((f) => f.createdById), ...files.map((f) => f.uploadedById), place.ownerId]);
  const node: StorageNode = { scope: place.scope, ownerId: place.ownerId };
  if (place.scope === 'PERSONAL' && place.ownerId !== me.id && !place.folder) await audit(me.id, place.ownerId!, 'view_storage');
  let usage: { bytes: number; quota: number } | null = null;
  {
    const sum = await prisma.storageFile.aggregate({ where: placeWhere(place), _sum: { size: true } });
    usage = { bytes: sum._sum.size ?? 0, quota: place.scope === 'PERSONAL' ? PERSONAL_QUOTA_BYTES : SHARED_QUOTA_BYTES };
  }
  res.json({
    scope: place.scope.toLowerCase(),
    owner: place.ownerId ? { id: place.ownerId, name: names.get(place.ownerId) ?? '' } : null,
    folder: place.folder ? { id: place.folder.id, name: place.folder.name } : null,
    path: await pathTo(place.folder),
    canAdd: canAdd(me, node),
    usage,
    folders: folders.map((f) => ({ id: f.id, name: f.name, createdAt: f.createdAt.toISOString(), createdBy: f.createdById ? names.get(f.createdById) ?? null : null, canChange: canChange(me, f), peek: peek.has(f.id) ? { id: peek.get(f.id)!.id, name: peek.get(f.id)!.name, type: peek.get(f.id)!.contentType, size: peek.get(f.id)!.size } : null })),
    files: files.map((f) => ({ id: f.id, name: f.name, type: f.contentType, size: f.size, createdAt: f.createdAt.toISOString(), uploadedBy: f.uploadedById ? names.get(f.uploadedById) ?? null : null, canChange: canChange(me, nodeOf(f)) })),
  });
}));

/** Everything this person uploaded, anywhere, as one flat list. Newest first. */
storageRouter.get('/mine', wrap(async (req, res) => {
  const me = req.user!;
  const files = await prisma.storageFile.findMany({ where: { uploadedById: me.id, OR: [{ scope: 'SHARED' }, { ownerId: me.id }] }, orderBy: { updatedAt: 'desc' }, include: { folder: { select: { name: true } } } });
  res.json({
    files: files.map((f) => ({
      id: f.id, name: f.name, type: f.contentType, size: f.size,
      createdAt: f.createdAt.toISOString(), updatedAt: f.updatedAt.toISOString(),
      place: `${f.scope === 'SHARED' ? 'Shared' : 'My storage'}${f.folder ? ` / ${f.folder.name}` : ''}`,
    })),
  });
}));

/** Managers: how much each person keeps in their personal space, and how much the organization keeps in Shared. */
storageRouter.get('/overview', wrap(async (req, res) => {
  if (!isManagerRole(req.user!.role)) return res.status(403).json({ error: 'You do not have access to this.' });
  const [users, personal, shared] = await Promise.all([
    prisma.user.findMany({ select: { id: true, name: true, role: true, photoUpdatedAt: true } }),
    prisma.storageFile.groupBy({ by: ['ownerId'], where: { scope: 'PERSONAL' }, _sum: { size: true }, _count: true }),
    prisma.storageFile.aggregate({ where: { scope: 'SHARED' }, _sum: { size: true }, _count: true }),
  ]);
  const byOwner = new Map(personal.map((s) => [s.ownerId, s]));
  const people = users.map((u) => ({
    id: u.id, name: u.name, role: u.role, photoVersion: u.photoUpdatedAt ? u.photoUpdatedAt.getTime() : null,
    files: byOwner.get(u.id)?._count ?? 0, bytes: byOwner.get(u.id)?._sum.size ?? 0,
  })).sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name));
  res.json({ quota: PERSONAL_QUOTA_BYTES, shared: { files: shared._count, bytes: shared._sum.size ?? 0, quota: SHARED_QUOTA_BYTES }, people });
}));

/** Managers: everyone, with how much they keep in their personal space. */
storageRouter.get('/people', wrap(async (req, res) => {
  if (!isSuperAdmin(req.user!.role)) return res.status(403).json({ error: 'You do not have access to this.' });
  const [users, sums] = await Promise.all([
    prisma.user.findMany({ select: { id: true, name: true, email: true, role: true, photoUpdatedAt: true }, orderBy: { name: 'asc' } }),
    prisma.storageFile.groupBy({ by: ['ownerId'], where: { scope: 'PERSONAL' }, _sum: { size: true }, _count: true }),
  ]);
  const byOwner = new Map(sums.map((s) => [s.ownerId, s]));
  res.json({
    quota: PERSONAL_QUOTA_BYTES,
    people: users.map((u) => ({
      id: u.id, name: u.name, email: u.email, role: u.role,
      photoVersion: u.photoUpdatedAt ? u.photoUpdatedAt.getTime() : null,
      files: byOwner.get(u.id)?._count ?? 0,
      bytes: byOwner.get(u.id)?._sum.size ?? 0,
    })),
  });
}));

// --- Folders -------------------------------------------------------------------------------------

const folderDto = (f: StorageFolder, me: Request['user'] & object) => ({ id: f.id, name: f.name, createdAt: f.createdAt.toISOString(), createdBy: null, canChange: canChange(me, f) });

storageRouter.post('/folders', express.json({ limit: '2kb' }), wrap(async (req, res) => {
  const me = req.user!;
  const name = nameSchema.safeParse(req.body?.name);
  if (!name.success) return res.status(400).json({ error: name.error.issues[0].message });
  const place = await resolvePlace(req, res, { folderId: req.body?.parentId, scope: req.body?.scope });
  if (!place) return;
  if (!canAdd(me, { scope: place.scope, ownerId: place.ownerId })) return res.status(403).json({ error: 'You cannot add to this space.' });
  if ((await pathTo(place.folder)).length >= MAX_DEPTH) return res.status(400).json({ error: `Folders can go ${MAX_DEPTH} levels deep.` });
  if ((await folderNames(place, place.folder?.id ?? null)).has(name.data.toLowerCase())) return res.status(409).json({ error: 'A folder with this name already exists here.' });
  const folder = await prisma.storageFolder.create({ data: { name: name.data, scope: place.scope, ownerId: place.ownerId, parentId: place.folder?.id ?? null, createdById: me.id } });
  res.status(201).json({ folder: folderDto(folder, me) });
}));

async function ownFolder(req: Request, res: Response) {
  const folder = await prisma.storageFolder.findUnique({ where: { id: String(req.params.id) } });
  if (!folder || !canView(req.user!, folder)) { res.status(404).json(NOT_FOUND); return null; }
  if (!canChange(req.user!, folder)) { res.status(403).json({ error: 'You cannot change this.' }); return null; }
  return folder;
}

const changeBody = z.object({ name: nameSchema.optional(), parentId: z.string().uuid().nullable().optional() });

storageRouter.patch('/folders/:id', express.json({ limit: '2kb' }), wrap(async (req, res) => {
  const folder = await ownFolder(req, res);
  if (!folder) return;
  const parsed = changeBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const place: Place = { scope: folder.scope, ownerId: folder.ownerId, folder: null };
  let parentId = folder.parentId;
  if (parsed.data.parentId !== undefined) {
    parentId = parsed.data.parentId;
    if (parentId) {
      const target = await prisma.storageFolder.findUnique({ where: { id: parentId } });
      if (!target || target.scope !== folder.scope || target.ownerId !== folder.ownerId) return res.status(404).json(NOT_FOUND);
      const trail = await pathTo(target);
      if (trail.some((t) => t.id === folder.id)) return res.status(400).json({ error: 'A folder cannot go inside itself.' });
      if (trail.length >= MAX_DEPTH) return res.status(400).json({ error: `Folders can go ${MAX_DEPTH} levels deep.` });
    }
  }
  const name = parsed.data.name ?? folder.name;
  if ((await folderNames(place, parentId, folder.id)).has(name.toLowerCase())) return res.status(409).json({ error: 'A folder with this name already exists there.' });
  const saved = await prisma.storageFolder.update({ where: { id: folder.id }, data: { name, parentId } });
  res.json({ folder: folderDto(saved, req.user!) });
}));

storageRouter.delete('/folders/:id', wrap(async (req, res) => {
  const folder = await ownFolder(req, res);
  if (!folder) return;
  // Everything inside, however deep: the database removes the rows with the folder, the bytes are removed here.
  const ids = [folder.id];
  for (let level = [folder.id]; level.length;) {
    level = (await prisma.storageFolder.findMany({ where: { parentId: { in: level } }, select: { id: true } })).map((f) => f.id);
    ids.push(...level);
  }
  const keys = (await prisma.storageFile.findMany({ where: { folderId: { in: ids } }, select: { storageKey: true } })).map((f) => f.storageKey);
  await prisma.storageFolder.delete({ where: { id: folder.id } });
  await deleteBlobs(keys).catch((err) => console.error('Could not remove stored files', err));
  res.status(204).end();
}));

// --- Files ---------------------------------------------------------------------------------------

const rawFile = express.raw({ type: (req) => FILE_TYPES.has(uploadType(req)), limit: MAX_FILE_BYTES });

storageRouter.put('/files', rawFile, wrap(async (req, res) => {
  const me = req.user!;
  const body = rawBody(req);
  if (!body) return res.status(400).json({ error: 'Choose a nonempty image, audio, video, PDF, text, Office document or zip file.' });
  const name = nameSchema.safeParse(String(req.query.name ?? '').replace(/[\\/\r\n"]/g, '_'));
  if (!name.success) return res.status(400).json({ error: name.error.issues[0].message });
  const place = await resolvePlace(req, res, req.query);
  if (!place) return;
  if (!place.folder) return res.status(400).json({ error: 'Open or create a folder first, then upload into it.' });
  if (!canAdd(me, { scope: place.scope, ownerId: place.ownerId })) return res.status(403).json({ error: 'You cannot add to this space.' });
  if (place.scope === 'PERSONAL') {
    const used = (await prisma.storageFile.aggregate({ where: { scope: 'PERSONAL', ownerId: place.ownerId }, _sum: { size: true } }))._sum.size ?? 0;
    if (used + body.length > PERSONAL_QUOTA_BYTES) return res.status(400).json({ error: `Your personal storage is full (${PERSONAL_QUOTA_BYTES / 1024 / 1024 / 1024} GB). Delete something first.` });
  } else {
    const used = (await prisma.storageFile.aggregate({ where: { scope: 'SHARED' }, _sum: { size: true } }))._sum.size ?? 0;
    if (used + body.length > SHARED_QUOTA_BYTES) return res.status(400).json({ error: `Shared storage is full (${SHARED_QUOTA_BYTES / 1024 / 1024 / 1024} GB). Delete something first.` });
  }
  const type = uploadType(req);
  const folderId = place.folder?.id ?? null;
  // The same name twice in one folder is not allowed.
  if ((await fileNames(place, folderId)).has(name.data.toLowerCase())) return res.status(409).json({ error: 'A file with this name already exists here.' });
  const finalName = name.data;
  const key = newKey();
  await putBlob(key, body, type);
  try {
    const file = await prisma.storageFile.create({ data: { name: finalName, contentType: type, size: body.length, storageKey: key, scope: place.scope, ownerId: place.ownerId, folderId, uploadedById: me.id } });
    if (place.scope === 'SHARED') await notifyManagers({ type: 'shared_file_added', title: `${me.name} added a file to Shared storage`, body: file.name, link: `/storage?tab=shared${folderId ? `&folder=${folderId}` : ''}` }, me.id);
    res.status(201).json({ file: { id: file.id, name: file.name, type: file.contentType, size: file.size, createdAt: file.createdAt.toISOString(), uploadedBy: me.name, canChange: true } });
  } catch (err) {
    await deleteBlobs([key]).catch(() => undefined);
    throw err;
  }
}));

async function loadFile(req: Request, res: Response, forChange: boolean) {
  const file = await prisma.storageFile.findUnique({ where: { id: String(req.params.id) } });
  const node = file && nodeOf(file);
  if (!file || !node || !canView(req.user!, node)) { res.status(404).json(NOT_FOUND); return null; }
  if (forChange && !canChange(req.user!, node)) { res.status(403).json({ error: 'You cannot change this.' }); return null; }
  return file;
}

storageRouter.get('/files/:id', wrap(async (req, res) => {
  const file = await loadFile(req, res, false);
  if (!file) return;
  const data = await getBlob(file.storageKey);
  if (!data) return res.status(404).json({ error: 'File not found.' });
  if (file.scope === 'PERSONAL' && file.ownerId !== req.user!.id) await audit(req.user!.id, file.ownerId!, 'download_storage_file');
  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Disposition', `${INLINE(file.contentType) && req.query.download !== '1' ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`);
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('X-Content-Type-Options', 'nosniff');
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
}));

/** Replace a file with a newer version: same name and place, new content. Whoever uploaded it (or may change it) can do this. */
storageRouter.put('/files/:id/content', rawFile, wrap(async (req, res) => {
  const me = req.user!;
  const body = rawBody(req);
  if (!body) return res.status(400).json({ error: 'Choose a nonempty image, audio, video, PDF, text, Office document or zip file.' });
  const file = await prisma.storageFile.findUnique({ where: { id: String(req.params.id) } });
  const node = file && nodeOf(file);
  if (!file || !node || !canView(me, node)) return res.status(404).json(NOT_FOUND);
  if (file.uploadedById !== me.id && !canChange(me, node)) return res.status(403).json({ error: 'You cannot change this.' });
  if (file.scope === 'PERSONAL') {
    const used = (await prisma.storageFile.aggregate({ where: { scope: 'PERSONAL', ownerId: file.ownerId }, _sum: { size: true } }))._sum.size ?? 0;
    if (used - file.size + body.length > PERSONAL_QUOTA_BYTES) return res.status(400).json({ error: `Personal storage is full (${PERSONAL_QUOTA_BYTES / 1024 / 1024 / 1024} GB). Delete something first.` });
  } else {
    const used = (await prisma.storageFile.aggregate({ where: { scope: 'SHARED' }, _sum: { size: true } }))._sum.size ?? 0;
    if (used - file.size + body.length > SHARED_QUOTA_BYTES) return res.status(400).json({ error: `Shared storage is full (${SHARED_QUOTA_BYTES / 1024 / 1024 / 1024} GB). Delete something first.` });
  }
  const type = uploadType(req);
  const key = newKey();
  await putBlob(key, body, type);
  try {
    const saved = await prisma.storageFile.update({ where: { id: file.id }, data: { storageKey: key, contentType: type, size: body.length } });
    if (saved.scope === 'SHARED') await notifyManagers({ type: 'shared_file_replaced', title: `${me.name} replaced a file in Shared storage`, body: saved.name, link: `/storage?tab=shared${saved.folderId ? `&folder=${saved.folderId}` : ''}` }, me.id);
    await deleteBlobs([file.storageKey]).catch((err) => console.error('Could not remove old version', err));
    res.json({ file: { id: saved.id, name: saved.name, size: saved.size, updatedAt: saved.updatedAt.toISOString() } });
  } catch (err) {
    await deleteBlobs([key]).catch(() => undefined);
    throw err;
  }
}));

storageRouter.patch('/files/:id', express.json({ limit: '2kb' }), wrap(async (req, res) => {
  const file = await loadFile(req, res, true);
  if (!file) return;
  const parsed = changeBody.safeParse({ name: req.body?.name, parentId: req.body?.folderId });
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const place: Place = { scope: file.scope, ownerId: file.ownerId, folder: null };
  let folderId = file.folderId;
  if (parsed.data.parentId !== undefined) {
    folderId = parsed.data.parentId;
    if (!folderId) return res.status(400).json({ error: 'Files live inside folders. Choose a folder.' });
    const target = await prisma.storageFolder.findUnique({ where: { id: folderId } });
    if (!target || target.scope !== file.scope || target.ownerId !== file.ownerId) return res.status(404).json(NOT_FOUND);
  }
  const name = parsed.data.name ?? file.name;
  if ((await fileNames(place, folderId, file.id)).has(name.toLowerCase())) return res.status(409).json({ error: 'A file with this name already exists there.' });
  const saved = await prisma.storageFile.update({ where: { id: file.id }, data: { name, folderId } });
  res.json({ file: { id: saved.id, name: saved.name } });
}));

storageRouter.delete('/files/:id', wrap(async (req, res) => {
  const file = await loadFile(req, res, true);
  if (!file) return;
  await prisma.storageFile.delete({ where: { id: file.id } });
  await deleteBlobs([file.storageKey]).catch((err) => console.error('Could not remove stored file', err));
  res.status(204).end();
}));

// --- Move and copy -------------------------------------------------------------------------------

/* One request moves or copies several items, also between My storage and Shared. Each item succeeds or fails on its
   own, so one name clash does not stop the rest. Moving keeps the stored bytes; copying makes new ones. */

const transferBody = z.object({
  mode: z.enum(['move', 'copy']),
  folders: z.array(z.string().uuid()).max(100).default([]),
  files: z.array(z.string().uuid()).max(100).default([]),
  to: z.object({ folderId: z.string().uuid().optional(), scope: z.enum(['personal', 'shared']).optional() }),
});

/** A problem with one item, said to the person. */
class Refused extends Error {}

type Me = NonNullable<Request['user']>;

/** A folder and everything under it, level by level (parents always come before their children). */
async function subtree(root: StorageFolder) {
  const folders = [root];
  let height = 0;
  for (let level = [root.id]; level.length; height += 1) {
    const next: StorageFolder[] = await prisma.storageFolder.findMany({ where: { parentId: { in: level } } });
    folders.push(...next);
    level = next.map((f) => f.id);
  }
  const files = await prisma.storageFile.findMany({ where: { folderId: { in: folders.map((f) => f.id) } } });
  return { folders, files, height };
}

async function assertRoom(place: Place, bytes: number) {
  const quota = place.scope === 'PERSONAL' ? PERSONAL_QUOTA_BYTES : SHARED_QUOTA_BYTES;
  const used = (await prisma.storageFile.aggregate({ where: placeWhere(place), _sum: { size: true } }))._sum.size ?? 0;
  if (used + bytes > quota) throw new Refused(`Not enough space in ${place.scope === 'SHARED' ? 'Shared' : 'My storage'}.`);
}

async function copyBlob(file: StorageFile) {
  const data = await getBlob(file.storageKey);
  if (!data) throw new Refused('The stored file is missing.');
  const key = newKey();
  await putBlob(key, data, file.contentType);
  return key;
}

const fileCopy = (file: StorageFile, me: Me, place: Place, folderId: string, name: string, storageKey: string) =>
  ({ name, contentType: file.contentType, size: file.size, storageKey, scope: place.scope, ownerId: place.ownerId, folderId, uploadedById: me.id });

/** Returns false when there was nothing to do (moved to where it already is). */
async function transferFile(me: Me, id: string, mode: 'move' | 'copy', place: Place) {
  const file = await prisma.storageFile.findUnique({ where: { id } });
  if (!file || !canView(me, nodeOf(file))) throw new Refused('Not found.');
  if (!(mode === 'move' ? canChange : canCopy)(me, nodeOf(file))) throw new Refused(`You cannot ${mode} this.`);
  if (!place.folder) throw new Refused('Files live inside folders. Choose a folder.');
  const folderId = place.folder.id;
  const sameSpace = file.scope === place.scope && file.ownerId === place.ownerId;
  const taken = await fileNames(place, folderId);
  if (mode === 'move') {
    if (sameSpace && file.folderId === folderId) return false;
    if (taken.has(file.name.toLowerCase())) throw new Refused('A file with this name already exists there.');
    if (!sameSpace) await assertRoom(place, file.size);
    await prisma.storageFile.update({ where: { id }, data: { folderId, scope: place.scope, ownerId: place.ownerId } });
    return true;
  }
  await assertRoom(place, file.size);
  const key = await copyBlob(file);
  try {
    await prisma.storageFile.create({ data: fileCopy(file, me, place, folderId, freeName(file.name, taken, true), key) });
  } catch (err) {
    await deleteBlobs([key]).catch(() => undefined);
    throw err;
  }
  return true;
}

async function transferFolder(me: Me, id: string, mode: 'move' | 'copy', place: Place) {
  const folder = await prisma.storageFolder.findUnique({ where: { id } });
  if (!folder || !canView(me, folder)) throw new Refused('Not found.');
  if (!(mode === 'move' ? canChange : canCopy)(me, folder)) throw new Refused(`You cannot ${mode} this.`);
  const parentId = place.folder?.id ?? null;
  const sameSpace = folder.scope === place.scope && folder.ownerId === place.ownerId;
  const trail = await pathTo(place.folder);
  if (trail.some((t) => t.id === folder.id)) throw new Refused('A folder cannot go inside itself.');
  const inside = await subtree(folder);
  if (trail.length + inside.height > MAX_DEPTH) throw new Refused(`Folders can go ${MAX_DEPTH} levels deep.`);
  const bytes = inside.files.reduce((sum, f) => sum + f.size, 0);
  const taken = await folderNames(place, parentId);

  if (mode === 'move') {
    if (sameSpace && folder.parentId === parentId) return false;
    if (taken.has(folder.name.toLowerCase())) throw new Refused('A folder with this name already exists there.');
    if (sameSpace) {
      await prisma.storageFolder.update({ where: { id }, data: { parentId } });
      return true;
    }
    // Leaving a space takes everything inside along, so all of it must be yours to move (other people's files in Shared).
    if (!inside.folders.every((f) => canChange(me, f)) || !inside.files.every((f) => canChange(me, nodeOf(f)))) {
      throw new Refused('This folder has items added by other people, so you cannot move it out of Shared.');
    }
    await assertRoom(place, bytes);
    const space = { scope: place.scope, ownerId: place.ownerId };
    await prisma.$transaction([
      prisma.storageFolder.updateMany({ where: { id: { in: inside.folders.map((f) => f.id) } }, data: space }),
      prisma.storageFile.updateMany({ where: { id: { in: inside.files.map((f) => f.id) } }, data: space }),
      prisma.storageFolder.update({ where: { id }, data: { parentId } }),
    ]);
    return true;
  }

  await assertRoom(place, bytes);
  const made = new Map<string, string>();
  const keys: string[] = [];
  try {
    for (const f of inside.folders) {
      const top = f.id === folder.id;
      const copy = await prisma.storageFolder.create({ data: { name: top ? freeName(f.name, taken, false) : f.name, scope: place.scope, ownerId: place.ownerId, parentId: top ? parentId : made.get(f.parentId!)!, createdById: me.id } });
      made.set(f.id, copy.id);
    }
    for (const f of inside.files) {
      const key = await copyBlob(f);
      keys.push(key);
      await prisma.storageFile.create({ data: fileCopy(f, me, place, made.get(f.folderId!)!, f.name, key) });
    }
  } catch (err) {
    const top = made.get(folder.id);
    if (top) await prisma.storageFolder.delete({ where: { id: top } }).catch(() => undefined);
    await deleteBlobs(keys).catch(() => undefined);
    throw err;
  }
  return true;
}

storageRouter.post('/transfer', express.json({ limit: '16kb' }), wrap(async (req, res) => {
  const me = req.user!;
  const parsed = transferBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Choose what to move or copy, and where.' });
  const { mode, folders, files, to } = parsed.data;
  const place = await resolvePlace(req, res, to);
  if (!place) return;
  if (!canAdd(me, { scope: place.scope, ownerId: place.ownerId })) return res.status(403).json({ error: 'You cannot add to this space.' });

  let done = 0;
  let sharedAdded = 0;
  const failed: { id: string; error: string }[] = [];
  const run = async (id: string, isFolder: boolean) => {
    try {
      const find = { where: { id }, select: { scope: true } };
      const before = isFolder ? await prisma.storageFolder.findUnique(find) : await prisma.storageFile.findUnique(find);
      if (!(await (isFolder ? transferFolder : transferFile)(me, id, mode, place))) return;
      done += 1;
      if (place.scope === 'SHARED' && (mode === 'copy' || before?.scope !== 'SHARED')) sharedAdded += 1;
    } catch (err) {
      if (!(err instanceof Refused)) console.error('Could not move or copy a storage item:', mode, err);
      failed.push({ id, error: err instanceof Refused ? err.message : `Could not ${mode} this.` });
    }
  };
  for (const id of folders) await run(id, true);
  for (const id of files) await run(id, false);

  if (sharedAdded) await notifyManagers({ type: 'shared_file_added', title: `${me.name} added ${sharedAdded} ${sharedAdded === 1 ? 'item' : 'items'} to Shared storage`, body: place.folder?.name ?? 'Shared', link: `/storage?tab=shared${place.folder ? `&folder=${place.folder.id}` : ''}` }, me.id);
  res.json({ done, failed });
}));
