import { isSuperAdmin, useSession } from '../lib/session.jsx';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import LoadingSkeleton from './LoadingSkeleton.jsx';
import { fmtDate, fmtDateTime, statusOf } from '../lib/taskRules.js';
import { getStandups, listAnnouncements, listIssues, listMeetings, listSuggestions } from '../lib/teamApi.js';

const SHOW = 5;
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

function Panel({ title, to, rows, failed, empty }) {
  return (
    <section className="flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
        <h2 className="text-base">{title}</h2>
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
                  <span className={`min-w-0 truncate text-[14px] font-semibold ${r.red ? 'text-red-600' : r.yellow ? 'text-amber-600' : ''}`}>{r.title}</span>
                  <span className={`flex-none text-[12px] ${r.alert ? 'font-semibold text-red-600' : r.yellow ? 'font-semibold text-amber-600' : 'text-muted'}`}>{r.hint}</span>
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
  const ideas = useLoad(() => listSuggestions());
  const today = todayIst();

  // To do = waiting, sent back or overdue. The nearest due date comes first.
  const todo = tasks && tasks
    .filter((t) => ['pending', 'rejected', 'missed'].includes(statusOf(t)))
    .sort((a, b) => (a.dueDate || '9').localeCompare(b.dueDate || '9'))
    .map((t) => ({
      id: t.id, title: t.title, to: `/tasks/${t.id}`, alert: statusOf(t) !== 'pending',
      hint: statusOf(t) === 'rejected' ? 'Sent back' : statusOf(t) === 'missed' ? 'Overdue' : t.dueDate === today ? 'Due today' : t.dueDate ? `Due ${fmtDate(t.dueDate)}` : 'No due date',
    }));

  // Only issues in the areas this person is responsible for, not yet closed. Open ones first.
  const myIssues = issues.data && issues.data.issues
    .filter((i) => i.handledByMe && i.status !== 'closed')
    .sort((a, b) => a.status.localeCompare(b.status))
    .map((i) => ({ id: i.id, title: i.title, to: `/issues/${i.id}`, red: i.status === 'open', yellow: i.status === 'review', alert: i.status === 'open', hint: i.status === 'review' ? 'Waiting for approval' : `${i.area} · ${i.code}` }));

  const review = allTasks && allTasks
    .filter((t) => !t.scheduledAt && statusOf(t) === 'submitted')
    .map((t) => ({ id: t.id, title: t.title, to: `/tasks/${t.id}`, hint: t.assignee.name }));

  const upcoming = meetings.data && meetings.data
    .filter((m) => teamView || m.attendees.some((a) => a.id === userId))
    .map((m) => ({ id: m.id, title: m.title, to: '/meetings', hint: fmtDateTime(m.startsAt) }));

  const unread = news.data && news.data.filter((a) => !a.read).map((a) => ({ id: a.id, title: a.title, to: '/announcements', hint: fmtDate(a.at) }));

  // The Super Admin sees everyone's accepted ideas, others only their own.
  const accepted = ideas.data && ideas.data.suggestions
    .filter((s) => s.status === 'accepted' && (boss || s.authorId === userId))
    .map((s) => ({ id: s.id, title: s.idea, to: '/suggestions', hint: boss ? s.author : s.area }));
  const toAnswer = ideas.data && ideas.data.suggestions
    .filter((s) => s.canDecide)
    .map((s) => ({ id: s.id, title: s.idea, to: '/suggestions', hint: `${s.area} · ${s.author}` }));

  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2 lg:[&>*:last-child:nth-child(odd)]:col-span-2">
        {teamView
          ? <Panel title="Awaiting review" to="/tasks?view=people&status=submitted" rows={review} empty="Nothing to review." />
          : <Panel title="Tasks to do" to="/tasks" rows={todo} empty="Nothing pending. Well done." />}
        <Panel title="Upcoming meetings" to="/meetings" rows={upcoming} failed={meetings.failed} empty="No meetings scheduled." />
        {(boss || !team) && issues.data?.myAreas.length > 0 && <Panel title="My issues" to="/issues" rows={myIssues} failed={issues.failed} empty="No open issues in your areas." />}
        {(boss || !team) && toAnswer?.length > 0 && <Panel title="Suggestions to answer" to="/suggestions" rows={toAnswer} />}
        {(boss || !team) && accepted?.length > 0 && <Panel title={`Accepted ideas (${accepted.length})`} to="/suggestions" rows={accepted} />}
        {!teamView && <Panel title="New announcements" to="/announcements" rows={unread} failed={news.failed} empty="You have read everything." />}
      </div>
    </>
  );
}
