import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import { useNavigate } from 'react-router-dom';
import { BellIcon, NotifIcon, ago } from '../components/notificationParts.jsx';
import { useToast } from '../components/Toast.jsx';
import { listNotifications, markAllRead } from '../lib/notificationsApi.js';
import { enablePush, pushState } from '../lib/push.js';

/* A full page of notifications, newest first, grouped like Instagram: Today, Last 7 days, Earlier. */

const DAY = 86400000;
const GROUPS = [['Today', 1], ['Last 7 days', 7], ['Earlier', Infinity]];

function groupOf(iso) {
  const days = (Date.now() - new Date(iso).getTime()) / DAY;
  return GROUPS.find(([, max]) => days < max)[0];
}

// A colour for each kind of notification, matched on the start of its type, so the list can be scanned quickly.
const TONES = [
  [/^task/, 'bg-blue-500/10 text-blue-600'],
  [/^issue|^bug/, 'bg-red-500/10 text-red-600'],
  [/^suggestion/, 'bg-amber-500/10 text-amber-600'],
  [/standup|reminder|meeting/, 'bg-amber-500/15 text-amber-700'],
  [/^product|signin|added/, 'bg-emerald-500/10 text-emerald-600'],
];
const toneOf = (type) => TONES.find(([match]) => match.test(type))?.[1] ?? 'bg-tint text-accent-dark';

export default function Notifications() {
  const navigate = useNavigate();
  const toast = useToast();
  const [items, setItems] = useState(null);
  // Ids that were unread when this visit began. They stay highlighted while the page is open and are
  // already read the next time the person comes back: seeing them is enough, no click needed.
  const [fresh, setFresh] = useState(() => new Set());
  const seeded = useRef(false);
  const [push, setPush] = useState('unsupported');
  const [pushBusy, setPushBusy] = useState(false);
  const [onlyNew, setOnlyNew] = useState(false);

  const load = useCallback(async () => {
    try {
      const { notifications, unread } = await listNotifications(100);
      setItems(notifications);
      if (!seeded.current) {
        seeded.current = true;
        setFresh(new Set(notifications.filter((n) => !n.read).map((n) => n.id)));
      }
      if (unread > 0) markAllRead().then(() => window.dispatchEvent(new Event('notifications:changed'))).catch(() => {});
    } catch (err) {
      setItems((cur) => cur || []);
      toast.error(err.message);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { pushState().then(setPush); }, []);

  const sections = useMemo(() => {
    const out = GROUPS.map(([label]) => ({ label, rows: [] }));
    (items || []).filter((n) => !onlyNew || fresh.has(n.id)).forEach((n) => out.find((s) => s.label === groupOf(n.createdAt)).rows.push(n));
    return out.filter((s) => s.rows.length > 0);
  }, [items, onlyNew, fresh]);

  function open(n) {
    if (n.link) navigate(n.link);
  }

  async function togglePush() {
    setPushBusy(true);
    try {
      setPush(await enablePush());
    } catch (err) {
      toast.error(err.message || 'Could not change phone alerts.');
    } finally {
      setPushBusy(false);
    }
  }

  return (
    <>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => navigate(-1)} aria-label="Back" className="grid h-10 w-10 flex-none place-items-center rounded-full border border-line bg-surface text-ink transition hover:border-accent hover:text-accent">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5M12 5l-7 7 7 7" /></svg>
            </button>
            <h1 className="text-2xl">Notifications</h1>
          </div>
          <div className="flex w-full rounded-full border border-line bg-surface p-1 sm:w-64" role="group" aria-label="Which notifications">
            {[[false, 'All'], [true, `New${fresh.size ? ` (${fresh.size})` : ''}`]].map(([key, label]) => (
              <button key={label} type="button" aria-pressed={onlyNew === key} onClick={() => setOnlyNew(key)}
                className={`flex-1 rounded-full px-3 py-1.5 text-[13px] font-semibold transition ${onlyNew === key ? 'bg-accent text-white' : 'text-muted hover:text-accent'}`}>{label}</button>
            ))}
          </div>
        </div>

        {(push === 'on' || push === 'off' || push === 'denied') && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent/20 bg-gradient-to-r from-tint to-surface px-5 py-4">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-surface text-accent shadow-card"><BellIcon size={18} /></span>
              <p className="text-[13px] leading-snug text-muted">
                {push === 'on' ? 'Alerts are on for this device, even when the app is closed.' : push === 'denied' ? 'Alerts are blocked. Allow notifications for this app in your phone or browser settings.' : 'Allow alerts to get notified on this device, even when the app is closed.'}
              </p>
            </div>
            {push === 'off' && (
              <button type="button" onClick={togglePush} disabled={pushBusy} className="flex-none rounded-full bg-accent px-4 py-1.5 text-[13px] font-semibold text-white transition hover:bg-accent-dark disabled:opacity-60">
                Allow alerts
              </button>
            )}
          </div>
        )}

        {items === null ? (
          <LoadingSkeleton />
        ) : sections.length === 0 ? (
          <div className="rounded-2xl border border-line bg-surface py-20 text-center shadow-card">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-tint text-accent-dark"><BellIcon size={24} /></span>
            <p className="mt-3 font-display text-lg font-bold">You are all caught up</p>
            <p className="mt-1 text-sm text-muted">New notifications show up here.</p>
          </div>
        ) : (
          sections.map((s) => (
            <section key={s.label}>
              <h2 className="mb-2 flex items-center gap-2 px-1 text-xs font-bold uppercase tracking-wider text-muted">
                {s.label}<span className="rounded-full bg-tint px-2 py-0.5 text-[11px] text-accent-dark">{s.rows.length}</span>
              </h2>
              <ul className="space-y-2">
                {s.rows.map((n) => (
                  <li key={n.id}>
                    <button type="button" onClick={() => open(n)} className={`group relative flex w-full items-center gap-4 rounded-2xl border px-4 py-3.5 text-left shadow-card transition hover:bg-soft sm:px-5 ${fresh.has(n.id) ? 'border-accent/60 bg-gradient-to-r from-accent/15 via-tint/60 to-surface shadow-[0_6px_22px_-8px] shadow-accent/50' : 'border-line bg-surface'} ${n.link ? '' : 'cursor-default'}`}>
                      <span className={`relative grid h-10 w-10 flex-none place-items-center rounded-xl ${toneOf(n.type)}`}>
                        <NotifIcon type={n.type} size={19} />
                        {fresh.has(n.id) && (
                          <span aria-hidden="true" className="absolute -right-1 -top-1 flex h-3 w-3">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />
                            <span className="relative inline-flex h-3 w-3 rounded-full border-2 border-surface bg-accent" />
                          </span>
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block break-words text-[15px] leading-snug ${fresh.has(n.id) ? 'font-bold' : 'font-semibold'}`}>
                          {n.title}
                          {fresh.has(n.id) && <span className="ml-2 inline-block rounded-full bg-accent px-2 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wider text-white">New</span>}
                        </span>
                        {n.body && <span className="mt-0.5 block break-words text-[13px] text-muted">{n.body}</span>}
                      </span>
                      <span className="flex-none whitespace-nowrap text-[12px] text-muted">{ago(n.createdAt)}</span>
                      {n.link && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="hidden flex-none text-muted transition group-hover:translate-x-0.5 group-hover:text-accent sm:block"><path d="m9 6 6 6-6 6" /></svg>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </>
  );
}
