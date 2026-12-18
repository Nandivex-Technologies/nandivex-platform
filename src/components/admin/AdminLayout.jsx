import { roleLabel } from '../../data/roles.js';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Avatar from '../Avatar.jsx';
import GlobalSearch from '../GlobalSearch.jsx';
import AnnouncementButton from '../AnnouncementButton.jsx';
import NotificationBell from '../NotificationBell.jsx';
import { homeFor, isManager, isSuperAdmin, useSession } from '../../lib/session.jsx';
import { PAGE } from '../../lib/pages.js';
import './shell.css';

/* The workspace keeps the sidebar, top bar, and account menu mounted as pages change. */

const SIDEBAR_KEY = 'nandivex.sidebar';
const FOLDED_KEY = 'nandivex.sidebar.folded';

function readFolded() {
  try { return JSON.parse(window.localStorage.getItem(FOLDED_KEY)) || []; } catch { return []; }
}

function readCollapsed() {
  try { return window.localStorage.getItem(SIDEBAR_KEY) === 'collapsed'; } catch { return false; }
}

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };

function PeopleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5" />
      <path d="M16 4.7a3.5 3.5 0 0 1 0 6.6M18 14.8c1.8.7 3.1 2.4 3.5 5.2" />
    </svg>
  );
}
function ChartIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
      <path d="M4 4v16h16M8.5 16v-4M13 16V8M17.5 16v-6" />
    </svg>
  );
}
function ServerIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
      <rect x="3.5" y="4" width="17" height="7" rx="2" />
      <rect x="3.5" y="13" width="17" height="7" rx="2" />
      <path d="M7.5 7.5h.01M7.5 16.5h.01" />
    </svg>
  );
}
function HistoryIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}

function IssueIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 8v4.5M12 16h.01" />
    </svg>
  );
}
function SettingsIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3.5 7 8.5 6 8.5-6" />
    </svg>
  );
}
function SupportIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="3.5" />
      <path d="m6 6 3.5 3.5M14.5 14.5 18 18M18 6l-3.5 3.5M9.5 14.5 6 18" />
    </svg>
  );
}
function WalletIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
      <rect x="3" y="6" width="18" height="13" rx="2" />
      <path d="M3 10h18M16 14.5h2" />
    </svg>
  );
}
function PayoutIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
      <path d="M12 15V4m0 0L8 8m4-4 4 4M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
    </svg>
  );
}
function UserIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...stroke}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20.5c.8-4 3.7-6 7.5-6s6.7 2 7.5 6" />
    </svg>
  );
}
function HomeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
      <path d="M3.5 11 12 4l8.5 7" />
      <path d="M5.5 10v9.5h13V10" />
    </svg>
  );
}
function StandupIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4M13.5 6.5l4 4" />
    </svg>
  );
}

function MeetingIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4" />
    </svg>
  );
}

function TasksIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
      <rect x="4" y="3.5" width="16" height="17" rx="3" />
      <path d="M8.5 9.5l1.7 1.7 3.3-3.4M8.5 15.5h7" />
    </svg>
  );
}
function StorageIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
      <path d="M3.5 7.5a2 2 0 0 1 2-2H10l2 2.5h6.5a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
    </svg>
  );
}
function PanelIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M9 4v16" />
    </svg>
  );
}
function ChevronIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...stroke} strokeWidth="2.5"><path d="M9 6l6 6-6 6" /></svg>
  );
}
function LogoutIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" {...stroke}>
      <path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3" />
      <path d="M16 8l4 4-4 4M20 12H9" />
    </svg>
  );
}

function DocumentIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </svg>
  );
}

