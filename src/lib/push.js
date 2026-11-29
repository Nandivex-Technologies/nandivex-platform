import { api } from './api.js';

/* Phone / desktop alerts (Web Push). The service worker in public/sw.js shows them, even when the app is closed. */

export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}

function keyBytes(base64) {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** 'unsupported' | 'unavailable' (server has no keys yet) | 'denied' | 'off' | 'on' */
export async function pushState() {
  if (!pushSupported()) return 'unsupported';
  try {
    const { enabled } = await api('/notifications/push/key');
    if (!enabled) return 'unavailable';
    if (Notification.permission === 'denied') return 'denied';
    const reg = await navigator.serviceWorker.ready;
    return (await reg.pushManager.getSubscription()) ? 'on' : 'off';
  } catch {
    return 'unavailable';
  }
}

export async function enablePush() {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';
  const { key } = await api('/notifications/push/key');
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription())
    || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
  await api('/notifications/push/subscribe', { method: 'POST', body: sub.toJSON() });
  return 'on';
}

/** Ask for alert permission as soon as the app opens, before sign-in. Browsers that want a tap first (phones, Safari)
 *  get the question on the first tap. Signing in then subscribes the device (see ensurePush). */
export function askPermissionEarly() {
  if (!pushSupported() || Notification.permission !== 'default') return;
  const ask = () => { window.removeEventListener('pointerdown', ask); if (Notification.permission === 'default') Notification.requestPermission().catch(() => {}); };
  window.addEventListener('pointerdown', ask, { once: true });
  try { Notification.requestPermission().then((result) => { if (result !== 'default') window.removeEventListener('pointerdown', ask); }).catch(() => {}); } catch { /* needs a tap */ }
}

/** Alerts are always on for a signed-in person. Already allowed: subscribe quietly (this also repairs an expired
 *  subscription). Not asked yet: ask on the first tap, because phones only show the question after a tap.
 *  Blocked in the browser: nothing can be done from here. */
let ensured = false;
export async function ensurePush() {
  if (ensured || !pushSupported() || Notification.permission === 'denied') return;
  ensured = true;
  try {
    if (Notification.permission === 'granted') { await enablePush(); return; }
    const ask = () => { window.removeEventListener('pointerdown', ask); enablePush().catch(() => {}); };
    window.addEventListener('pointerdown', ask, { once: true });
  } catch { ensured = false; }
}

export async function disablePush() {
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return 'off';
  await api('/notifications/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }).catch(() => {});
  await sub.unsubscribe();
  return 'off';
}
