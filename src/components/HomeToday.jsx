import { isSuperAdmin, useSession } from '../lib/session.jsx';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import LoadingSkeleton from './LoadingSkeleton.jsx';
import { fmtDate, fmtDateTime, statusOf } from '../lib/taskRules.js';
import { getStandups, listAnnouncements, listIssues, listMeetings } from '../lib/teamApi.js';

const SHOW = 5;
const ISSUE_RANK = { urgent: 0, normal: 1, low: 2 };
// Today's date in India, to compare with a task's due date.
const todayIst = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

function useLoad(load) {
  const [state, setState] = useState({ data: null, failed: false });
  useEffect(() => {
    let live = true;
    load().then((data) => { if (live) setState({ data, failed: false }); }).catch(() => { if (live) setState({ data: null, failed: true }); });
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

// Red is for what needs attention now, yellow for what is coming up today or is normal; the rest stays plain.
const TEXT = { red: 'text-red-600', yellow: 'text-amber-600' };
const PILL = { red: 'bg-red-500/10 text-red-600', yellow: 'bg-amber-500/15 text-amber-700', none: 'bg-tint text-accent-dark' };
const toneOf = (r) => r.tone ?? (r.red || r.alert ? 'red' : r.yellow ? 'yellow' : null);

function Panel({ title, to, rows, failed, empty }) {
  // The pill shows how many there are, in the strongest colour among them.
  const pill = rows?.length ? (rows.some((r) => toneOf(r) === 'red') ? 'red' : rows.some((r) => toneOf(r) === 'yellow') ? 'yellow' : 'none') : null;
  return (
    <section className="flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
        <h2 className="flex items-center gap-2 text-base">
          {title}
          {pill && <span className={`grid h-6 min-w-6 place-items-center rounded-full px-2 text-[12px] font-bold tabular-nums ${PILL[pill]}`} aria-label={`${rows.length} in total`}>{rows.length}</span>}
        </h2>
        <Link to={to} className="text-[13px] font-semibold text-accent hover:text-accent-dark">View all</Link>
      </div>
      {failed ? <p className="px-5 py-4 text-sm text-muted">Could not load this.</p>
        : !rows ? <LoadingSkeleton variant="cards" count={1} className="p-5" />
        : !rows.length ? <p className="px-5 py-4 text-sm text-muted">{empty}</p>
        : (
          <ul className="divide-y divide-line">
            {rows.slice(0, SHOW).map((r) => (
              <li key={r.id}>
                <Link to={r.to} className="flex items-center justify-between gap-3 px-5 py-3 transition hover:bg-tint">
                  <span className={`min-w-0 truncate text-[14px] font-semibold ${TEXT[toneOf(r)] ?? ''}`}>{r.code && <span className="mr-2 font-mono text-[11px] font-semibold text-muted">{r.code}</span>}{r.title}</span>
                  <span className={`flex-none text-[12px] ${toneOf(r) ? `font-semibold ${TEXT[toneOf(r)]}` : 'text-muted'}`}>{r.hint}</span>
                </Link>
              </li>
            ))}
            {rows.length > SHOW && <li className="px-5 py-2.5 text-[12px] text-muted">+{rows.length - SHOW} more</li>}
          </ul>
        )}
    </section>
  );
}

/** Written at the end of the day, so the reminder starts at 5 PM India time. The Super Admin writes none. */
export function StandupReminder() {
  const { user } = useSession();
  const standup = useLoad(() => getStandups());
  if (isSuperAdmin(user) || !standup.data || standup.data.mine || new Date(Date.now() + 5.5 * 3600 * 1000).getUTCHours() < 17) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-500/40 bg-red-500/10 px-5 py-4">
      <p className="text-sm font-semibold text-red-600">You have not written today's standup yet.</p>
      <Link to="/standup/write" className="btn border-red-600 bg-red-600 !py-2 text-[13px] text-white hover:bg-red-700">Write my update</Link>
    </div>
  );
}

/** Today at a glance: standup, tasks to do, meetings, issues in my areas and unread announcements.
    The Super Admin gets no tasks, standup or announcements of their own, so sees the work waiting for review instead.
    `tasks` are the ones given to this person, `allTasks` everyone's (both null while loading). */
export default function HomeToday({ userId, tasks, allTasks, team = false }) {
  const { user } = useSession();
  const boss = isSuperAdmin(user);
  // Team view (a manager's overview, or the Super Admin): the review queue and meetings. Personal view: my own work.
  const teamView = boss || team;
  const meetings = useLoad(() => listMeetings(false));
  const issues = useLoad(() => listIssues());
  const news = useLoad(() => listAnnouncements());
  const today = todayIst();

  // To do = waiting, sent back or overdue. The nearest due date comes first.
  const todo = tasks && tasks
    .filter((t) => ['pending', 'rejected', 'missed'].includes(statusOf(t)))
    .sort((a, b) => (a.dueDate || '9').localeCompare(b.dueDate || '9'))
    .map((t) => ({
      id: t.id, code: t.code, title: t.title, to: `/tasks/${t.id}`, alert: statusOf(t) !== 'pending', yellow: statusOf(t) === 'pending' && t.dueDate === today,
      hint: statusOf(t) === 'rejected' ? 'Sent back' : statusOf(t) === 'missed' ? 'Overdue' : t.dueDate === today ? 'Due today' : t.dueDate ? `Due ${fmtDate(t.dueDate)}` : 'No due date',
    }));

  // Only issues in the areas this person is responsible for, not yet closed. Open ones first.
  const myIssues = issues.data && issues.data.issues
    .filter((i) => i.handledByMe && i.status !== 'closed')
    .sort((a, b) => a.status.localeCompare(b.status) || ISSUE_RANK[a.priority] - ISSUE_RANK[b.priority])
    .map((i) => ({
      id: i.id, title: i.title, to: `/issues/${i.id}`,
      // Open: urgent is red, normal is yellow, low stays plain. Waiting for approval is yellow.
      tone: i.status === 'review' ? 'yellow' : i.priority === 'urgent' ? 'red' : i.priority === 'normal' ? 'yellow' : null,
      hint: i.status === 'review' ? 'Waiting for approval' : `${i.priority === 'urgent' ? 'Urgent · ' : ''}${i.area} · ${i.code}`,
    }));

  const review = allTasks && allTasks
    .filter((t) => !t.scheduledAt && statusOf(t) === 'submitted')
    .map((t) => ({ id: t.id, code: t.code, title: t.title, to: `/tasks/${t.id}`, hint: t.assignee.name }));

  const upcoming = meetings.data && meetings.data
    .filter((m) => m.status === 'approved' && (teamView || m.attendees.some((a) => a.id === userId)))
    .map((m) => {
      const isToday = new Date(new Date(m.startsAt).getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10) === today;
      const at = new Date(m.startsAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true });
      return { id: m.id, title: m.title, to: '/meetings', tone: isToday ? 'yellow' : null, hint: isToday ? `Today · ${at}` : fmtDateTime(m.startsAt) };
    });

  const unread = news.data && news.data.filter((a) => !a.read).map((a) => ({ id: a.id, title: a.title, to: '/announcements', hint: fmtDate(a.at) }));

  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2 lg:[&>*:last-child:nth-child(odd)]:col-span-2">
        {teamView
          ? <Panel title="Awaiting review" to="/tasks?view=people&status=submitted" rows={review} empty="Nothing to review." />
          : <Panel title="Tasks to do" to="/tasks" rows={todo} empty="Nothing pending. Well done." />}
        <Panel title="Upcoming meetings" to="/meetings" rows={upcoming} failed={meetings.failed} empty="No meetings scheduled." />
        {(boss || !team) && issues.data?.myAreas.length > 0 && <Panel title="My issues" to="/issues" rows={myIssues} failed={issues.failed} empty="No open issues in your areas." />}
        {!teamView && <Panel title="New announcements" to="/announcements" rows={unread} failed={news.failed} empty="You have read everything." />}
      </div>
    </>
  );
}
