import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AdminLayout from '../../components/admin/AdminLayout.jsx';
import { useToast } from '../../components/Toast.jsx';
import CareerInterests from './CareerInterests.jsx';
import { getCareers, reorderCareerRoles } from '../../lib/careersApi.js';
import { KIND_LABEL, STATUS_LABEL } from '../../lib/careerRules.js';

const SITE_CAREERS_URL = 'https://nandivex.com/careers';

const icon = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
const PlusIcon = () => <svg {...icon} strokeWidth="2.5"><path d="M12 5v14M5 12h14" /></svg>;
const GripIcon = () => <svg {...icon} strokeWidth="3"><path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" /></svg>;
const ChevronIcon = () => <svg {...icon}><path d="m9 6 6 6-6 6" /></svg>;
const ExternalIcon = () => <svg {...icon}><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>;

const STATUS_STYLE = {
  open: 'bg-emerald-500/10 text-emerald-700',
  upcoming: 'bg-tint text-accent-dark',
  hidden: 'bg-soft text-muted',
};

const iconBtn = 'grid h-9 w-9 flex-none place-items-center rounded-full text-muted transition enabled:hover:bg-tint enabled:hover:text-accent disabled:opacity-30';

export default function Careers() {
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [filter, setFilter] = useState('all');
  const [busy, setBusy] = useState(false);

  useEffect(() => { getCareers().then(setData).catch((err) => setLoadError(err.message)); }, []);

  const [kind, setKind] = useState('Career');
  const roles = data?.roles || [];
  const kindRoles = roles.filter((r) => r.kind === kind);
  const kindCounts = { Career: 0, Internship: 0 };
  for (const r of roles) kindCounts[r.kind] += 1;
  const counts = { all: kindRoles.length, open: 0, upcoming: 0, hidden: 0 };
  for (const r of kindRoles) counts[r.status] += 1;
  const shown = filter === 'all' ? kindRoles : kindRoles.filter((r) => r.status === filter);
  const kindName = kind === 'Internship' ? 'internship' : 'job';

  const setRoles = (next) => setData((d) => ({ ...d, roles: next }));

  // A message passed in through navigation (after saving a role) is shown once as a toast.
  const shownFor = useRef(null);
  useEffect(() => {
    if (!location.state?.toast || shownFor.current === location.key) return;
    shownFor.current = location.key;
    toast.success(location.state.toast);
    navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate, toast]);

  // Drag a card (by its grip) onto another to move it there. The grip also answers the arrow keys.
  const [dragId, setDragId] = useState(null);
  const [overId, setOverId] = useState(null);

  // Works with a finger as well as a mouse: the grip captures the pointer, and the row under it is found by position.
  const rowAt = (x, y) => document.elementFromPoint(x, y)?.closest('[data-role-id]')?.getAttribute('data-role-id') || null;
  function trackOver(e) {
    const id = rowAt(e.clientX, e.clientY);
    if (id !== overId) setOverId(id);
    // Scroll the page when the finger nears the top or bottom edge.
    if (e.clientY < 90) window.scrollBy(0, -12);
    else if (e.clientY > window.innerHeight - 90) window.scrollBy(0, 12);
  }

  // Moves `role` to the place of `target` among the roles being shown; the order is saved at once.
  async function moveTo(role, target) {
    if (!target || role.id === target.id || busy) return;
    const from = shown.findIndex((r) => r.id === role.id);
    const to = shown.findIndex((r) => r.id === target.id);
    if (from < 0 || to < 0) return;
    const nextShown = shown.slice();
    nextShown.splice(to, 0, nextShown.splice(from, 1)[0]);
    // The shown roles keep the slots they had in the full list, so a filtered view never disturbs hidden ones.
    const slots = roles.map((r, i) => (shown.some((s) => s.id === r.id) ? i : -1)).filter((i) => i >= 0);
    const ids = roles.map((r) => r.id);
    slots.forEach((slot, k) => { ids[slot] = nextShown[k].id; });
    const before = roles;
    setRoles(ids.map((id) => roles.find((r) => r.id === id)));
    setBusy(true);
    try {
      setRoles(await reorderCareerRoles(ids));
    } catch (err) {
      setRoles(before);
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  const tabs = [['all', 'All'], ['open', 'Open'], ['upcoming', 'Coming soon'], ['hidden', 'Hidden']];

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl">Careers</h1>
            <p className="mt-1 text-sm text-muted">The roles on the Careers page of nandivex.com. Saved changes show on the website straight away.</p>
          </div>
          <a href={SITE_CAREERS_URL} target="_blank" rel="noreferrer" className="btn-line w-full flex-none justify-center sm:w-auto"><ExternalIcon /> View on website</a>
        </div>

        {loadError && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{loadError}</p>}

        {data && (
          <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
            <div className="border-b border-line px-4 py-4 sm:px-8">
              <div className="flex rounded-full border border-line bg-soft p-1 sm:inline-flex" role="tablist" aria-label="Jobs or internships">
                {[['Career', 'Jobs'], ['Internship', 'Internships']].map(([key, label]) => (
                  <button key={key} type="button" role="tab" aria-selected={kind === key} onClick={() => { setKind(key); setFilter('all'); }}
                    className={`flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-5 py-2 text-sm font-bold transition sm:flex-none ${kind === key ? 'bg-accent text-white shadow-lift' : 'text-muted hover:text-ink'}`}>
                    {label}
                    <span className={`inline-flex min-w-[22px] items-center justify-center rounded-full px-1.5 text-[12px] font-bold tabular-nums ${kind === key ? 'bg-white/25 text-white' : 'bg-surface text-ink'}`}>{kindCounts[key]}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-3 border-b border-line px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-8">
              <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Filter by status">
                {tabs.map(([key, label]) => (
                  <button key={key} type="button" role="tab" aria-selected={filter === key} onClick={() => setFilter(key)}
                    className={`flex-none whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition ${filter === key ? 'border-accent bg-accent text-white' : 'border-line text-muted hover:border-accent/50 hover:bg-tint hover:text-accent'}`}>
                    {label} <span className={`ml-1 inline-flex min-w-[22px] items-center justify-center rounded-full px-1.5 text-[12px] font-bold tabular-nums ${filter === key ? 'bg-white/25 text-white' : 'bg-soft text-ink'}`}>{counts[key]}</span>
                  </button>
                ))}
              </div>
              <Link to={`/admin/careers/new?kind=${kind}`}className="btn-solid w-full justify-center !py-2.5 text-[13px] sm:w-auto"><PlusIcon /> Add {kindName}</Link>
            </div>

            {shown.length === 0 ? (
              <div className="p-10 text-center">
                <p className="font-display text-lg font-bold">{kindRoles.length === 0 ? `No ${kindName}s yet` : `No ${kindName}s here`}</p>
                <p className="mt-1 text-sm text-muted">{kindRoles.length === 0 ? `Add the first ${kindName} to show it on the website.` : `Pick another tab, or add a ${kindName}.`}</p>
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {shown.map((r, i) => (
                  <li key={r.id} data-role-id={r.id}
                    className={`transition ${dragId === r.id ? 'opacity-40' : ''} ${overId === r.id && dragId && dragId !== r.id ? 'bg-tint/60 ring-2 ring-inset ring-accent' : ''}`}>
                    <div className="flex items-center gap-2 px-3 py-3.5 transition hover:bg-soft/50 sm:gap-3 sm:px-6">
                    <button type="button" disabled={busy} aria-label={`Move ${r.title}. Drag, or use the up and down arrow keys.`} title="Drag to reorder"
                      onPointerDown={(e) => { if (e.button > 0) return; e.currentTarget.setPointerCapture(e.pointerId); setDragId(r.id); setOverId(null); }}
                      onPointerMove={(e) => { if (dragId === r.id) trackOver(e); }}
                      onPointerUp={(e) => { if (dragId !== r.id) return; const id = rowAt(e.clientX, e.clientY); setDragId(null); setOverId(null); if (id) moveTo(r, shown.find((x) => x.id === id)); }}
                      onPointerCancel={() => { setDragId(null); setOverId(null); }}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowUp') { e.preventDefault(); moveTo(r, shown[i - 1]); }
                        if (e.key === 'ArrowDown') { e.preventDefault(); moveTo(r, shown[i + 1]); }
                      }}
                      className={`${iconBtn} cursor-grab touch-none active:cursor-grabbing`}><GripIcon /></button>
                    <Link to={`/admin/careers/${r.id}`} className="min-w-0 flex-1 text-left">
                      <span className="block truncate text-[15px] font-semibold">{r.title}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                        <span className={`rounded-full px-2.5 py-0.5 font-semibold ${STATUS_STYLE[r.status]}`}>{STATUS_LABEL[r.status]}</span>
                        <span className="rounded-full bg-soft px-2.5 py-0.5 font-semibold text-muted">{KIND_LABEL[r.kind]}</span>
                        {r.skills.length > 0 && <span className="hidden truncate text-muted sm:inline">{r.skills.slice(0, 4).join(', ')}{r.skills.length > 4 ? '…' : ''}</span>}
                      </span>
                      {r.skills.length > 0 && <span className="mt-1 block truncate text-xs text-muted sm:hidden">{r.skills.slice(0, 3).join(', ')}{r.skills.length > 3 ? '…' : ''}</span>}
                    </Link>
                    <Link to={`/admin/careers/${r.id}`} tabIndex={-1} aria-hidden="true" className="grid h-9 w-9 flex-none place-items-center text-muted"><ChevronIcon /></Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {data && <CareerInterests />}

        {!data && !loadError && <p className="p-8 text-center text-sm text-muted">Loading…</p>}
      </div>

    </AdminLayout>
  );
}
