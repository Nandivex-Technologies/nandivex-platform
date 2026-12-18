import { useEffect, useMemo, useState } from 'react';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import Pager, { usePaged } from '../components/Pager.jsx';
import { Link, useSearchParams } from 'react-router-dom';
import Avatar from '../components/Avatar.jsx';
import { ApprovalMeter, StatsTiles, TaskRows, taskStats, useNavToast } from '../components/tasks/PersonTasks.jsx';
import { canHaveTasks } from '../data/roles.js';
import { listEmployees } from '../lib/employeesApi.js';
import { canAssign, isManager, useSession } from '../lib/session.jsx';
import { statusOf } from '../lib/taskRules.js';
import { listTasks } from '../lib/tasksApi.js';

const PlusIcon = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;

const TABS = [['all', 'All'], ['pending', 'To do'], ['submitted', 'Awaiting review'], ['rejected', 'Needs rework'], ['missed', 'Missed'], ['approved', 'Approved']];

const avatarClass = 'grid h-14 w-14 flex-none place-items-center overflow-hidden rounded-full bg-accent font-display text-lg font-bold text-white';

/** One person: picture, name, role and where their tasks stand. Opens that person's tasks. */
function PersonCard({ person, tasks, you }) {
  const s = taskStats(tasks);
  const open = s.pending + s.rejected;
  return (
    <Link to={`/tasks/for/${person.id}`} className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 shadow-card transition hover:border-accent/60 hover:bg-tint/30">
      <div className="flex items-center gap-3.5">
        <Avatar user={person} path={`/employees/${person.id}/photo`} defer className={avatarClass} />
        <div className="min-w-0">
          <p className="truncate font-semibold">{person.name}{you && <span className="ml-1.5 text-xs font-semibold text-accent">(You)</span>}</p>
          <p className="truncate text-xs text-muted">{person.email}</p>
          <span className="mt-1.5 inline-flex rounded-full bg-tint px-2.5 py-0.5 text-xs font-semibold text-accent-dark">{person.role}</span>
        </div>
      </div>
      <div className="grid grid-cols-4 gap-2 text-center">
        <div className="rounded-lg bg-soft/60 px-2 py-2"><p className="font-display text-lg font-extrabold">{open}</p><p className="text-[11px] text-muted">Open</p></div>
        <div className="rounded-lg bg-soft/60 px-2 py-2"><p className="font-display text-lg font-extrabold text-amber-700">{s.submitted}</p><p className="text-[11px] text-muted">Awaiting review</p></div>
        <div className="rounded-lg bg-soft/60 px-2 py-2"><p className="font-display text-lg font-extrabold text-red-600">{s.missed}</p><p className="text-[11px] text-muted">Missed</p></div>
        <div className="rounded-lg bg-soft/60 px-2 py-2"><p className="font-display text-lg font-extrabold text-emerald-700">{s.approved}</p><p className="text-[11px] text-muted">Approved</p></div>
      </div>
      <ApprovalMeter stats={s} />
      {s.scheduled > 0 && <p className="text-xs font-semibold text-accent-dark">{s.scheduled} scheduled</p>}
    </Link>
  );
}

/** For a Founder, Co-Founder or Admin: everyone, with their numbers. A person's card opens their tasks. */
/* Deep links from Home: status=open (to do, sent back, missed) or status=submitted (awaiting review). Scheduled tasks never count. */
const STATUS_VIEWS = {
  open: { label: 'Open tasks', match: ['pending', 'rejected', 'missed'] },
  submitted: { label: 'Awaiting review', match: ['submitted'] },
};

