import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AdminLayout from '../components/admin/AdminLayout.jsx';
import Avatar from '../components/Avatar.jsx';
import { StatsTiles, taskStats } from '../components/tasks/PersonTasks.jsx';
import { formatBytes, getStorageOverview } from '../lib/storageApi.js';
import { listEmployees } from '../lib/employeesApi.js';
import { isManager, useSession } from '../lib/session.jsx';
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

/** Managers: how much storage the company keeps in Shared, and how much each person keeps in their own space. */
function StorageUsage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { getStorageOverview().then(setData).catch((err) => setError(err.message)); }, []);
  const personalTotal = data ? data.people.reduce((n, p) => n + p.bytes, 0) : 0;
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-line px-6 py-4 sm:px-8">
        <h2 className="text-base">Storage</h2>
        <Link to="/storage" className="whitespace-nowrap rounded-full border border-line px-4 py-2 text-[13px] font-semibold text-ink transition hover:border-accent hover:text-accent">Open storage</Link>
      </div>
      {error ? <p role="alert" className="p-6 text-[13px] text-red-600">{error}</p> : !data ? <p className="p-8 text-center text-sm text-muted">Loading…</p> : (
        <div className="p-6 sm:p-8">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl bg-tint/60 p-4">
              <p className="text-xs font-semibold text-muted">Company shared</p>
              <p className="mt-1 font-display text-2xl font-extrabold">{formatBytes(data.shared.bytes)}</p>
              <p className="text-xs text-muted">{data.shared.files} {data.shared.files === 1 ? 'file' : 'files'}</p>
            </div>
            <div className="rounded-2xl bg-soft p-4">
              <p className="text-xs font-semibold text-muted">All personal storage</p>
              <p className="mt-1 font-display text-2xl font-extrabold">{formatBytes(personalTotal)}</p>
              <p className="text-xs text-muted">{data.people.reduce((n, p) => n + p.files, 0)} files across {data.people.filter((p) => p.files > 0).length} people</p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default function Home() {
  const { user } = useSession();
  const manager = isManager(user);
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

  // Tasks given to this person (a manager sees the card only once they have one).
  useEffect(() => {
    if (!user) return;
    listTasks().then((all) => setMyTasks(all.filter((t) => t.assignee.id === user.id && !t.scheduledAt))).catch(() => setMyTasks([]));
  }, [user]);

  const firstName = (user?.name || '').trim().split(/\s+/)[0];
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <AdminLayout>
      <div className="space-y-6">
        <section className="flex flex-col gap-5 rounded-2xl border border-line bg-surface p-6 shadow-card sm:flex-row sm:items-center sm:p-8">
          <Avatar user={user} className="grid h-16 w-16 flex-none place-items-center overflow-hidden rounded-full bg-accent font-display text-2xl font-bold text-white" />
          <div className="min-w-0">
            <h1 className="truncate text-2xl sm:text-3xl">{greeting()}, {firstName}</h1>
            <p className="mt-1 text-sm text-muted">{today}</p>
          </div>
        </section>

        {myTasks && (
          <section className="rounded-2xl border border-line bg-surface shadow-card">
            <div className="flex items-center justify-between gap-4 border-b border-line px-6 py-4 sm:px-8">
              <h2 className="text-base">My tasks</h2>
              <Link to={manager ? '/tasks?view=mine' : '/tasks'} className="btn-line !py-2 text-[13px]">Open my tasks <span aria-hidden="true">→</span></Link>
            </div>
            <div className="p-6 sm:p-8"><StatsTiles stats={taskStats(myTasks)} /></div>
          </section>
        )}

        {manager && (
          <>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
              <Stat label="People" value={people ? people.length : '–'} to="/admin" tone="stable" />
              <Stat label="Open tasks" value={taskCount(['pending', 'rejected', 'missed'])} to="/tasks" tone={overdue ? 'danger' : 'stable'} />
              <Stat label="In review" value={taskCount(['submitted'])} to="/tasks" tone={inReview ? 'warn' : 'ok'} />
              <Stat label="New messages" value={unhandled ?? '–'} to="/admin/contact" tone={unhandled ? 'danger' : 'ok'} />
              <Stat label="Inactive 12h+" value={away} to="/admin" tone={away ? 'warn' : 'ok'} className="col-span-2 lg:col-span-1" />
            </div>

            <StorageUsage />
          </>
        )}
      </div>
    </AdminLayout>
  );
}
