import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import IssueAreaSettings from '../components/IssueAreaSettings.jsx';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import Select from '../components/Select.jsx';
import { useToast } from '../components/Toast.jsx';
import { isManager, isSuperAdmin, useSession } from '../lib/session.jsx';
import { fmtDateTime } from '../lib/taskRules.js';
import { decideSuggestion, listSuggestions } from '../lib/teamApi.js';

const TABS = [['pending', 'Pending'], ['accepted', 'Accepted']];
// [selected badge, other badge], and the tag on each row.
const BADGE = {
  pending: ['bg-amber-500 text-white', 'bg-amber-500/15 text-amber-700'],
  accepted: ['bg-emerald-600 text-white', 'bg-emerald-500/10 text-emerald-700'],
};

export default function Suggestions() {
  const { user } = useSession();
  const toast = useToast();
  const manager = isManager(user);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('pending');
  const [area, setArea] = useState('');
  const [busy, setBusy] = useState(false);
  // A manager who also looks after areas keeps that work apart from the admin view of everything.
  const [picked, setPicked] = useState(null); // 'mine' | 'all' once chosen

  const load = useCallback(() => listSuggestions().then(setData).catch((e) => setError(e.message)), []);
  // Reloads on leaving the Areas tab, so new or renamed areas show up.
  const managing = tab === 'areas';
  useEffect(() => { if (!managing) load(); }, [managing, load]);

  async function decide(id, decision) {
    setBusy(true);
    try {
      await decideSuggestion(id, decision);
      toast.success(decision === 'accept' ? 'Accepted' : 'Rejected');
    } catch (err) {
      toast.error(err.message);
    } finally {
      await load();
      setBusy(false);
    }
  }

  const mine = data?.suggestions.filter((s) => s.mine) ?? [];
  const hasMine = manager && !!data?.myAreas.length;
  const scope = !hasMine ? 'all' : picked ?? (mine.some((s) => s.status === 'pending') ? 'mine' : 'all');
  const areaOptions = !data ? [] : scope === 'mine' || !manager ? data.myAreas : [...new Set([...data.areas, ...data.suggestions.map((s) => s.area)])];
  const areaFilter = areaOptions.includes(area) ? area : '';
  const inArea = (scope === 'mine' ? mine : data?.suggestions ?? []).filter((s) => !areaFilter || s.area === areaFilter);
  const shown = inArea.filter((s) => s.status === tab);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl">Suggestions</h1>
          <p className="mt-1 text-sm text-muted">Sharing an idea is optional. The people looking after that area accept or reject it.</p>
        </div>
        <Link to="/suggestions/new" className="btn-solid w-full justify-center sm:w-auto">Share an idea</Link>
      </div>

      {hasMine && (
        <div className="flex w-full rounded-full border border-line bg-surface p-1 sm:w-80" role="group" aria-label="Which suggestions">
          {[['mine', 'My suggestions'], ['all', 'Admin: all']].map(([key, label]) => (
            <button key={key} type="button" aria-pressed={scope === key} onClick={() => { setPicked(key); if (key === 'mine' && tab === 'areas') setTab('pending'); }}
              className={`flex-1 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-semibold transition ${scope === key ? 'bg-accent text-white' : 'text-muted hover:text-accent'}`}>{label}</button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line">
        <div className="flex w-full gap-6 overflow-x-auto sm:w-auto" role="tablist" aria-label="Suggestion status">
          {[...TABS, ...(scope === 'all' && isSuperAdmin(user) ? [['areas', 'Areas']] : [])].map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
              className={`flex flex-none items-center gap-2 whitespace-nowrap border-b-2 pb-3 text-sm font-semibold transition ${tab === key ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-accent'}`}>
              {label}
              {inArea.some((s) => s.status === key) && (
                <span className={`inline-grid h-5 min-w-[20px] place-items-center rounded-full px-1.5 text-[11px] font-bold tabular-nums ${BADGE[key][tab === key ? 0 : 1]}`}>
                  {inArea.filter((s) => s.status === key).length}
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
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          {shown.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
              <span className="min-w-0 flex-1 basis-64">
                <span className="block whitespace-pre-wrap break-words text-[15px] font-semibold">{s.idea}</span>
                <span className="mt-0.5 block text-[13px] text-muted"><span className="font-bold text-ink">{s.area}</span> · by {s.author}, {fmtDateTime(s.createdAt)}{s.status === 'accepted' ? ` · accepted by ${s.decidedBy}` : ''}</span>
              </span>
              <span className="flex flex-wrap items-center gap-2">
                {s.canDecide ? (
                  <>
                    <button type="button" disabled={busy} onClick={() => decide(s.id, 'accept')} className="btn-solid !py-2 text-[13px]">Accept</button>
                    <button type="button" disabled={busy} onClick={() => decide(s.id, 'reject')} className="btn-line !py-2 text-[13px]">Reject</button>
                  </>
                ) : (
                  <span className={`flex-none rounded-full px-2.5 py-1 text-xs font-semibold ${BADGE[s.status][1]}`}>{s.status === 'accepted' ? 'Accepted' : 'Waiting for an answer'}</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
