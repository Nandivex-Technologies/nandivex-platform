import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AdminLayout from '../components/admin/AdminLayout.jsx';
import { BellIcon, NotifIcon, ago } from '../components/notificationParts.jsx';
import { useToast } from '../components/Toast.jsx';
import { listNotifications, markAllRead, markRead } from '../lib/notificationsApi.js';
import { disablePush, enablePush, pushState } from '../lib/push.js';

/* A full page of notifications, newest first, grouped like Instagram: Today, Last 7 days, Earlier. */

const DAY = 86400000;
const GROUPS = [['Today', 1], ['Last 7 days', 7], ['Earlier', Infinity]];

function groupOf(iso) {
  const days = (Date.now() - new Date(iso).getTime()) / DAY;
  return GROUPS.find(([, max]) => days < max)[0];
}

export default function Notifications() {
  const navigate = useNavigate();
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [unread, setUnread] = useState(0);
  const [push, setPush] = useState('unsupported');
  const [pushBusy, setPushBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const { notifications, unread: n } = await listNotifications(100);
      setItems(notifications);
      setUnread(n);
    } catch (err) {
      setItems((cur) => cur || []);
      toast.error(err.message);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { pushState().then(setPush); }, []);

  const sections = useMemo(() => {
    const out = GROUPS.map(([label]) => ({ label, rows: [] }));
    (items || []).forEach((n) => out.find((s) => s.label === groupOf(n.createdAt)).rows.push(n));
    return out.filter((s) => s.rows.length > 0);
  }, [items]);

  function changed() { window.dispatchEvent(new Event('notifications:changed')); }

  function open(n) {
    if (!n.read) {
      setItems((list) => list.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      setUnread((c) => Math.max(0, c - 1));
      markRead(n.id).then(changed).catch(() => {});
    }
    if (n.link) navigate(n.link);
  }

  function readAll() {
    setItems((list) => list.map((x) => ({ ...x, read: true })));
    setUnread(0);
    markAllRead().then(changed).catch(() => {});
  }

  async function togglePush() {
    setPushBusy(true);
    try {
      setPush(push === 'on' ? await disablePush() : await enablePush());
    } catch (err) {
      toast.error(err.message || 'Could not change phone alerts.');
    } finally {
      setPushBusy(false);
    }
  }

  return (
    <AdminLayout>
      <div className="mx-auto max-w-2xl">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => navigate(-1)} aria-label="Back" className="grid h-10 w-10 flex-none place-items-center rounded-full text-ink transition hover:bg-soft">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5M12 5l-7 7 7 7" /></svg>
            </button>
            <h1 className="text-2xl">Notifications</h1>
          </div>
          {unread > 0 && <button type="button" onClick={readAll} className="text-[13px] font-semibold text-accent transition hover:text-accent-dark">Mark all as read</button>}
        </div>

        {(push === 'on' || push === 'off' || push === 'denied') && (
          <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl bg-tint/60 px-4 py-3">
            <p className="text-[13px] leading-snug text-muted">
              {push === 'on' ? 'Alerts are on for this device.' : push === 'denied' ? 'Alerts are blocked. Allow notifications for this app in your phone settings.' : 'Get alerts on this device, even when the app is closed.'}
            </p>
            {push !== 'denied' && (
              <button type="button" onClick={togglePush} disabled={pushBusy} className="flex-none rounded-full bg-accent px-4 py-1.5 text-[13px] font-semibold text-white transition hover:bg-accent-dark disabled:opacity-60">
                {push === 'on' ? 'Turn off' : 'Turn on'}
              </button>
            )}
          </div>
        )}

        {items === null ? (
          <p className="py-16 text-center text-sm text-muted">Loading…</p>
        ) : items.length === 0 ? (
          <div className="py-20 text-center">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-tint text-accent-dark"><BellIcon size={24} /></span>
            <p className="mt-3 font-display text-lg font-bold">You are all caught up</p>
            <p className="mt-1 text-sm text-muted">New notifications show up here.</p>
          </div>
        ) : (
          sections.map((s) => (
            <section key={s.label} className="mt-7">
              <h2 className="px-1 font-display text-base font-extrabold">{s.label}</h2>
              <ul className="mt-2">
                {s.rows.map((n) => (
                  <li key={n.id}>
                    <button type="button" onClick={() => open(n)} className="flex w-full items-center gap-3.5 rounded-2xl px-1 py-3 text-left transition hover:bg-soft/70 sm:px-3">
                      <span className="grid h-12 w-12 flex-none place-items-center rounded-full bg-tint text-accent-dark"><NotifIcon type={n.type} size={20} /></span>
                      <span className="min-w-0 flex-1 text-[15px] leading-snug">
                        <span className={n.read ? 'font-medium' : 'font-bold'}>{n.title}</span>
                        {n.body && <span className="text-muted">{': '}{n.body}</span>}
                        <span className="ml-1.5 whitespace-nowrap text-muted/80">{ago(n.createdAt)}</span>
                      </span>
                      {!n.read && <span className="h-2.5 w-2.5 flex-none rounded-full bg-accent" aria-label="Unread" />}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </AdminLayout>
  );
}
