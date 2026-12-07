import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import IssueAreaSettings from '../components/IssueAreaSettings.jsx';
import IssueStatus, { LockTag, PriorityTag } from '../components/IssueStatus.jsx';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import { isManager, useSession } from '../lib/session.jsx';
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

  // Reloads on leaving the Areas tab, so new or renamed areas show up.
  const managing = tab === 'areas';
  useEffect(() => { if (!managing) listIssues().then(setData).catch((e) => setError(e.message)); }, [managing]);

  const inArea = data?.issues.filter((i) => !area || i.area === area) ?? [];
  // Urgent first, then newest.
  const rank = { urgent: 0, normal: 1, low: 2 };
  const shown = inArea.filter((i) => i.status === tab).sort((a, b) => rank[a.priority] - rank[b.priority]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl">Issues</h1>
          <p className="mt-1 text-sm text-muted">Anyone can raise one and someone else fixes it. Only the person who raised it can approve the fix.</p>
        </div>
        <Link to="/issues/new" className="btn-solid w-full justify-center sm:w-auto">Raise an issue</Link>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line">
        <div className="flex w-full justify-between gap-3 overflow-x-auto sm:w-auto sm:justify-start sm:gap-6" role="tablist" aria-label="Issue status">
          {[...TABS, ...(manager ? [['areas', 'Areas']] : [])].map(([key, label]) => (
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
        {!managing && <select value={area} onChange={(e) => setArea(e.target.value)} aria-label="Filter by area" className="field mb-2 w-full sm:w-48">
          <option value="">All areas</option>
          {data && [...new Set([...data.areas, ...data.issues.map((i) => i.area)])].map((a) => <option key={a} value={a}>{a}</option>)}
        </select>}
      </div>

      {managing && <IssueAreaSettings />}
      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {!data && !error && <LoadingSkeleton />}
      {!managing && data && !shown.length && <p className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-muted shadow-card">Nothing here.</p>}
      {!managing && shown.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          {shown.map((i) => (
            <li key={i.id}>
              <Link to={`/issues/${i.id}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition hover:bg-tint/50">
                <span className="min-w-0 flex-1 basis-64">
                  <span className="block break-words text-[15px] font-semibold"><span className="mr-2 inline-block align-middle rounded-full border border-accent/20 bg-tint px-2.5 py-0.5 font-mono text-xs font-semibold text-accent-dark">{i.code}</span>{i.title}</span>
                  <span className="mt-0.5 block text-[13px] text-muted"><span className="font-bold text-ink">{i.area}</span> · raised by {i.reporter}, {fmtDateTime(i.createdAt)}{i.status === 'open' && i.assignee ? ` · ${i.assignee} is on it` : ''}{i.status !== 'open' && i.fixer ? ` · fixed by ${i.fixer}` : ''}</span>
                </span>
                <span className="flex items-center gap-2">{i.status === 'open' && i.assignee && <LockTag name={i.assignee} />}<PriorityTag priority={i.priority} /><IssueStatus status={i.status} /></span>
              </Link>
            </li>
          ))}
        </ul>
      )}

    </div>
  );
}
