import { api } from './api.js';

/** The latest notifications and how many are unread: { notifications, unread }. */
/** One page: { notifications, unread, total, now }. newSince keeps only what was unread at that moment. */
export function listNotifications(limit, page, newSince) {
  const q = new URLSearchParams();
  if (limit) q.set('limit', limit);
  if (page) q.set('page', page);
  if (newSince) q.set('newSince', newSince);
  return api(`/notifications${q.size ? `?${q}` : ''}`);
}

export function markRead(id) {
  return api(`/notifications/${id}/read`, { method: 'POST' });
}

export function markAllRead() {
  return api('/notifications/read-all', { method: 'POST' });
}

/** Which notifications are on or off for managers and employees (managers only). */
export function getNotificationSettings() {
  return api('/notification-settings');
}

export function saveNotificationSettings(muted) {
  return api('/notification-settings', { method: 'PUT', body: { muted } });
}
