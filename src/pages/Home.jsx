import { useEffect, useState } from 'react';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import { Link, useSearchParams } from 'react-router-dom';
import Avatar from '../components/Avatar.jsx';
import HomeCharts from '../components/HomeCharts.jsx';
import HomeToday, { StandupReminder } from '../components/HomeToday.jsx';
import { StatsTiles, taskStats } from '../components/tasks/PersonTasks.jsx';
import { browseStorage, formatBytes } from '../lib/storageApi.js';
import { listEmployees } from '../lib/employeesApi.js';
import { isManager, isSuperAdmin, useSession } from '../lib/session.jsx';
import { getContactMessages } from '../lib/contactApi.js';
import { statusOf } from '../lib/taskRules.js';
import { listTasks } from '../lib/tasksApi.js';


function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

const TONES = {
  danger: { card: 'border-red-500/30 bg-red-500/5', value: 'text-red-600', word: 'Danger' },
  ok: { card: 'border-emerald-500/30 bg-emerald-500/5', value: 'text-emerald-600', word: 'OK' },
  stable: { card: 'border-blue-500/30 bg-blue-500/5', value: 'text-blue-600', word: 'Stable' },
  warn: { card: 'border-amber-500/40 bg-amber-500/5', value: 'text-amber-600', word: 'Attention' },
};

function Stat({ label, value, to, tone = 'stable', className = '' }) {
  const t = TONES[tone];
  const body = (
    <>
      <p className="text-sm text-muted">{label}</p>
      <p className={`mt-1 font-display text-3xl font-extrabold ${t.value}`}>{value}<span className="sr-only"> ({t.word})</span></p>
    </>
  );
  const cls = `block rounded-2xl border p-4 shadow-card sm:p-5 ${t.card} ${className}`;
  return to ? <Link to={to} className={`${cls} transition hover:shadow-lift`}>{body}</Link> : <div className={cls}>{body}</div>;
}

/** Everyone: how full the organization's Shared space is, and how full your own personal space is. */
function MyStorage() {
  const [usage, setUsage] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    Promise.all([browseStorage({ scope: 'shared' }), browseStorage({ scope: 'personal' })])
      .then(([shared, personal]) => setUsage({ shared: shared.usage, personal: personal.usage }))
      .catch(() => setFailed(true));
  }, []);
  if (failed) return null;
  return (
    <section className="rounded-2xl border border-line bg-surface shadow-card">
      <div className="flex items-center justify-between gap-4 border-b border-line px-6 py-4 sm:px-8">
        <h2 className="text-base">Storage</h2>
        <Link to="/storage" className="btn-line !py-2 text-[13px]">Open storage</Link>
      </div>
      {usage ? (
        <div className="grid grid-cols-1 gap-3 p-6 sm:grid-cols-2 sm:p-8">
          <UsageBar label="Organization shared" used={usage.shared.bytes} total={usage.shared.quota} />
          <UsageBar label="My personal space" used={usage.personal.bytes} total={usage.personal.quota} />
        </div>
      ) : <LoadingSkeleton variant="cards" count={2} className="p-6 sm:p-8" />}
    </section>
  );
}

