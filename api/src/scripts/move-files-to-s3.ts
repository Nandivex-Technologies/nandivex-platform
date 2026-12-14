/* One-off: copies attachments that are still inside the database to the private bucket.

     node dist/scripts/move-files-to-s3.js           copy, read back and compare; the database copy is kept
     node dist/scripts/move-files-to-s3.js --clear   compare again, then empty the database copy

   Safe to run again: rows already moved are skipped, and a row that changes while it runs is left alone. */
import { createHash } from 'node:crypto';
import { getBlob } from '../blobStore';
import { prisma } from '../db';
import { storeFile } from '../fileStore';

type Row = { storageKey: string | null; bytes: Uint8Array | null; area: string; contentType: string };
type Source = {
  name: string;
  ids: (moved: boolean) => Promise<string[]>;
  load: (id: string) => Promise<Row | null>;
  setKey: (id: string, storageKey: string) => Promise<unknown>;
  clear: (id: string, storageKey: string) => Promise<unknown>;
};

const pending = { storageKey: null, data: { not: null } };
const copied = { storageKey: { not: null }, data: { not: null } };

const sources: Source[] = [
  {
    name: 'profile pictures',
    ids: async (moved) => (await prisma.profilePhoto.findMany({ where: moved ? copied : pending, select: { userId: true } })).map((r) => r.userId),
    load: async (userId) => {
      const r = await prisma.profilePhoto.findUnique({ where: { userId } });
      return r && { storageKey: r.storageKey, bytes: r.data, area: `profile/${userId}`, contentType: r.contentType };
    },
    setKey: (userId, storageKey) => prisma.profilePhoto.updateMany({ where: { userId, storageKey: null }, data: { storageKey } }),
    clear: (userId, storageKey) => prisma.profilePhoto.updateMany({ where: { userId, storageKey }, data: { data: null } }),
  },
  {
    name: 'standup images',
    ids: async (moved) => (await prisma.standupImage.findMany({ where: moved ? copied : pending, select: { id: true } })).map((r) => r.id),
    load: async (id) => {
      const r = await prisma.standupImage.findUnique({ where: { id }, include: { update: { select: { userId: true } } } });
      return r && { storageKey: r.storageKey, bytes: r.data, area: `standup/${r.update.userId}`, contentType: r.contentType };
    },
    setKey: (id, storageKey) => prisma.standupImage.updateMany({ where: { id, storageKey: null }, data: { storageKey } }),
    clear: (id, storageKey) => prisma.standupImage.updateMany({ where: { id, storageKey }, data: { data: null } }),
  },
  {
    name: 'issue images',
    ids: async (moved) => (await prisma.issueImage.findMany({ where: moved ? copied : pending, select: { id: true } })).map((r) => r.id),
    load: async (id) => {
      const r = await prisma.issueImage.findUnique({ where: { id } });
      return r && { storageKey: r.storageKey, bytes: r.data, area: `issues/${r.issueId}`, contentType: r.contentType };
    },
    setKey: (id, storageKey) => prisma.issueImage.updateMany({ where: { id, storageKey: null }, data: { storageKey } }),
    clear: (id, storageKey) => prisma.issueImage.updateMany({ where: { id, storageKey }, data: { data: null } }),
  },
  {
    name: 'task files',
    ids: async (moved) => (await prisma.taskFile.findMany({ where: moved ? copied : pending, select: { itemId: true } })).map((r) => r.itemId),
    load: async (itemId) => {
      const r = await prisma.taskFile.findUnique({ where: { itemId }, include: { item: { select: { taskId: true, contentType: true } } } });
      return r && { storageKey: r.storageKey, bytes: r.data, area: `tasks/${r.item.taskId}`, contentType: r.item.contentType ?? 'application/octet-stream' };
    },
    setKey: (itemId, storageKey) => prisma.taskFile.updateMany({ where: { itemId, storageKey: null }, data: { storageKey } }),
    clear: (itemId, storageKey) => prisma.taskFile.updateMany({ where: { itemId, storageKey }, data: { data: null } }),
  },
  {
    name: 'draft task uploads',
    ids: async (moved) => (await prisma.taskMaterialUpload.findMany({ where: moved ? copied : pending, select: { id: true } })).map((r) => r.id),
    load: async (id) => {
      const r = await prisma.taskMaterialUpload.findUnique({ where: { id } });
      return r && { storageKey: r.storageKey, bytes: r.data, area: `tasks/${r.taskId}`, contentType: r.contentType };
    },
    setKey: (id, storageKey) => prisma.taskMaterialUpload.updateMany({ where: { id, storageKey: null }, data: { storageKey } }),
    clear: (id, storageKey) => prisma.taskMaterialUpload.updateMany({ where: { id, storageKey }, data: { data: null } }),
  },
  {
    name: 'issued HR PDFs',
    ids: async (moved) => (await prisma.hrIssuedPdf.findMany({
      where: moved ? { storageKey: { not: null }, pdf: { not: null } } : { storageKey: null, pdf: { not: null } },
      select: { documentId: true },
    })).map((r) => r.documentId),
    load: async (documentId) => {
      const r = await prisma.hrIssuedPdf.findUnique({ where: { documentId } });
      return r && { storageKey: r.storageKey, bytes: r.pdf, area: `hr/${documentId}`, contentType: 'application/pdf' };
    },
    setKey: (documentId, storageKey) => prisma.hrIssuedPdf.updateMany({ where: { documentId, storageKey: null }, data: { storageKey } }),
    clear: (documentId, storageKey) => prisma.hrIssuedPdf.updateMany({ where: { documentId, storageKey }, data: { pdf: null } }),
  },
];

const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const matches = async (storageKey: string, bytes: Uint8Array) => {
  const stored = await getBlob(storageKey);
  return !!stored && sha(stored) === sha(bytes);
};

async function main() {
  const clear = process.argv.includes('--clear');
  let failed = 0;
  for (const source of sources) {
    let done = 0;
    // One row at a time, so large files are never all in memory together.
    for (const id of await source.ids(clear)) {
      const row = await source.load(id);
      if (!row?.bytes) continue;
      const storageKey = clear ? row.storageKey! : (await storeFile(row.area, row.bytes, row.contentType)).storageKey;
      if (!(await matches(storageKey, row.bytes))) {
        failed++;
        console.error(`Does not match, left in the database: ${source.name} ${id}`);
        continue;
      }
      await (clear ? source.clear(id, storageKey) : source.setKey(id, storageKey));
      done++;
    }
    console.log(`${source.name}: ${done} ${clear ? 'cleared from the database' : 'copied'}`);
  }
  if (failed) process.exitCode = 1;
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
