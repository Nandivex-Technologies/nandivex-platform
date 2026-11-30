/* Shared by the bell in the top bar and the Notifications page. */

export const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };

export function BellIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...stroke}>
      <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z" />
      <path d="M10 20a2 2 0 0 0 4 0" />
    </svg>
  );
}

const PERSON = <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.4 3-5.5 6.5-5.5" /></>;
const KEY = <><circle cx="8" cy="15" r="4" /><path d="M10.8 12.2 20 3M16 7l3 3M14 9l2 2" /></>;
const TASK = <><rect x="4" y="3.5" width="16" height="17" rx="3" /><path d="M8.5 9.5l1.7 1.7 3.3-3.4M8.5 15.5h7" /></>;
const NOTE = <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8 9h8M8 13h8M8 17h4" /></>;
const MAIL = <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 7 8.5 6 8.5-6" /></>;

const FILE = <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></>;

export const ICONS = {
  shared_file_added: FILE,
  shared_file_replaced: FILE,
  employee_added: <>{PERSON}<path d="M18 8v6M15 11h6" /></>,
  first_signin: <>{PERSON}<path d="M15 16l2 2 4-4" /></>,
  employee_removed: <>{PERSON}<path d="M15 11h6" /></>,
  password_reset: KEY,
  password_changed: KEY,
  task_assigned: TASK,
  task_submitted: TASK,
  task_approved: TASK,
  task_rejected: TASK,
  update_posted: NOTE,
  update_comment: NOTE,
  update_submitted: NOTE,
  update_blocked: NOTE,
  update_reviewed: NOTE,
  update_reminder: NOTE,
  contact_message: MAIL,
  waitlist_joined: <>{PERSON}<path d="M17 8h5M19.5 5.5v5" /></>,
};

export function NotifIcon({ type, size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...stroke}>
      {ICONS[type] || <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z" />}
    </svg>
  );
}

export function ago(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  if (s < 30 * 86400) return `${Math.floor(s / (7 * 86400))}w`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}
