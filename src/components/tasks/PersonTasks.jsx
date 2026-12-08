import { useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useToast } from '../Toast.jsx';
import { StatusBadge } from './TaskParts.jsx';
import { fmtAssignmentTime, fmtDate, statusOf } from '../../lib/taskRules.js';

/* Shared pieces for looking at one person's tasks: the numbers, the list of tasks, and a card for profile pages. */

/** A message passed in through navigation (after deleting a task) is shown once as a toast. */
export function useNavToast() {
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const shownFor = useRef(null);
  useEffect(() => {
    if (!location.state?.toast || shownFor.current === location.key) return;
    shownFor.current = location.key;
    (location.state.error ? toast.error : toast.success)(location.state.toast);
    navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate, toast]);
}

/** Counts for a list of tasks. `rate` is dedication: of the tasks that reached an outcome (approved or missed), the share approved.
    Work still in progress or under review is not held against anyone. `null` until something has an outcome. */
export function taskStats(tasks) {
  const s = { total: tasks.length, scheduled: 0, pending: 0, submitted: 0, rejected: 0, approved: 0, missed: 0, rate: 0 };
  for (const t of tasks) s[statusOf(t)] += 1;
  const decided = s.approved + s.missed;
  s.rate = decided ? Math.round((s.approved / decided) * 100) : null;
  return s;
}

const levelOf = (rate) => (rate === null ? ['text-muted', 'bg-line'] : rate >= 75 ? ['text-emerald-600', 'bg-emerald-500'] : rate >= 50 ? ['text-amber-600', 'bg-amber-500'] : ['text-red-600', 'bg-red-500']);

/** Dedication: of the tasks that reached an outcome (approved or missed), the share approved, as one progress bar. */
export function ApprovalMeter({ stats }) {
  const { rate } = stats;
  const [text, bar] = levelOf(rate);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold">Dedication</p>
        <p className={`font-display text-xl font-extrabold ${text}`}>{rate === null ? '–' : `${rate}%`}</p>
      </div>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-soft" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={rate ?? 0} aria-label="Dedication">
        <div className={`h-full rounded-full transition-all ${bar}`} style={{ width: `${rate ?? 0}%` }} />
      </div>
    </div>
  );
}

const TILES = [
  ['pending', 'To do', 'bg-blue-500'],
  ['submitted', 'Under review', 'bg-violet-500'],
  ['rejected', 'Needs rework', 'bg-amber-500'],
  ['missed', 'Missed', 'bg-red-500'],
  ['approved', 'Approved', 'bg-emerald-500'],
];
const SCHEDULED = ['scheduled', 'Scheduled', 'bg-accent'];

/** The numbers, quietly: total and dedication on top, one thin strip for the split, then a column for each status. */
export function StatsTiles({ stats }) {
  const tiles = stats.scheduled ? [...TILES, SCHEDULED] : TILES;
  const { rate, total } = stats;
  const [text] = levelOf(rate);
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Total tasks</p>
          <p className="mt-1 font-display text-4xl font-extrabold leading-none tabular-nums">{total}</p>
        </div>
        <div className="text-right">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Dedication</p>
          <p className={`mt-1 font-display text-4xl font-extrabold leading-none tabular-nums ${text}`}>{rate === null ? '–' : `${rate}%`}</p>
        </div>
      </div>
      <div className="grow-x mt-4 flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-soft" aria-hidden="true">
        {tiles.filter(([key]) => stats[key]).map(([key, label, bar]) => <span key={key} className={bar} style={{ flexGrow: stats[key] }} data-tip={`${label}\n${stats[key]} of ${total}`} />)}
      </div>
      <dl className={`mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-3 ${stats.scheduled ? 'lg:grid-cols-6' : 'lg:grid-cols-5 [&>*:last-child]:col-span-2 sm:[&>*:last-child]:col-span-2 lg:[&>*:last-child]:col-span-1'}`}>
        {tiles.map(([key, label, bar]) => (
          <div key={key} className="bg-surface px-4 py-3 transition hover:bg-soft">
            <dt className="flex items-center gap-2 text-[13px] text-muted"><span aria-hidden="true" className={`h-2 w-2 flex-none rounded-full ${bar}`} />{label}</dt>
            <dd className="mt-1.5 flex items-baseline justify-between gap-2">
              <span className={`font-display text-2xl font-bold tabular-nums ${stats[key] ? '' : 'text-muted'}`}>{stats[key]}</span>
              <span className="text-[12px] tabular-nums text-muted">{total ? Math.round((stats[key] / total) * 100) : 0}%</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** One task per row, each a link to the task. `showWho` adds who it is for (when the list mixes people). */
export function TaskRows({ tasks, showWho = false }) {
  return (
    <ul className="space-y-3">
      {tasks.map((t) => {
        const status = statusOf(t);
        const late = status === 'missed';
        return (
          <li key={t.id}>
            <Link to={`/tasks/${t.id}`} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3.5 transition hover:border-accent/60 hover:bg-tint/30">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{t.title}</span>
                <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                  {showWho ? <span>For {t.assignee.name}</span> : t.createdBy && <span>From {t.createdBy.name}</span>}
                  {t.scheduledAt && <span>{t.scheduleReady === false ? 'Draft for' : 'Scheduled for'} {fmtAssignmentTime(t.scheduledAt)}</span>}
                  {t.dueDate && <span className={late ? 'font-semibold text-red-600' : ''}>{late ? 'Was due' : 'Due'} {fmtDate(t.dueDate)}</span>}
                  {t.completedAt && t.status === 'approved' && <span>Approved {fmtDate(t.completedAt)}</span>}
                </span>
              </span>
              <StatusBadge status={status} className="flex-none" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** The Tasks card on a profile page: the numbers, the latest tasks, and links to all of them. */
export function TasksCard({ tasks, personId, canAssign, own = false }) {
  const stats = taskStats(tasks);
  const recent = tasks.slice(0, 5);
  const allLink = own ? '/tasks' : `/tasks/for/${personId}`;
  return (
    <section className="rounded-2xl border border-line bg-surface shadow-card">
      <h2 className="border-b border-line px-6 py-4 text-base sm:px-8">Tasks</h2>
      <div className="space-y-6 p-6 sm:p-8">
        <StatsTiles stats={stats} />
        {recent.length > 0 && (
          <div>
            <p className="mb-3 text-sm font-semibold">Latest</p>
            <TaskRows tasks={recent} />
          </div>
        )}
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link to={allLink} className="btn-line !py-2.5 text-[13px]">{own ? 'Open my tasks' : 'See all tasks'}</Link>
          {canAssign && <Link to={`/tasks/new?for=${personId}`} className="btn-solid !py-2.5 text-[13px]">Assign task</Link>}
        </div>
      </div>
    </section>
  );
}
