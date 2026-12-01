import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Avatar from '../Avatar.jsx';
import NotificationBell from '../NotificationBell.jsx';
import { homeFor, isManager, useSession } from '../../lib/session.jsx';
import './shell.css';

/* The workspace keeps the sidebar, top bar, and account menu mounted as pages change. */

const SIDEBAR_KEY = 'nandivex.sidebar';

function readCollapsed() {
  try { return window.localStorage.getItem(SIDEBAR_KEY) === 'collapsed'; } catch { return false; }
}

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };

function PeopleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5" />
      <path d="M16 4.7a3.5 3.5 0 0 1 0 6.6M18 14.8c1.8.7 3.1 2.4 3.5 5.2" />
    </svg>
  );
}
function ClockIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}
function BriefcaseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18" />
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
function KeyIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12l8-8M16 7l3 3" />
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
function TasksIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
      <rect x="4" y="3.5" width="16" height="17" rx="3" />
      <path d="M8.5 9.5l1.7 1.7 3.3-3.4M8.5 15.5h7" />
    </svg>
  );
}
function UpdatesIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <path d="M8 9h8M8 13h8M8 17h4" />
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

/** Breadcrumb trail per page. Items with `to` link back. */
const CRUMBS = [
  { match: (p) => p.startsWith('/admin/employees/new'), trail: [{ label: 'Employees', to: '/admin' }, { label: 'Add employee' }] },
  { match: (p) => /^\/admin\/employees\/[^/]+/.test(p), trail: [{ label: 'Employees', to: '/admin' }, { label: 'Details' }] },
  { match: (p) => p === '/admin/careers/new', trail: [{ label: 'Website' }, { label: 'Careers', to: '/admin/careers' }, { label: 'Add role' }] },
  { match: (p) => /^\/admin\/careers\/[^/]+/.test(p), trail: [{ label: 'Website' }, { label: 'Careers', to: '/admin/careers' }, { label: 'Edit role' }] },
  { match: (p) => p.startsWith('/admin/careers'), trail: [{ label: 'Website' }, { label: 'Careers' }] },
  { match: (p) => p.startsWith('/admin/logins'), trail: [{ label: 'People' }, { label: 'Login history' }] },
  { match: (p) => p.startsWith('/admin/contact'), trail: [{ label: 'Website' }, { label: 'Contact' }] },
  { match: (p) => p.startsWith('/admin/payments'), trail: [{ label: 'Products' }, { label: 'Payments' }] },
  { match: (p) => p.startsWith('/admin/nandi'), trail: [{ label: 'Products' }, { label: 'Nandi' }] },
  { match: (p) => p.startsWith('/admin'), trail: [{ label: 'Employees' }] },
  { match: (p) => p === '/tasks/new', trail: [{ label: 'Tasks', to: '/tasks' }, { label: 'Assign task' }] },
  { match: (p) => p.startsWith('/tasks/for/'), trail: [{ label: 'Tasks', to: '/tasks' }, { label: 'Person' }] },
  { match: (p) => /^\/tasks\/[^/]+/.test(p), trail: [{ label: 'Tasks', to: '/tasks' }, { label: 'Task' }] },
  { match: (p) => p.startsWith('/tasks'), trail: [{ label: 'Tasks' }] },
  { match: (p) => p.startsWith('/updates'), trail: [{ label: 'Reports' }] },
  { match: (p) => p.startsWith('/settings'), trail: [{ label: 'Settings' }] },
  { match: (p) => p.startsWith('/storage'), trail: [{ label: 'Storage' }] },
  { match: (p) => p.startsWith('/notifications'), trail: [{ label: 'Notifications' }] },
  { match: (p) => p.startsWith('/profile'), trail: [{ label: 'Profile' }] },
  { match: (p) => p.startsWith('/home'), trail: [{ label: 'Home' }] },
];

export default function AdminLayout({ children }) {
  const { user, signOut } = useSession();
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [open, setOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const footRef = useRef(null);
  const careersActive = pathname.startsWith('/admin/careers');
  const contactActive = pathname.startsWith('/admin/contact');
  const loginsActive = pathname.startsWith('/admin/logins');
  const nandiActive = pathname.startsWith('/admin/nandi');
  const paymentsActive = pathname.startsWith('/admin/payments');
  const websiteActive = careersActive || contactActive || nandiActive;

  const manager = isManager(user);
  const sections = [
    {
      label: 'Workspace',
      items: [
        { to: '/home', label: 'Home', icon: <HomeIcon />, active: pathname.startsWith('/home') },
        { to: '/tasks', label: 'Tasks', icon: <TasksIcon />, active: pathname.startsWith('/tasks') },
        { to: '/updates', label: 'Reports', icon: <UpdatesIcon />, active: pathname.startsWith('/updates') },
        { to: '/storage', label: 'Storage', icon: <StorageIcon />, active: pathname.startsWith('/storage') },
      ],
    },
    ...(manager ? [
      {
        label: 'People',
        items: [
          { to: '/admin', label: 'Employees', icon: <PeopleIcon />, active: pathname.startsWith('/admin') && !websiteActive && !loginsActive },
          { to: '/admin/logins', label: 'Login history', icon: <ClockIcon />, active: loginsActive },
        ],
      },
      {
        label: 'Website',
        items: [
          { to: '/admin/careers', label: 'Careers', icon: <BriefcaseIcon />, active: careersActive },
          { to: '/admin/contact', label: 'Contact', icon: <MailIcon />, active: contactActive },
        ],
      },
      { label: 'Products', items: [{ to: '/admin/nandi', label: 'Nandi', icon: <KeyIcon />, active: nandiActive }, { to: '/admin/payments', label: 'Payments', icon: <WalletIcon />, active: paymentsActive }] },
      { label: 'System', items: [{ to: '/settings', label: 'Settings', icon: <SettingsIcon />, active: pathname.startsWith('/settings') }] },
    ] : []),
  ];
  const trail = (CRUMBS.find((c) => c.match(pathname)) || CRUMBS[0]).trail;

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
          {sections.map((section, i) => (
            <div key={section.label} className="contents">
              <div className={`shell-label${i > 0 ? ' shell-label-gap' : ''}`}>{section.label}</div>
              {section.items.map((item) => (
                <Link key={item.to} to={item.to} className={`shell-item${item.active ? ' active' : ''}`} aria-current={item.active ? 'page' : undefined} title={item.label}>
                  <span className="shell-ico">{item.icon}</span>
                  <span>{item.label}</span>
                </Link>
              ))}
            </div>
          ))}
        </nav>

        <div className="shell-foot" ref={footRef}>
          {menuOpen && (
            <div className="shell-menu" role="menu" aria-label="Account">
              <div className="shell-menu-head">
                <Avatar user={user} className="shell-avatar shell-avatar-lg" />
                <span className="shell-menu-who">
                  <strong>{user?.name}</strong>
                  <small>{user?.email}</small>
                  <em>{user?.role}</em>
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
          <button type="button" className="shell-chip" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)} title={user?.name}>
            <Avatar user={user} className="shell-avatar" />
            <span className="shell-meta">
              <strong>{user?.name}</strong>
              <small>{user?.role}</small>
            </span>
            <span className={`shell-caret${menuOpen ? ' open' : ''}`}><ChevronIcon /></span>
          </button>
          <small className="shell-copy">© NandiVex Technologies</small>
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
            <NotificationBell />
          </div>
        </header>
        <main className="min-w-0 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">{children}</main>
      </div>
    </div>
  );
}
