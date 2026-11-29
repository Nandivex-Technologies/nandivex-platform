import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listNotifications } from '../lib/notificationsApi.js';
import { BellIcon } from './notificationParts.jsx';

/* The bell in the top bar: a badge with the unread count that opens the Notifications page.
   It checks for new ones every minute and when the tab comes back into view. */

const POLL_MS = 60 * 1000;

export default function NotificationBell() {
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    try {
      const { unread: n } = await listNotifications(1);
      setUnread(n);
    } catch { /* the bell just keeps what it had */ }
  }, []);

  useEffect(() => {
    load();
    const tick = setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
    const onVisible = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('notifications:changed', load);
    return () => { clearInterval(tick); document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('notifications:changed', load); };
  }, [load]);

  return (
    <Link
      to="/notifications"
      aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'} title="Notifications"
      className="relative grid h-9 w-9 place-items-center rounded-full border border-line bg-surface text-ink transition hover:border-accent/50 hover:bg-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <BellIcon />
      {unread > 0 && (
        <span className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 border-surface bg-accent px-1 text-[10px] font-bold leading-none text-white">{unread > 9 ? '9+' : unread}</span>
      )}
    </Link>
  );
}
