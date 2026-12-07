import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listAnnouncements } from '../lib/teamApi.js';

/* The megaphone beside the bell: a badge with the unread count that opens Announcements. */

const POLL_MS = 60 * 1000;

export default function AnnouncementButton() {
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    try {
      setUnread((await listAnnouncements()).filter((a) => !a.read).length);
    } catch { /* keeps what it had */ }
  }, []);

  useEffect(() => {
    load();
    const tick = setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
    const onVisible = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('announcements:changed', load);
    return () => { clearInterval(tick); document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('announcements:changed', load); };
  }, [load]);

  return (
    <Link
      to="/announcements"
      aria-label={unread > 0 ? `Announcements, ${unread} unread` : 'Announcements'} title="Announcements"
      className="relative grid h-9 w-9 place-items-center rounded-full border border-line bg-surface text-ink transition hover:border-accent/50 hover:bg-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 10v4h3l9 5V5l-9 5zM19.5 9.5a4 4 0 0 1 0 5M8 14.5V20" />
      </svg>
      {unread > 0 && (
        <span className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 border-surface bg-accent px-1 text-[10px] font-bold leading-none text-white">{unread > 9 ? '9+' : unread}</span>
      )}
    </Link>
  );
}
