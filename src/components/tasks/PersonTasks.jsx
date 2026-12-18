import { useEffect, useRef } from 'react';
import Pager, { usePaged } from '../Pager.jsx';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useToast } from '../Toast.jsx';
import { StatusBadge, TaskCode } from './TaskParts.jsx';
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

// [status, label, solid colour, tinted tile, number colour]
const TILES = [
  ['pending', 'To do', 'bg-blue-500', 'from-blue-500/15 to-blue-500/5', 'text-blue-600'],
  ['submitted', 'Awaiting review', 'bg-violet-500', 'from-violet-500/15 to-violet-500/5', 'text-violet-600'],
  ['rejected', 'Needs rework', 'bg-amber-500', 'from-amber-500/20 to-amber-500/5', 'text-amber-600'],
  ['missed', 'Missed', 'bg-red-500', 'from-red-500/15 to-red-500/5', 'text-red-600'],
  ['approved', 'Approved', 'bg-emerald-500', 'from-emerald-500/15 to-emerald-500/5', 'text-emerald-600'],
];
const SCHEDULED = ['scheduled', 'Scheduled', 'bg-accent', 'from-accent/15 to-accent/5', 'text-accent'];

/** A dedication ring and the total beside a tinted tile for each status, with one strip showing the split. */
export function StatsTiles({ stats }) {
  const tiles = stats.scheduled ? [...TILES, SCHEDULED] : TILES;
  const { rate, total } = stats;
  const [text] = levelOf(rate);
  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-stretch">
      <div className="flex flex-none items-center justify-center gap-5 rounded-2xl bg-gradient-to-br from-accent/10 to-transparent px-6 py-4">
        <div className={`relative h-32 w-32 flex-none ${text}`} role="img" aria-label={rate === null ? 'Dedication not known yet' : `Dedication ${rate}%`}>
          <svg viewBox="0 0 42 42" className="sweep-in h-full w-full" aria-hidden="true">
            <circle cx="21" cy="21" r="15.915" fill="none" className="stroke-line" strokeWidth="3" />
            {rate > 0 && <circle cx="21" cy="21" r="15.915" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeDasharray={`${rate} ${100 - rate}`} strokeDashoffset="25" />}
          </svg>
          <div className="absolute inset-0 grid place-content-center text-center">
            <p className="font-display text-xl font-extrabold leading-none tabular-nums">{rate === null ? '–' : `${rate}%`}</p>
            <p className="mt-1 text-[11px] font-semibold text-muted">Dedication</p>
          </div>
        </div>
        <div>
          <p className="font-display text-4xl font-extrabold leading-none tabular-nums">{total}</p>
          <p className="mt-1 text-[12px] text-muted">Total tasks</p>
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-4">
        <dl className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))]">
          {tiles.map(([key, label, bar, tint, number]) => (
            <div key={key} className={`flex flex-col justify-between rounded-2xl bg-gradient-to-br px-4 py-3 transition hover:-translate-y-0.5 hover:shadow-lift ${tint}`}>
              <dt className="flex items-center gap-2 text-[12px] font-semibold text-muted"><span aria-hidden="true" className={`h-2 w-2 flex-none rounded-full ${bar}`} />{label}</dt>
              <dd className="mt-2 flex items-baseline justify-between gap-2">
                <span className={`font-display text-3xl font-extrabold tabular-nums ${number}`}>{stats[key]}</span>
                <span className="text-[12px] tabular-nums text-muted">{total ? Math.round((stats[key] / total) * 100) : 0}%</span>
              </dd>
            </div>
          ))}
        </dl>
        <div className="grow-x flex h-2 gap-0.5 overflow-hidden rounded-full bg-soft" aria-hidden="true">
          {tiles.filter(([key]) => stats[key]).map(([key, label, bar]) => <span key={key} className={bar} style={{ flexGrow: stats[key] }} data-tip={`${label}\n${stats[key]} of ${total}`} />)}
        </div>
      </div>
    </div>
  );
}

/** One task per row, each a link to the task. `showWho` adds who it is for (when the list mixes people). */
export function TaskRows({ tasks, showWho = false }) {
  const paged = usePaged(tasks, 10, `${tasks.length}-${tasks[0]?.id}`);
  return (
    <>
    <ul className="space-y-3">
      {paged.rows.map((t) => {
        const status = statusOf(t);
        const late = status === 'missed';
        return (
          <li key={t.id}>
            <Link to={`/tasks/${t.id}`} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3.5 transition hover:border-accent/60 hover:bg-tint/30">
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2"><TaskCode code={t.code} /><span className="min-w-0 flex-1 truncate font-semibold">{t.title}</span></span>
                <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                  {showWho ? <span>For {t.assignee.name}{t.createdBy ? ` · By ${t.createdBy.name}` : ''}</span> : t.createdBy && <span>From {t.createdBy.name}</span>}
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
    {paged.total > paged.size && <div className="mt-4"><Pager {...paged} /></div>}
    </>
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
