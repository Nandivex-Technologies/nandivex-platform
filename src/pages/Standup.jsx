import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Checkbox from '../components/Checkbox.jsx';
import DatePicker from '../components/DatePicker.jsx';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import { useToast } from '../components/Toast.jsx';
import { isManager, useSession } from '../lib/session.jsx';
import { fmtDate } from '../lib/taskRules.js';
import { getStandups, setStandupVisibility } from '../lib/teamApi.js';

export const STATUSES = [['DONE', 'Done', 'bg-emerald-500/10 text-emerald-700'], ['IN_PROGRESS', 'In progress', 'bg-amber-500/10 text-amber-700'], ['BLOCKED', 'Blocked', 'bg-red-500/10 text-red-600']];
const card = 'rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6';
function UpdateCard({ update }) {
  return (
    <article className={`${card} space-y-3`}>
      <div>
        <h3 className="text-base">{update.name}</h3>
        <p className="text-[12px] text-muted">{update.role}</p>
      </div>
      {update.items.length > 0 && (
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Work done</p>
          <ul className="mt-1.5 space-y-1.5">
            {update.items.map((item, i) => {
              const [, label, tone] = STATUSES.find(([key]) => key === item.status);
              return (
                <li key={i} className="flex items-start justify-between gap-3 text-[14px]">
                  <span className="min-w-0 break-words">{item.title}</span>
                  <span className={`flex-none rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${tone}`}>{label}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {update.plan && (
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Next</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-[14px]">{update.plan}</p>
        </div>
      )}
      {update.blockers && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/5 px-3 py-2">
          <p className="text-[11px] font-bold uppercase tracking-wide text-red-600">Blocked by</p>
          <p className="mt-0.5 whitespace-pre-wrap break-words text-[14px]">{update.blockers}</p>
        </div>
      )}
    </article>
  );
}

export default function Standup() {
  const { user } = useSession();
  const manager = isManager(user);
  const toast = useToast();
  const [date, setDate] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  // Managers keep their own update apart from the admin view of the team.
  const [scope, setScope] = useState('team'); // 'mine' | 'team'
  const own = manager && scope === 'mine';
  const team = data?.seesTeam && !own;
  const updates = (own ? data?.updates.filter((u) => u.userId === user.id) : data?.updates) ?? [];

  const load = useCallback(() => getStandups(date).then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message)), [date]);
  useEffect(() => { load(); }, [load]);

  async function share(teamVisible) {
    try {
      await setStandupVisibility(teamVisible);
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl">Daily standup</h1>
          <p className="mt-1 text-sm text-muted">At the end of the day: what you did, what is next, and what is in the way.</p>
        </div>
        {data && <Link to="/standup/write" className="btn-solid w-full justify-center sm:w-auto">{data.mine ? 'Edit my update' : 'Write my update'}</Link>}
      </div>
      {manager && (
        <div className="flex w-full rounded-full border border-line bg-surface p-1 sm:w-72" role="group" aria-label="Which updates">
          {[['mine', 'My standup'], ['team', 'Admin: team']].map(([key, label]) => (
            <button key={key} type="button" aria-pressed={scope === key} onClick={() => setScope(key)}
              className={`flex-1 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-semibold transition ${scope === key ? 'bg-accent text-white' : 'text-muted hover:text-accent'}`}>{label}</button>
          ))}
        </div>
      )}
      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {!data && !error && <LoadingSkeleton />}
      {data && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg">{team ? 'Team' : 'My update'} · {data.date === data.today ? 'Today' : fmtDate(`${data.date}T00:00:00`)}</h2>
            <DatePicker value={data.date} onChange={(v) => setDate(v)} max={data.today} className="w-full sm:w-52" />
          </div>
          {manager && !own && <Checkbox checked={data.teamVisible} onChange={(e) => share(e.target.checked)}>Everyone can see the team's updates</Checkbox>}
          {team && data.missing.length > 0 && (
            <p className="rounded-xl border border-amber-500/40 bg-amber-500/5 px-4 py-3 text-[13px]"><span className="font-semibold text-amber-700">Not submitted:</span> {data.missing.join(', ')}</p>
          )}
          {updates.length === 0
            ? <p className={`${card} text-center text-sm text-muted`}>No updates for this day.</p>
            : <div className="grid gap-4 lg:grid-cols-2">{updates.map((u) => <UpdateCard key={u.id} update={u} />)}</div>}
        </>
      )}
    </div>
  );
}
