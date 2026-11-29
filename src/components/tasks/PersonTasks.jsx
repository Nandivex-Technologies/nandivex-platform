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
  ['total', 'All tasks', 'text-ink', 'border-line bg-soft/50'],
  ['pending', 'To do', 'text-blue-600', 'border-blue-500/30 bg-blue-500/5'],
  ['submitted', 'Under review', 'text-amber-700', 'border-amber-500/40 bg-amber-500/5'],
  ['rejected', 'Needs rework', 'text-orange-600', 'border-orange-500/30 bg-orange-500/5'],
  ['missed', 'Missed', 'text-red-600', 'border-red-500/30 bg-red-500/5'],
  ['approved', 'Approved', 'text-emerald-700', 'border-emerald-500/30 bg-emerald-500/5'],
];

/** The numbers as a row of tiles, with the approval rate and overdue count underneath. */
export function StatsTiles({ stats }) {
  return (
    <div>
      <div className={`grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 ${stats.scheduled ? 'xl:grid-cols-7' : ''}`}>
        {(stats.scheduled ? [...TILES, ['scheduled', 'Scheduled', 'text-accent-dark', 'border-accent/30 bg-tint/50']] : TILES).map(([key, label, tone, card]) => (
          <div key={key} className={`rounded-xl border px-4 py-3 ${card}`}>
            <p className="text-xs text-muted">{label}</p>
            <p className={`mt-0.5 font-display text-2xl font-extrabold ${tone}`}>{stats[key]}</p>
          </div>
        ))}
      </div>
      <div className="mt-4"><ApprovalMeter stats={stats} /></div>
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
