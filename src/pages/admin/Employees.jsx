import { useEffect, useMemo, useRef, useState } from 'react';
import LoadingSkeleton from '../../components/LoadingSkeleton.jsx';
import Pager, { usePaged } from '../../components/Pager.jsx';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Select from '../../components/Select.jsx';
import { useToast } from '../../components/Toast.jsx';
import { isLeadership, roleLabel } from '../../data/roles.js';
import { isSuperAdmin, useSession } from '../../lib/session.jsx';
import { accessLabel, listEmployees } from '../../lib/employeesApi.js';

const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');

function RoleBadge({ role }) {
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${isLeadership(role) ? 'bg-accent text-white' : 'bg-tint text-accent-dark'}`}>{roleLabel(role)}</span>
  );
}

function StatusBadge({ person }) {
  const tone = person.status === 'active' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700' : 'border-line bg-soft text-muted';
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold ${tone}`}>
      {accessLabel[person.status]}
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

  const paged = usePaged(shown, 15, `${query}-${roleFilter}`);
  const roleOptions = [...new Set((people || []).map((p) => p.role))].sort((a, b) => a.localeCompare(b));
  const active = (people || []).filter((p) => p.status === 'active' && !isSuperAdmin(p)).length;
  const waiting = (people || []).filter((p) => ['invited', 'invite-needed', 'offer-pending'].includes(p.status)).length;
  const deactivated = (people || []).filter((p) => p.status === 'deactivated').length;

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <Stat label="Active team" value={people ? active : '–'} tone="stable" />
        <Stat label="Joining" value={people ? waiting : '–'} tone={waiting ? 'warn' : 'ok'} />
        <Stat label="Deactivated" value={people ? deactivated : '–'} tone="stable" className="col-span-2 sm:col-span-1" />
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
          <>
          <ul className="divide-y divide-line">
            <li className="hidden grid-cols-[minmax(0,1.5fr)_minmax(0,1.5fr)_120px_130px] gap-4 bg-soft px-6 py-3 text-xs font-bold uppercase tracking-wider text-muted lg:grid">
              <span>Name</span><span>Employee ID</span><span>Portal role</span><span>Portal access</span>
            </li>
            {paged.rows.map((p) => (
              <li key={p.id} onClick={() => navigate(`/admin/employees/${p.id}`)} className="group grid grid-cols-1 cursor-pointer gap-3 px-5 py-4 transition hover:bg-soft/60 sm:px-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.5fr)_120px_130px] lg:items-center lg:gap-4">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-tint font-display text-sm font-bold text-accent-dark">{initials(p.name)}</span>
                  <span className="min-w-0"><Link to={`/admin/employees/${p.id}`} onClick={(e) => e.stopPropagation()} className="block truncate font-semibold group-hover:text-accent">{p.name}</Link><span className="block text-xs text-muted">{isSuperAdmin(p) ? 'System account' : `Added ${fmtDate(p.createdAt)}`}</span></span>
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
          {paged.total > paged.size && <div className="border-t border-line px-5 py-3"><Pager {...paged} /></div>}
          </>
        )}
      </div>

      {loadError && <p role="alert" className="mt-4 text-sm text-red-600">{loadError}</p>}

    </>
  );
}
