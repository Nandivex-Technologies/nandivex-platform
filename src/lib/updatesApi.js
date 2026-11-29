import { api } from './api.js';

/** Updates between two days ('YYYY-MM-DD'), newest first. A manager can pass userId; everyone else only gets their own. */
export async function listUpdates({ from, to, userId }) {
  const q = new URLSearchParams({ from, to });
  if (userId) q.set('userId', userId);
  const { updates } = await api(`/updates?${q}`);
  return updates;
}

/** Managers only: per person blockers and missed days, and totals. */
export function fetchReport({ from, to, today }) {
  return api(`/updates/report?${new URLSearchParams({ from, to, today })}`);
}

/** Saves your update for a day. values: { items: [{ title, status }], plan, blockers }. */
export async function saveUpdate(date, values) {
  const { update } = await api(`/updates/${date}`, { method: 'PUT', body: values });
  return update;
}

export function deleteUpdate(date) {
  return api(`/updates/${date}`, { method: 'DELETE' });
}

/** Managers only: marks an update reviewed, with an optional remark. */
export async function reviewUpdate(id, note) {
  const { update } = await api(`/updates/${id}/review`, { method: 'POST', body: { note } });
  return update;
}

export async function clearReview(id) {
  const { update } = await api(`/updates/${id}/review`, { method: 'DELETE' });
  return update;
}

/** Managers only: reminds everyone who has not posted for a day. Returns { sent }. */
export function remindMissing(date) {
  return api('/updates/remind', { method: 'POST', body: { date } });
}

/** The posting window and whether it is open now: { enabled, opensAt, closesAt, state: 'open'|'before'|'after'|'off', today }. */
export function getSettings() {
  return api('/updates/settings');
}

/** Managers only: values { enabled, opensAt, closesAt } ('HH:MM', India time). */
export function saveSettings(values) {
  return api('/updates/settings', { method: 'PUT', body: values });
}

/** Which notifications are on or off for managers and employees (managers only). */
export function getNotificationSettings() {
  return api('/notification-settings');
}

export function saveNotificationSettings(muted) {
  return api('/notification-settings', { method: 'PUT', body: { muted } });
}
