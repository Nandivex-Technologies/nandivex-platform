import { deleteBlobs, listBlobs } from './blobStore';
import { prisma } from './db';
import { APP_DATA_PREFIX } from './fileStore';
import { orphanedKeys } from './fileSweeperRules';

/* Records are deleted in many ways (a task, a closed issue, an expired draft upload), several by database cascade.
   Instead of deleting bytes on every such path, this removes what no record points to any more. */

const EVERY_MS = 6 * 60 * 60 * 1000;
const FIRST_AFTER_MS = 5 * 60 * 1000;

export async function sweepFiles() {
  // List first: anything uploaded after this is not in the list at all.
  const stored = await listBlobs(APP_DATA_PREFIX);
  if (!stored.length) return 0;
  const query = { where: { storageKey: { not: null } }, select: { storageKey: true } } as const;
  const rows = (await Promise.all([
    prisma.profilePhoto.findMany(query),
    prisma.standupImage.findMany(query),
    prisma.issueImage.findMany(query),
    prisma.taskFile.findMany(query),
    prisma.taskMaterialUpload.findMany(query),
    prisma.hrIssuedPdf.findMany(query),
    // Task and standup files stay even after they are removed there.
    prisma.companyFile.findMany(query),
  ])).flat();
  const orphans = orphanedKeys(stored, new Set(rows.map((r) => r.storageKey!)));
  await deleteBlobs(orphans);
  return orphans.length;
}

export function startFileSweeper() {
  const run = () => void sweepFiles().catch((err) => console.error('Could not clean up stored files', err));
  const first = setTimeout(run, FIRST_AFTER_MS).unref();
  const timer = setInterval(run, EVERY_MS).unref();
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