/** Used out of a fixed total: green, then amber from 70%, red from 90%. */
function UsageBar({ label, used, total }) {
  const pct = total ? Math.min(100, Math.round((used / total) * 100)) : 0;
  const [text, bar] = pct >= 90 ? ['text-red-600', 'bg-red-500'] : pct >= 70 ? ['text-amber-600', 'bg-amber-500'] : ['text-emerald-600', 'bg-emerald-500'];
  return (
    <div className="rounded-2xl border border-line p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold">{label}</p>
        <p className={`font-display text-xl font-extrabold ${text}`}>{pct}%</p>
      </div>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-soft" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={`${label} used`}>
        <div className={`h-full rounded-full transition-all ${bar}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1.5 text-xs text-muted">{formatBytes(used)} of {formatBytes(total)}</p>
    </div>
  );
}

export default function Home() {
  const { user } = useSession();
  const manager = isManager(user);
  // Admins and Co-Founders switch between their own work and the company view. The Super Admin only has the latter.
  const boss = isSuperAdmin(user);
  const [params, setParams] = useSearchParams();
  const company = boss || (manager && params.get('view') === 'admin');
  const [people, setPeople] = useState(null);
  const [myTasks, setMyTasks] = useState(null);
  const [allTasks, setAllTasks] = useState(null);
  const [unhandled, setUnhandled] = useState(null);

  useEffect(() => {
    if (!manager) return;
    listEmployees().then(setPeople).catch(() => setPeople([]));
    listTasks().then(setAllTasks).catch(() => setAllTasks([]));
    getContactMessages().then((m) => setUnhandled(m.filter((x) => x.status === 'new').length)).catch(() => setUnhandled(null));
  }, [manager]);

  // Open = given and not yet handed in or approved (waiting, sent back, or overdue). Review = handed in, waiting for a decision.
  const overdue = allTasks ? allTasks.filter((t) => !t.scheduledAt && statusOf(t) === 'missed').length : 0;
  const inReview = allTasks ? allTasks.filter((t) => !t.scheduledAt && statusOf(t) === 'submitted').length : 0;
  // Signed in before, but not seen in the last 12 hours.
  const away = people ? people.filter((p) => p.status === 'active' && (!p.lastActiveAt || Date.now() - new Date(p.lastActiveAt).getTime() > 12 * 3600 * 1000)).length : '–';
  const taskCount = (statuses) => (allTasks ? allTasks.filter((t) => !t.scheduledAt && statuses.includes(statusOf(t))).length : '–');

  // Tasks given to this person.
  useEffect(() => {
    if (!user) return;
    listTasks().then((all) => setMyTasks(all.filter((t) => t.assignee.id === user.id && !t.scheduledAt))).catch(() => setMyTasks([]));
  }, [user]);

  const firstName = (user?.name || '').trim().split(/\s+/)[0];
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <>
      <div className="space-y-6">
        <section className="flex flex-col gap-5 rounded-2xl border border-line bg-surface p-6 shadow-card sm:flex-row sm:items-center sm:p-8">
          <Avatar user={user} className="grid h-16 w-16 flex-none place-items-center overflow-hidden rounded-full bg-accent font-display text-2xl font-bold text-white" />
          <div className="min-w-0">
            <h1 className="truncate text-2xl sm:text-3xl">{greeting()}, {firstName}</h1>
            <p className="mt-1 text-sm text-muted">{today}</p>
          </div>
        </section>

        {manager && !boss && (
          <div className="flex w-full rounded-full border border-line bg-surface p-1 sm:w-72" role="group" aria-label="Which view">
            {[['mine', 'My work'], ['admin', 'Admin']].map(([key, label]) => (
              <button key={key} type="button" aria-pressed={company === (key === 'admin')} onClick={() => setParams(key === 'admin' ? { view: 'admin' } : {}, { replace: true })}
                className={`flex-1 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-semibold transition ${company === (key === 'admin') ? 'bg-accent text-white' : 'text-muted hover:text-accent'}`}>{label}</button>
            ))}
          </div>
        )}

        {user && !company && <StandupReminder />}

        {company && (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
            <Stat label="People" value={people ? people.length : '–'} to="/admin" tone="stable" />
            <Stat label="Open tasks" value={taskCount(['pending', 'rejected', 'missed'])} to="/tasks" tone={overdue ? 'danger' : 'stable'} />
            <Stat label="In review" value={taskCount(['submitted'])} to="/tasks" tone={inReview ? 'warn' : 'ok'} />
            <Stat label="New messages" value={unhandled ?? '–'} to="/admin/contact" tone={unhandled ? 'danger' : 'ok'} />
            <Stat label="Inactive 12h+" value={away} to="/admin" tone={away ? 'warn' : 'ok'} className="col-span-2 lg:col-span-1" />
          </div>
        )}

        {company && <HomeCharts tasks={allTasks} />}

        {user && (boss || !company) && <HomeToday userId={user.id} tasks={myTasks} allTasks={allTasks} />}

        {!manager && myTasks && (
          <section className="rounded-2xl border border-line bg-surface shadow-card">
            <div className="flex items-center justify-between gap-4 border-b border-line px-6 py-4 sm:px-8">
              <h2 className="text-base">My tasks</h2>
              <Link to="/tasks" className="btn-line !py-2 text-[13px]">Open my tasks</Link>
            </div>
            <div className="p-6 sm:p-8"><StatsTiles stats={taskStats(myTasks)} /></div>
          </section>
        )}

        {user && !company && <MyStorage />}

      </div>
    </>
  );
}