/** Nandi: the horns and voice bars of its logo, drawn like the other menu icons. */
function NandiIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
      <path d="M3.5 3.5c0 6 3.5 8.5 8.5 8.5s8.5-2.5 8.5-8.5c-1.5 3-4 4.5-8.5 4.5S5 6.5 3.5 3.5Z" />
      <path d="M8 16v2M12 16v5M16 16v2" />
    </svg>
  );
}
/** Vasuki: the serpent ring around voice bars. */
function VasukiIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
      <path d="M17 5.1A8.5 8.5 0 1 0 19.5 16" />
      <circle cx="18" cy="6" r="1.5" fill="currentColor" />
      <path d="M9 11v2M12 9v6M15 11v2" />
    </svg>
  );
}

/** Breadcrumb trail per page. Items with `to` link back. */
const CRUMBS = [
  { match: (p) => p.startsWith('/admin/employees/new'), trail: [{ label: PAGE.employees.label, to: PAGE.employees.to }, { label: 'Add employee' }] },
  { match: (p) => /^\/admin\/employees\/[^/]+/.test(p), trail: [{ label: PAGE.employees.label, to: PAGE.employees.to }, { label: 'Details' }] },
  { match: (p) => p.startsWith('/admin/contact'), trail: [{ label: 'Business' }, { label: PAGE.contact.label }] },
  { match: (p) => p.startsWith('/admin/support'), trail: [{ label: 'Business' }, { label: PAGE.support.label }] },
  { match: (p) => p.startsWith('/admin/payments'), trail: [{ label: 'Business' }, { label: PAGE.payments.label }] },
  { match: (p) => p.startsWith('/admin/payouts'), trail: [{ label: 'Business' }, { label: PAGE.payouts.label }] },
  { match: (p) => p.startsWith('/admin/nandi'), trail: [{ label: 'Business' }, { label: PAGE.nandi.label }] },
  { match: (p) => p.startsWith('/admin/vasuki'), trail: [{ label: 'Business' }, { label: PAGE.vasuki.label }] },
  { match: (p) => p.startsWith('/admin/reports'), trail: [{ label: 'Team' }, { label: PAGE.reports.label }] },
  { match: (p) => p.startsWith('/admin/control'), trail: [{ label: 'System' }, { label: PAGE.control.label }] },
  { match: (p) => p.startsWith('/admin/activity'), trail: [{ label: 'System' }, { label: PAGE.activity.label }] },
  { match: (p) => p.startsWith('/admin'), trail: [{ label: PAGE.employees.label }] },
  { match: (p) => p === '/issues/new', trail: [{ label: PAGE.issues.label, to: PAGE.issues.to }, { label: 'New issue' }] },
  { match: (p) => /^\/issues\/[^/]+/.test(p), trail: [{ label: PAGE.issues.label, to: PAGE.issues.to }, { label: 'Issue' }] },
  { match: (p) => p.startsWith('/issues'), trail: [{ label: PAGE.issues.label }] },
  { match: (p) => p === '/standup/write', trail: [{ label: PAGE.standup.label, to: PAGE.standup.to }, { label: 'My update' }] },
  { match: (p) => p.startsWith('/standup'), trail: [{ label: PAGE.standup.label }] },
  { match: (p) => p === '/meetings/new', trail: [{ label: PAGE.meetings.label, to: PAGE.meetings.to }, { label: 'New meeting' }] },
  { match: (p) => /^\/meetings\/[^/]+/.test(p), trail: [{ label: PAGE.meetings.label, to: PAGE.meetings.to }, { label: 'Edit' }] },
  { match: (p) => p.startsWith('/meetings'), trail: [{ label: PAGE.meetings.label }] },
  { match: (p) => p.startsWith('/announcements'), trail: [{ label: 'Announcements' }] },
  { match: (p) => p === '/tasks/new', trail: [{ label: PAGE.tasks.label, to: PAGE.tasks.to }, { label: 'Assign task' }] },
  { match: (p) => p.startsWith('/tasks/for/'), trail: [{ label: PAGE.tasks.label, to: PAGE.tasks.to }, { label: 'Person' }] },
  { match: (p) => /^\/tasks\/[^/]+/.test(p), trail: [{ label: PAGE.tasks.label, to: PAGE.tasks.to }, { label: 'Task' }] },
  { match: (p) => p.startsWith('/tasks'), trail: [{ label: PAGE.tasks.label }] },
  { match: (p) => p.startsWith('/settings'), trail: [{ label: PAGE.settings.label }] },
  { match: (p) => p.startsWith('/storage'), trail: [{ label: PAGE.storage.label }] },
  { match: (p) => p === '/documents/terms', trail: [{ label: 'Team' }, { label: PAGE.documents.label, to: PAGE.documents.to }, { label: 'Company terms' }] },
  { match: (p) => p === '/documents/role-responsibilities', trail: [{ label: 'Team' }, { label: PAGE.documents.label, to: PAGE.documents.to }, { label: 'Role responsibilities' }] },
  { match: (p) => p === '/documents/new', trail: [{ label: 'Team' }, { label: PAGE.documents.label, to: PAGE.documents.to }, { label: 'New letter' }] },
  { match: (p) => /^\/documents\/[^/]+\/edit$/.test(p), trail: [{ label: 'Team' }, { label: PAGE.documents.label, to: PAGE.documents.to }, { label: 'Edit draft' }] },
  { match: (p) => p.startsWith('/documents'), trail: [{ label: 'Team' }, { label: PAGE.documents.label }] },
  { match: (p) => p.startsWith('/notifications'), trail: [{ label: 'Notifications' }] },
  { match: (p) => p.startsWith('/profile'), trail: [{ label: 'Profile' }] },
  { match: (p) => p.startsWith('/home'), trail: [{ label: PAGE.home.label }] },
];

