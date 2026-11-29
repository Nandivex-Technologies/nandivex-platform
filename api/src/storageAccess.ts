import { isManagerRole } from './roles';

/* Who may do what in Storage. One place, so every route applies the same rules.

   Shared:   everyone sees and adds. Renaming, moving and deleting is for whoever added the item, or a manager.
   Personal: the owner has full control. Managers (Founder, Co-Founder, Admin) may look and download, nothing else.
             Everyone else gets "not found", so they cannot even tell what exists. */

export type StorageScope = 'PERSONAL' | 'SHARED';
export type StorageNode = { scope: StorageScope; ownerId: string | null; createdById?: string | null };
export type StorageViewer = { id: string; role: string };

export const canView = (u: StorageViewer, n: StorageNode) =>
  n.scope === 'SHARED' || n.ownerId === u.id || isManagerRole(u.role);

/** Add a folder or upload a file into this place. */
export const canAdd = (u: StorageViewer, n: StorageNode) =>
  n.scope === 'SHARED' || n.ownerId === u.id;

/** Rename, move or delete an existing item. */
export const canChange = (u: StorageViewer, n: StorageNode) =>
  n.scope === 'SHARED' ? isManagerRole(u.role) || n.createdById === u.id : n.ownerId === u.id;

/** Every file a person keeps for themselves, together, may not pass this. */
export const PERSONAL_QUOTA_BYTES = 1024 * 1024 * 1024;

/** Everything in the shared space, together, may not pass this. */
export const SHARED_QUOTA_BYTES = 5 * 1024 * 1024 * 1024;