function PeopleView() {
  const { user } = useSession();
  const [params, setParams] = useSearchParams();
  const statusView = STATUS_VIEWS[params.get('status')];
  const [people, setPeople] = useState(null);
  const [tasks, setTasks] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    Promise.all([listEmployees(), listTasks()])
      .then(([p, t]) => { setPeople(p.filter((x) => canHaveTasks(x.role))); setTasks(t); })
      .catch((err) => setError(err.message));
  }, []);

  const byPerson = useMemo(() => {
    const map = new Map();
    for (const t of tasks || []) {
      if (statusView && (t.scheduledAt || !statusView.match.includes(statusOf(t)))) continue;
      if (!map.has(t.assignee.id)) map.set(t.assignee.id, []);
      map.get(t.assignee.id).push(t);
    }
    return map;
  }, [tasks, statusView]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (people || [])
      .filter((p) => !statusView || byPerson.has(p.id))
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.email.toLowerCase().includes(q) || p.role.toLowerCase().includes(q))
      // People with proof waiting for a review come first, then by name.
      .sort((a, b) => (taskStats(byPerson.get(b.id) || []).submitted - taskStats(byPerson.get(a.id) || []).submitted) || a.name.localeCompare(b.name));
  }, [people, query, byPerson, statusView]);

  const paged = usePaged(shown, 12, `${query}-${params.get('status')}`);
  const totals = taskStats([...byPerson.values()].flat());
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl">Tasks</h1>
          <p className="mt-1 text-sm text-muted">
            {tasks ? `${totals.total} tasks across ${people.length} people. ${totals.submitted} waiting for review.` : 'Pick a person to see their tasks, give them new ones and review their proof.'}
          </p>
        </div>
        <Link to="/tasks/new" className="btn-solid flex-none !py-2.5 text-[13px]"><PlusIcon /> Assign task</Link>
      </div>

      {statusView && (
        <p className="flex flex-wrap items-center gap-3 text-sm">
          <span className="rounded-full bg-tint px-3 py-1 font-semibold text-accent-dark">Showing: {statusView.label}</span>
          <button type="button" className="font-semibold text-accent hover:text-accent-dark" onClick={() => setParams({ view: 'people' }, { replace: true })}>Show all tasks</button>
        </p>
      )}

      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {!people && !error && <LoadingSkeleton variant="cards" />}

      {people && (
        <>
          <div className="relative sm:max-w-sm">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, email or role" aria-label="Search people" className="field !pl-11" />
          </div>
          {shown.length === 0 ? (
            <div className="rounded-2xl border border-line bg-surface p-10 text-center shadow-card">
              <p className="font-display text-lg font-bold">{people.length === 0 ? 'No people yet' : 'No one matches'}</p>
              <p className="mt-1 text-sm text-muted">{people.length === 0 ? 'Add an employee first, then give them tasks.' : 'Try a different name or role.'}</p>
            </div>
          ) : (
            <>
              <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {paged.rows.map((p) => <li key={p.id}><PersonCard person={p} tasks={byPerson.get(p.id) || []} you={p.id === user?.id} /></li>)}
              </ul>
              <Pager {...paged} />
            </>
          )}
        </>
      )}
    </div>
  );
}