export default function AdminLayout({ children }) {
  const { user, signOut } = useSession();
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [open, setOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [folded, setFolded] = useState(readFolded);
  const footRef = useRef(null);
  const contactActive = pathname.startsWith('/admin/contact');
  const nandiActive = pathname.startsWith('/admin/nandi');
  const vasukiActive = pathname.startsWith('/admin/vasuki');
  const paymentsActive = pathname.startsWith('/admin/payments');
  const supportActive = pathname.startsWith('/admin/support');
  const payoutsActive = pathname.startsWith('/admin/payouts');
  const reportsActive = pathname.startsWith('/admin/reports');
  const activityActive = pathname.startsWith('/admin/activity');
  const controlActive = pathname.startsWith('/admin/control');
  // Pages under /admin that have a menu entry of their own, so Employees does not light up for them too.
  const websiteActive = reportsActive || activityActive || controlActive || contactActive || nandiActive || vasukiActive || paymentsActive || supportActive || payoutsActive;

  const manager = isManager(user);
  const boss = isSuperAdmin(user);
  const home = { to: PAGE.home.to, label: PAGE.home.label, icon: <HomeIcon />, active: pathname.startsWith('/home') };
  const documents = { to: PAGE.documents.to, label: PAGE.documents.label, icon: <DocumentIcon />, active: pathname.startsWith('/documents') };
  const sections = [
    {
      // Daily work in one group, so nothing is split between two headings.
      label: 'Work',
      items: [
        { to: PAGE.tasks.to, label: PAGE.tasks.label, icon: <TasksIcon />, active: pathname.startsWith('/tasks') },
        { to: PAGE.issues.to, label: PAGE.issues.label, icon: <IssueIcon />, active: pathname.startsWith('/issues') },
        { to: PAGE.standup.to, label: PAGE.standup.label, icon: <StandupIcon />, active: pathname.startsWith('/standup') },
        { to: PAGE.meetings.to, label: PAGE.meetings.label, icon: <MeetingIcon />, active: pathname.startsWith('/meetings') },
      ],
    },
    {
      label: 'Files',
      items: [
        { to: PAGE.storage.to, label: PAGE.storage.label, icon: <StorageIcon />, active: pathname.startsWith('/storage') },
      ],
    },
    ...(manager || user.isHr ? [
      {
        label: 'Team',
        items: [
          ...(manager ? [{ to: PAGE.employees.to, label: PAGE.employees.label, icon: <PeopleIcon />, active: pathname.startsWith('/admin') && !websiteActive }] : []),
          documents,
          ...(manager ? [{ to: PAGE.reports.to, label: PAGE.reports.label, icon: <ChartIcon />, active: reportsActive }] : []),
        ],
      },
    ] : []),
    ...(manager ? [
      {
        label: 'Business',
        items: [
          { to: PAGE.nandi.to, label: PAGE.nandi.label, icon: <NandiIcon />, active: nandiActive },
          { to: PAGE.vasuki.to, label: PAGE.vasuki.label, icon: <VasukiIcon />, active: vasukiActive },
          { to: PAGE.support.to, label: PAGE.support.label, icon: <SupportIcon />, active: supportActive },
          { to: PAGE.payments.to, label: PAGE.payments.label, icon: <WalletIcon />, active: paymentsActive },
          { to: PAGE.payouts.to, label: PAGE.payouts.label, icon: <PayoutIcon />, active: payoutsActive },
          { to: PAGE.contact.to, label: PAGE.contact.label, icon: <MailIcon />, active: contactActive },
        ],
      },
    ] : []),
  ];
  const activeSection = sections.find((section) => section.items.some((item) => item.active))?.label;

  function renderItem(item) {
    return (
      <Link key={item.to} to={item.to} className={`shell-item${item.active ? ' active' : ''}`} aria-current={item.active ? 'page' : undefined} title={collapsed ? item.label : undefined}>
        <span className="shell-ico">{item.icon}</span>
        <span>{item.label}</span>
      </Link>
    );
  }

  function saveFolded(next) {
    setFolded(next);
    try { window.localStorage.setItem(FOLDED_KEY, JSON.stringify(next)); } catch { /* not remembered */ }
  }

  // Opening a page always shows its group, even if the group was folded.
  useEffect(() => {
    if (activeSection && folded.includes(activeSection)) saveFolded(folded.filter((label) => label !== activeSection));
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const found = (CRUMBS.find((c) => c.match(pathname)) || CRUMBS[0]).trail;
  // Managers open Documents from the Employees page.
  const trail = found;

  // A new page closes the mobile drawer and the account menu.
  useEffect(() => { setOpen(false); setMenuOpen(false); }, [pathname]);

  // The account menu closes on an outside click or Escape.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDown = (e) => { if (!footRef.current?.contains(e.target)) setMenuOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  function toggle() {
    if (window.matchMedia('(max-width: 1023px)').matches) { setOpen((v) => !v); return; }
    const next = !collapsed;
    setCollapsed(next);
    setMenuOpen(false);
    try { window.localStorage.setItem(SIDEBAR_KEY, next ? 'collapsed' : 'expanded'); } catch { /* not remembered */ }
  }

  return (
    <div className={`shell${collapsed ? ' shell-collapsed' : ''}${open ? ' shell-open' : ''}`}>
      <aside className="shell-sidebar" aria-label="Main navigation">
        <div className="shell-head">
          <Link to={user ? homeFor(user) : '/'} aria-label="NandiVex Technologies" className="shell-brand">
            <img className="shell-logo" src="/brand/logo-horizontal.png" alt="NandiVex Technologies" />
            <img className="shell-icon" src="/brand/app-icon-violet.png" alt="" aria-hidden="true" />
          </Link>
        </div>

        <nav className="shell-nav" aria-label="Main">
          {renderItem(home)}
          {sections.map((section) => {
            const shut = folded.includes(section.label);
            return (
              <div key={section.label} className="shell-section">
                <button type="button" className="shell-label" aria-expanded={!shut} onClick={() => saveFolded(shut ? folded.filter((label) => label !== section.label) : [...folded, section.label])}>
                  <span>{section.label}</span>
                  <span className={`shell-fold${shut ? '' : ' open'}`}><ChevronIcon size={12} /></span>
                </button>
                <div className={`shell-section-items${shut ? ' folded' : ''}`}>{section.items.map(renderItem)}</div>
              </div>
            );
          })}
        </nav>

        <div className="shell-foot" ref={footRef}>
          {menuOpen && (
            <div className="shell-menu" role="menu" aria-label="Account">
              <div className="shell-menu-head">
                <Avatar user={user} className="shell-avatar shell-avatar-lg" />
                <span className="shell-menu-who">
                  <strong>{user?.name}</strong>
                  <small>{user?.email}</small>
                  <em>{roleLabel(user?.role)}</em>
                </span>
              </div>
              <Link to="/profile" role="menuitem" className="shell-menu-item">
                <UserIcon size={16} />
                <span>Profile</span>
              </Link>
              <button type="button" role="menuitem" className="shell-menu-item shell-menu-danger" onClick={signOut}>
                <LogoutIcon />
                <span>Sign out</span>
              </button>
            </div>
          )}
          <button type="button" className="shell-chip" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)} title={collapsed ? user?.name : undefined}>
            <Avatar user={user} className="shell-avatar" />
            <span className="shell-meta">
              <strong>{user?.name}</strong>
              <small>{roleLabel(user?.role)}</small>
            </span>
            <span className={`shell-caret${menuOpen ? ' open' : ''}`}><ChevronIcon /></span>
          </button>
        </div>
      </aside>
      {open && <div className="shell-scrim" onClick={() => setOpen(false)} />}

      <div className="shell-main">
        <header className="shell-bar">
          <button type="button" className="shell-toggle" aria-label="Toggle navigation" onClick={toggle}>
            <PanelIcon />
          </button>
          <nav className="shell-crumbs" aria-label="Breadcrumb">
            {trail.map((c, i) => (
              <span key={c.label} className={i === trail.length - 1 ? 'current' : undefined}>
                {i > 0 && <ChevronIcon />}
                {c.to ? <Link to={c.to} className="shell-crumb-link">{c.label}</Link> : c.label}
              </span>
            ))}
          </nav>
          <div className="shell-right">
            {/* A page can put its own buttons here (see Profile) through a portal. */}
            <div id="shell-actions" className="shell-actions" />
            <GlobalSearch />
            <AnnouncementButton />
            <NotificationBell />
            {user.canViewControlCenter && (
              <Link to={PAGE.control.to} aria-label={PAGE.control.label} title={PAGE.control.label} aria-current={controlActive ? 'page' : undefined} className={`grid h-9 w-9 place-items-center rounded-full border transition hover:border-accent/50 hover:bg-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${controlActive ? 'border-accent bg-tint text-accent' : 'border-line bg-surface text-ink'}`}>
                <ServerIcon />
              </Link>
            )}
            {boss && (
              <Link to={PAGE.activity.to} aria-label={PAGE.activity.label} title={PAGE.activity.label} aria-current={activityActive ? 'page' : undefined} className={`grid h-9 w-9 place-items-center rounded-full border transition hover:border-accent/50 hover:bg-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${activityActive ? 'border-accent bg-tint text-accent' : 'border-line bg-surface text-ink'}`}>
                <HistoryIcon />
              </Link>
            )}
            {manager && (
              <Link to={PAGE.settings.to} aria-label={PAGE.settings.label} title={PAGE.settings.label} aria-current={pathname.startsWith('/settings') ? 'page' : undefined}
                className={`grid h-9 w-9 place-items-center rounded-full border transition hover:border-accent/50 hover:bg-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${pathname.startsWith('/settings') ? 'border-accent bg-tint text-accent' : 'border-line bg-surface text-ink'}`}>
                <SettingsIcon />
              </Link>
            )}
          </div>
        </header>
        <main className="min-w-0 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">{children}</main>
      </div>
    </div>
  );
}
