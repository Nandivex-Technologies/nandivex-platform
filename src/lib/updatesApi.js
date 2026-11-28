import { api, apiBlob, apiUpload } from './api.js';

/** Daily updates, newest day first. Returns { updates, next }; pass next as `before` to load older days. */
export function listUpdates({ before, userId } = {}) {
  const q = new URLSearchParams();
  if (before) q.set('before', before);
  if (userId) q.set('userId', userId);
  const qs = q.toString();
  return api(`/updates${qs ? `?${qs}` : ''}`);
}

/** Saves your update for a day ('YYYY-MM-DD'). Set hasImages when pictures follow and there is no text. */
export async function saveUpdate(date, values) {
  const { update } = await api(`/updates/${date}`, { method: 'PUT', body: values });
  return update;
}

export function deleteUpdate(date) {
  return api(`/updates/${date}`, { method: 'DELETE' });
}

/** Adds one picture (a File) to the update for that day. The update must be saved first. */
export function addUpdateImage(date, file) {
  return apiUpload(`/updates/${date}/images`, file);
}

export function deleteUpdateImage(id) {
  return api(`/updates/images/${id}`, { method: 'DELETE' });
}

/** A picture needs the session cookie, so it is fetched as a Blob. */
export const fetchUpdateImage = (id) => apiBlob(`/updates/images/${id}`);

/** Adds your emoji to an update, or takes it back if it is already there. Returns the new reaction summary. */
export async function toggleReaction(id, emoji) {
  const { reactions } = await api(`/updates/${id}/reactions`, { method: 'POST', body: { emoji } });
  return reactions;
}

export async function listComments(id) {
  const { comments } = await api(`/updates/${id}/comments`);
  return comments;
}

export async function addComment(id, body) {
  const { comment } = await api(`/updates/${id}/comments`, { method: 'POST', body: { body } });
  return comment;
}

export function deleteComment(id) {
  return api(`/updates/comments/${id}`, { method: 'DELETE' });
}
