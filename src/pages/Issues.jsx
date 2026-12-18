import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import IssueAreaSettings from '../components/IssueAreaSettings.jsx';
import IssueStatus, { PriorityTag } from '../components/IssueStatus.jsx';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import Pager, { usePaged } from '../components/Pager.jsx';
import Select from '../components/Select.jsx';
import { isManager, isSuperAdmin, useSession } from '../lib/session.jsx';
import { fmtDateTime } from '../lib/taskRules.js';
import { listIssues } from '../lib/teamApi.js';

const TABS = [['open', 'Open'], ['review', 'To approve'], ['closed', 'Closed']];
// Count badges match the status colours: [selected, not selected].
const BADGE = {
  open: ['bg-red-600 text-white', 'bg-red-500/10 text-red-600'],
  review: ['bg-amber-500 text-white', 'bg-amber-500/15 text-amber-700'],
  closed: ['bg-emerald-600 text-white', 'bg-emerald-500/10 text-emerald-700'],
};

export default function Issues() {
  const { user } = useSession();
  const manager = isManager(user);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('open');
  const [area, setArea] = useState('');
  // A manager who also looks after areas keeps that work apart from the admin view of everything.
  const [picked, setPicked] = useState(null); // 'mine' | 'all' once chosen

  // Reloads on leaving the Areas tab, so new or renamed areas show up.
  const managing = tab === 'areas';
  useEffect(() => { if (!managing) listIssues().then(setData).catch((e) => setError(e.message)); }, [managing]);

  const mine = data?.issues.filter((i) => i.handledByMe || i.reporterId === user.id || i.fixerId === user.id) ?? [];
  // The My issues view is only for someone who looks after an area.
  const hasMine = manager && !!data?.myAreas.length;
  const scope = !hasMine ? 'all' : picked ?? (mine.some((i) => i.status !== 'closed') ? 'mine' : 'all');
  // My issues filters only by the areas this person looks after; Admin lists every area.
  const areaOptions = !data ? [] : scope === 'mine' || !manager ? data.myAreas : [...new Set([...data.areas, ...data.issues.map((i) => i.area)])];
  const areaFilter = areaOptions.includes(area) ? area : '';
  const inArea = (scope === 'mine' ? mine : data?.issues ?? []).filter((i) => !areaFilter || i.area === areaFilter);
  // Urgent first, then newest.
  const rank = { urgent: 0, normal: 1, low: 2 };
  const shown = inArea.filter((i) => i.status === tab).sort((a, b) => rank[a.priority] - rank[b.priority]);
  const paged = usePaged(shown, 10, `${scope}-${tab}-${areaFilter}`);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl">Issues</h1>
          <p className="mt-1 text-sm text-muted">Anyone can raise one. The people looking after that area fix it, and only the person who raised it can approve.</p>
        </div>
        <Link to="/issues/new" className="btn-solid w-full justify-center sm:w-auto">Report issue</Link>
      </div>

      {hasMine && (
        <div className="flex w-full rounded-full border border-line bg-surface p-1 sm:w-72" role="group" aria-label="Which issues">
          {[['mine', 'My issues'], ['all', 'Admin: all issues']].map(([key, label]) => (
            <button key={key} type="button" aria-pressed={scope === key} onClick={() => { setPicked(key); if (key === 'mine' && tab === 'areas') setTab('open'); }}
              className={`flex-1 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-semibold transition ${scope === key ? 'bg-accent text-white' : 'text-muted hover:text-accent'}`}>{label}</button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line">
        <div className="flex w-full justify-between gap-3 overflow-x-auto sm:w-auto sm:justify-start sm:gap-6" role="tablist" aria-label="Issue status">
          {[...TABS, ...(scope === 'all' && isSuperAdmin(user) ? [['areas', 'Areas']] : [])].map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
              className={`flex flex-none items-center gap-1.5 whitespace-nowrap border-b-2 pb-3 text-[13px] font-semibold transition sm:gap-2 sm:text-sm ${tab === key ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-accent'}`}>
              {label}
              {inArea.some((i) => i.status === key) && (
                <span className={`inline-grid h-5 min-w-[20px] place-items-center rounded-full px-1.5 text-[11px] font-bold tabular-nums ${BADGE[key][tab === key ? 0 : 1]}`}>
                  {inArea.filter((i) => i.status === key).length}
                </span>
              )}
            </button>
          ))}
        </div>
        {!managing && areaOptions.length > 0 && (
          <Select value={areaFilter} onChange={setArea} aria-label="Filter by area" clearLabel="All areas" placeholder="All areas" className="mb-2 w-full sm:w-56"
            options={areaOptions.map((a) => ({ value: a, label: a }))} />
        )}
      </div>

      {managing && <IssueAreaSettings />}
      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {!data && !error && <LoadingSkeleton />}
      {!managing && data && !shown.length && <p className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-muted shadow-card">Nothing here.</p>}
      {!managing && shown.length > 0 && (
        <>
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          {paged.rows.map((i) => (
            <li key={i.id}>
              <Link to={`/issues/${i.id}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition hover:bg-tint/50">
                <span className="min-w-0 flex-1 basis-64">
                  <span className="block break-words text-[15px] font-semibold"><span className="mr-2 inline-block align-middle rounded-full border border-accent/20 bg-tint px-2.5 py-0.5 font-mono text-xs font-semibold text-accent-dark">{i.code}</span>{i.title}</span>
                  <span className="mt-0.5 block text-[13px] text-muted"><span className="font-bold text-ink">{i.area}</span> · raised by {i.reporter}, {fmtDateTime(i.createdAt)}{i.status !== 'open' && i.fixer ? ` · fixed by ${i.fixer}` : ''}</span>
                </span>
                <span className="flex min-w-0 flex-wrap items-center gap-2"><PriorityTag priority={i.priority} /><IssueStatus status={i.status} /></span>
              </Link>
            </li>
          ))}
        </ul>
        {paged.total > paged.size && <div className="pt-1"><Pager {...paged} /></div>}
        </>
      )}

    </div>
  );
}
