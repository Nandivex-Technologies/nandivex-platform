import { isSuperAdmin } from './roles';

/* Who may do what in Storage. One place, so every route applies the same rules.

   Shared:   everyone sees and adds. Renaming, moving and deleting is for whoever added the item, or the Super Admin.
   Personal: the owner has full control. The Super Admin may look and download, nothing else.
             Everyone else gets "not found", so they cannot even tell what exists. */

export type StorageScope = 'PERSONAL' | 'SHARED';
export type StorageNode = { scope: StorageScope; ownerId: string | null; createdById?: string | null };
export type StorageViewer = { id: string; role: string };

export const canView = (u: StorageViewer, n: StorageNode) =>
  n.scope === 'SHARED' || n.ownerId === u.id || isSuperAdmin(u.role);

/** Add a folder or upload a file into this place. */
export const canAdd = (u: StorageViewer, n: StorageNode) =>
  n.scope === 'SHARED' || n.ownerId === u.id;

/** Rename, move or delete an existing item. */
export const canChange = (u: StorageViewer, n: StorageNode) =>
  n.scope === 'SHARED' ? isSuperAdmin(u.role) || n.createdById === u.id : n.ownerId === u.id;

/** Every file a person keeps for themselves, together, may not pass this. */
export const PERSONAL_QUOTA_BYTES = 1024 * 1024 * 1024;

/** Everything in the shared space, together, may not pass this. */
export const SHARED_QUOTA_BYTES = 5 * 1024 * 1024 * 1024;

/** Copy an item. Looking into someone else's personal space stays look and download only, so no copying from there. */
export const canCopy = (u: StorageViewer, n: StorageNode) =>
  n.scope === 'SHARED' || n.ownerId === u.id;

/** "report.pdf" -> "report (2).pdf" until the name is free. `taken` holds lower-case names. */
export function freeName(name: string, taken: Set<string>, isFile: boolean) {
  if (!taken.has(name.toLowerCase())) return name;
  const dot = isFile ? name.lastIndexOf('.') : -1;
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  for (let n = 2; ; n += 1) {
    const suffix = ` (${n})${ext}`;
    const next = `${stem.slice(0, Math.max(1, 120 - suffix.length))}${suffix}`;
    if (!taken.has(next.toLowerCase())) return next;
  }
}
