import { api } from './api.js';

/** The latest notifications and how many are unread: { notifications, unread }. */
export function listNotifications(limit) {
  return api(limit ? `/notifications?limit=${limit}` : '/notifications');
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
