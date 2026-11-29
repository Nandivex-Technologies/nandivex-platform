import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AdminLayout from '../components/admin/AdminLayout.jsx';
import Avatar from '../components/Avatar.jsx';
import { StatsTiles, taskStats } from '../components/tasks/PersonTasks.jsx';
import { isLeadership } from '../data/roles.js';
import { formatBytes, getStorageOverview } from '../lib/storageApi.js';
import { listEmployees } from '../lib/employeesApi.js';
import { isManager, useSession } from '../lib/session.jsx';
import { listTasks } from '../lib/tasksApi.js';


function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function Stat({ label, value }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 font-display text-3xl font-extrabold">{value}</p>
    </div>
  );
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

  useEffect(() => {
    if (!manager) return;
    listEmployees().then(setPeople).catch(() => setPeople([]));
  }, [manager]);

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
              <Link to={manager ? '/tasks?view=mine' : '/tasks'} className="text-[13px] font-semibold text-accent transition hover:text-accent-dark">Open my tasks</Link>
            </div>
            <div className="p-6 sm:p-8"><StatsTiles stats={taskStats(myTasks)} /></div>
          </section>
        )}

        {manager && (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <Stat label="People" value={people ? people.length : '–'} />
              <Stat label="Founder and Co-Founder" value={people ? people.filter((p) => isLeadership(p.role)).length : '–'} />
              <Stat label="Yet to sign in" value={people ? people.filter((p) => p.status !== 'active').length : '–'} />
            </div>

            <StorageUsage />
          </>
        )}
      </div>
    </AdminLayout>
  );
}