/** For everyone else: the tasks given to them. */
function MyTasks() {
  const { user } = useSession();
  const [tasks, setTasks] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    if (!user) return;
    // Managers get every task from the API; only the ones given to this person belong here.
    let active = true;
    function refresh() {
      listTasks().then((all) => {
        if (active) { setTasks(all.filter((t) => t.assignee.id === user.id && !t.scheduledAt)); setError(''); }
      }).catch((err) => { if (active) setError(err.message); });
    }
    refresh();
    const timer = setInterval(() => { if (!document.hidden) refresh(); }, 30_000);
    return () => { active = false; clearInterval(timer); };
  }, [user]);

  const all = tasks || [];
  const counts = { all: all.length, pending: 0, submitted: 0, rejected: 0, missed: 0, approved: 0 };
  for (const t of all) counts[statusOf(t)] += 1;
  const shown = filter === 'all' ? all : all.filter((t) => statusOf(t) === filter);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl">My tasks</h1>
        <p className="mt-1 text-sm text-muted">Tasks given to you. Open one, do it, and add proof when it is done.</p>
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {!tasks && !error && <LoadingSkeleton />}

      {tasks && (
        <section className="rounded-2xl border border-line bg-surface p-6 shadow-card sm:p-8">
          <StatsTiles stats={taskStats(all)} />
        </section>
      )}

      {tasks && (
        <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          <div className="flex gap-2 overflow-x-auto border-b border-line px-4 py-4 sm:flex-wrap sm:overflow-visible sm:px-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [mask-image:linear-gradient(to_right,#000_calc(100%-28px),transparent)] sm:[mask-image:none]" role="tablist" aria-label="Filter tasks">
            {TABS.map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={filter === key} onClick={() => setFilter(key)}
                className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border py-1.5 pl-3.5 pr-2 text-[13px] font-semibold transition active:scale-95 ${filter === key ? 'border-accent bg-accent text-white shadow-md shadow-accent/30' : 'border-line bg-soft text-muted hover:border-accent/40 hover:bg-tint hover:text-accent'}`}>
                {label}
                <span className={`min-w-[22px] rounded-full px-1.5 py-0.5 text-center text-[11px] font-bold leading-none ${filter === key ? 'bg-white/25 text-white' : 'bg-surface text-muted'}`}>{counts[key]}</span>
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <div className="p-10 text-center">
              <p className="font-display text-lg font-bold">{all.length === 0 ? 'No tasks yet' : 'Nothing here'}</p>
              <p className="mt-1 text-sm text-muted">{all.length === 0 ? 'When someone gives you a task, it will show here.' : 'Pick another tab.'}</p>
            </div>
          ) : (
            <div className="p-4 sm:p-6"><TaskRows tasks={shown} /></div>
          )}
        </section>
      )}
    </div>
  );
}

/** Founder, Co-Founder and Admin get two views: everyone's tasks, and the tasks given to themselves. */
function ManagerTasks() {
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'mine' ? 'mine' : 'people';
  const { user } = useSession();
  const hasOwn = canHaveTasks(user?.role || '');
  const tabs = [['mine', 'My tasks'], ['people', 'Team tasks']];
  return (
    <div className="space-y-6">
      {hasOwn && (
        <div className="flex w-full rounded-full border border-line bg-surface p-1 sm:w-72" role="group" aria-label="Which tasks">
          {tabs.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={view === key} onClick={() => setParams(key === 'mine' ? { view: 'mine' } : {}, { replace: true })}
              className={`flex-1 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-semibold transition ${view === key ? 'bg-accent text-white' : 'text-muted hover:text-accent'}`}>{label}</button>
          ))}
        </div>
      )}
      {view === 'mine' && hasOwn ? <MyTasks /> : <PeopleView />}
    </div>
  );
}

/** Every task given to someone else, for a person a manager allowed to assign: they can edit only the ones they gave. */
function GivenTasks() {
  const { user } = useSession();
  const [tasks, setTasks] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    function refresh() {
      listTasks().then((all) => { if (active) { setTasks(all.filter((t) => t.assignee.id !== user.id)); setError(''); } })
        .catch((err) => { if (active) setError(err.message); });
    }
    refresh();
    const timer = setInterval(() => { if (!document.hidden) refresh(); }, 30_000);
    return () => { active = false; clearInterval(timer); };
  }, [user]);

  return (
    <section className="space-y-4">
      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {!tasks && !error && <LoadingSkeleton />}
      {tasks && (
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-6">
          {tasks.length === 0
            ? <div className="p-6 text-center"><p className="font-display text-lg font-bold">No tasks given yet</p><p className="mt-1 text-sm text-muted">Tasks given to people will show here. You can open all of them, but edit and review only the ones you gave.</p></div>
            : <TaskRows tasks={tasks} showWho />}
        </div>
      )}
    </section>
  );
}

/** For someone a manager allowed to assign tasks: their own tasks, and the ones they gave. */
function AssignerTasks() {
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'mine' ? 'mine' : 'given';
  const tabs = [['given', 'Assigned by me'], ['mine', 'My tasks']];
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-1.5" role="tablist" aria-label="Tasks view">
          {tabs.map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={view === key} onClick={() => setParams(key === 'mine' ? { view: 'mine' } : {}, { replace: true })}
              className={`rounded-full px-4 py-2 text-[13px] font-semibold transition ${view === key ? 'bg-accent text-white' : 'border border-line text-muted hover:bg-tint hover:text-accent'}`}>
              {label}
            </button>
          ))}
        </div>
        <Link to="/tasks/new" className="btn-solid flex-none !py-2.5 text-[13px]"><PlusIcon /> Assign task</Link>
      </div>
      {view === 'mine' ? <MyTasks /> : <GivenTasks />}
    </div>
  );
}

export default function Tasks() {
  const { user } = useSession();
  useNavToast();
  if (isManager(user)) return <ManagerTasks />;
  return canAssign(user) ? <AssignerTasks /> : <MyTasks />;
}
