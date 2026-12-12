import { useEffect, useMemo, useRef, useState } from 'react';
import LoadingSkeleton from '../../components/LoadingSkeleton.jsx';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Select from '../../components/Select.jsx';
import { useToast } from '../../components/Toast.jsx';
import { isLeadership, roleLabel } from '../../data/roles.js';
import { isSuperAdmin, useSession } from '../../lib/session.jsx';
import { listEmployees } from '../../lib/employeesApi.js';

const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');

function RoleBadge({ role }) {
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${isLeadership(role) ? 'bg-accent text-white' : 'bg-tint text-accent-dark'}`}>{roleLabel(role)}</span>
  );
}

/* "Active now" while they are using the app, otherwise how long ago they were last here. */
function lastActiveText(iso) {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 5) return 'Active now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} d ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function StatusBadge({ person }) {
  const invited = person.status !== 'active' || !person.lastActiveAt;
  const now = !invited && Date.now() - new Date(person.lastActiveAt).getTime() < 5 * 60000;
  const tone = invited ? 'border-amber-500/30 bg-amber-500/10 text-amber-700' : now ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700' : 'border-line bg-soft text-muted';
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold ${tone}`}>
      {invited ? 'Login sent' : lastActiveText(person.lastActiveAt)}
    </span>
  );
}

const STAT_TONES = {
  stable: 'border-blue-500/30 bg-blue-500/5 text-blue-600',
  ok: 'border-emerald-500/30 bg-emerald-500/5 text-emerald-600',
  warn: 'border-amber-500/40 bg-amber-500/5 text-amber-600',
};

function Stat({ label, value, tone, className = '' }) {
  return (
    <div className={`rounded-2xl border p-4 shadow-card sm:p-5 ${STAT_TONES[tone]} ${className}`}>
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 font-display text-3xl font-extrabold">{value}</p>
    </div>
  );
}

export default function Employees() {
  const location = useLocation();
  const navigate = useNavigate();
  const [people, setPeople] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const toast = useToast();
  const { user } = useSession();

  useEffect(() => {
    listEmployees().then(setPeople).catch((err) => { setLoadError(err.message); setPeople([]); });
  }, []);
  // A message passed in through navigation (e.g. after adding or removing someone) is shown once as a toast.
  const shownFor = useRef(null);
  useEffect(() => {
    if (!location.state?.toast || shownFor.current === location.key) return;
    shownFor.current = location.key; // once per visit, even if React runs this effect twice
    (location.state.ok === false ? toast.error : toast.success)(location.state.toast);
    navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate, toast]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (people || []).filter((p) =>
      (roleFilter === 'all' || p.role === roleFilter) &&
      (!q || p.name.toLowerCase().includes(q) || (p.employeeId ?? '').toLowerCase().includes(q)))
      // Founder and Co-Founder first, then everyone else A to Z by name.
      .sort((a, b) => Number(isLeadership(b.role)) - Number(isLeadership(a.role)) || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }, [people, query, roleFilter]);

  const roleOptions = [...new Set((people || []).map((p) => p.role))].sort((a, b) => a.localeCompare(b));
  const waiting = (people || []).filter((p) => p.status !== 'active').length;
  // Signed in before, but not seen in the last 12 hours (people still waiting to sign in for the first time are counted under Invited).
  const away = (people || []).filter((p) => p.status === 'active' && (!p.lastActiveAt || Date.now() - new Date(p.lastActiveAt).getTime() > 12 * 3600 * 1000)).length;

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <Stat label="People" value={people ? people.length : '–'} tone="stable" />
        <Stat label="Invited" value={people ? waiting : '–'} tone={waiting ? 'warn' : 'ok'} />
        <Stat label="Inactive 12h+" value={people ? away : '–'} tone={away ? 'warn' : 'ok'} className="col-span-2 sm:col-span-1" />
      </div>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative sm:w-full sm:max-w-sm">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or Employee ID" aria-label="Search by name or Employee ID" className="field !pl-11" />
        </div>
        <Select aria-label="Filter by role" value={roleFilter} onChange={setRoleFilter} options={[{ value: 'all', label: 'All roles' }, ...roleOptions.map((r) => ({ value: r, label: roleLabel(r) }))]} className="sm:w-[220px]" />
        <Link to="/documents" className={`btn-line sm:ml-auto`}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></svg>
          Documents
        </Link>
        {isSuperAdmin(user) && <Link to="/admin/employees/new" className="btn-solid">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          Add employee
        </Link>}
      </div>

      <div className="mt-5 overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        {people === null ? (
          <LoadingSkeleton />
        ) : shown.length === 0 ? (
          <div className="p-10 text-center">
            <p className="font-display text-lg font-bold">{people.length === 0 ? 'No employees yet' : 'No one matches'}</p>
            <p className="mt-1 text-sm text-muted">{people.length === 0 ? 'Add the first person to get started.' : 'Try a different name, Employee ID, or role.'}</p>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            <li className="hidden grid-cols-[minmax(0,1.5fr)_minmax(0,1.5fr)_120px_130px] gap-4 bg-soft px-6 py-3 text-xs font-bold uppercase tracking-wider text-muted lg:grid">
              <span>Name</span><span>Employee ID</span><span>Role</span><span>Last active</span>
            </li>
            {shown.map((p) => (
              <li key={p.id} onClick={() => navigate(`/admin/employees/${p.id}`)} className="group grid grid-cols-1 cursor-pointer gap-3 px-5 py-4 transition hover:bg-soft/60 sm:px-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.5fr)_120px_130px] lg:items-center lg:gap-4">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-tint font-display text-sm font-bold text-accent-dark">{initials(p.name)}</span>
                  <span className="min-w-0"><Link to={`/admin/employees/${p.id}`} onClick={(e) => e.stopPropagation()} className="block truncate font-semibold group-hover:text-accent">{p.name}</Link><span className="block text-xs text-muted">Added {fmtDate(p.createdAt)}</span></span>
                </div>
                <span className="min-w-0 text-sm text-muted">
                  <span className="mr-2 font-medium lg:hidden">Employee ID</span>
                  <span className="font-mono text-[13px] [overflow-wrap:anywhere]">{p.employeeId}</span>
                </span>
                <div className="flex flex-wrap items-center gap-2 lg:contents">
                  <span><RoleBadge role={p.role} /></span>
                  <span><StatusBadge person={p} /></span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {loadError && <p role="alert" className="mt-4 text-sm text-red-600">{loadError}</p>}

    </>
  );
}
