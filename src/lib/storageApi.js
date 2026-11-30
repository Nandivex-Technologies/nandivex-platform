import { api, apiBlob, apiUpload } from './api.js';

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

/** One folder's content (or the top of a space) with its path, folders, files and what you may do there.
 *  scope: 'personal' | 'shared'. userId (managers only) looks into someone else's personal space. */
export function browseStorage({ scope, userId, folderId }) {
  const query = new URLSearchParams();
  if (folderId) query.set('folderId', folderId);
  else query.set('scope', scope);
  if (userId && !folderId) query.set('userId', userId);
  return api(`/storage/browse?${query}`);
}

/** Managers: everyone with how much they keep in their personal space. */
/** Managers: organization Shared total and each person's personal use. */
export const getStorageOverview = () => api('/storage/overview');

export async function listStoragePeople() {
  const { people, quota } = await api('/storage/people');
  return people.map((p) => ({ ...p, quota }));
}

export async function createFolder({ name, scope, parentId }) {
  const { folder } = await api('/storage/folders', { method: 'POST', body: { name, scope, parentId: parentId || undefined } });
  return folder;
}

export const renameFolder = (id, name) => api(`/storage/folders/${id}`, { method: 'PATCH', body: { name } });
export const deleteFolder = (id) => api(`/storage/folders/${id}`, { method: 'DELETE' });

export async function uploadStorageFile(file, { scope, folderId, onProgress }) {
  const query = new URLSearchParams({ name: file.name });
  if (folderId) query.set('folderId', folderId);
  else query.set('scope', scope);
  const { file: saved } = await apiUpload(`/storage/files?${query}`, new Blob([file], { type: file.type }), onProgress);
  return saved;
}

/** Everything you uploaded, as one flat list. */
export async function listMyUploads() {
  const { files } = await api('/storage/mine');
  return files;
}

/** Replace a file's content with a newer version. The name and place stay. */
export async function replaceStorageFile(id, file) {
  const { file: saved } = await apiUpload(`/storage/files/${id}/content`, new Blob([file], { type: file.type }));
  return saved;
}

export const renameFile = (id, name) => api(`/storage/files/${id}`, { method: 'PATCH', body: { name } });
export const deleteFile = (id) => api(`/storage/files/${id}`, { method: 'DELETE' });

/** The bytes of a stored file as a Blob. */
export function fetchStorageFile(id) {
  return apiBlob(`/storage/files/${id}`, { cache: 'no-store' });
}

export function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  return `${(n / 1024 ** 3).toFixed(1)} GB`;
}
