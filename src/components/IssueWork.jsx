import { useState } from 'react';
import { useToast } from './Toast.jsx';
import { fmtDateTime } from '../lib/taskRules.js';
import { addIssueComment, setIssuePriority, setIssueWorking } from '../lib/teamApi.js';
import { PRIORITIES } from './IssueStatus.jsx';

const card = 'space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-8';

/** Who is fixing it and how urgent it is. */
export function IssueOwnership({ issue, userId, manager, onChange }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const mine = issue.reporterId === userId;
  const open = issue.status === 'open';

  if (issue.status === 'closed') return null;

  async function run(action) {
    setBusy(true);
    try { onChange(await action()); } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  }

  return (
    <section className={`${card} !space-y-0`}>
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <span className="mb-1.5 block text-sm font-semibold">Working on it</span>
          <div className="flex flex-wrap items-center gap-3">
            {issue.assignee
              ? <span className="rounded-full bg-tint px-3 py-1.5 text-[13px] font-semibold text-accent-dark">{issue.assigneeId === userId ? 'You are working on this' : `${issue.assignee} is working on this`}</span>
              : <span className="text-[15px] text-muted">No one yet</span>}
            {open && !mine && !issue.assigneeId && <button type="button" disabled={busy} onClick={() => run(() => setIssueWorking(issue.id, true))} className="btn-solid !py-2 text-[13px]">I am working on this</button>}
            {open && issue.assigneeId && (issue.assigneeId === userId || manager) && <button type="button" disabled={busy} onClick={() => run(() => setIssueWorking(issue.id, false))} className="btn-line !py-2 text-[13px]">{issue.assigneeId === userId ? 'Leave it' : 'Unlock'}</button>}
          </div>
        </div>
        <div>
          <span className="mb-1.5 block text-sm font-semibold">Priority</span>
          {manager || mine ? (
            <select value={issue.priority} disabled={busy} onChange={(e) => run(() => setIssuePriority(issue.id, e.target.value))} aria-label="Priority" className="field">
              {PRIORITIES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          ) : <span className="text-[15px]">{PRIORITIES.find(([key]) => key === issue.priority)[1]}</span>}
        </div>
      </div>
    </section>
  );
}

/** Questions and answers on one issue, until it is closed. */
export function IssueComments({ issue, userId, onChange }) {
  const toast = useToast();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const closed = issue.status === 'closed';
  if (closed && !issue.comments.length) return null;

  async function send(e) {
    e.preventDefault();
    setBusy(true);
    try {
      onChange(await addIssueComment(issue.id, body.trim()));
      setBody('');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={card}>
      <h2 className="text-lg">Comments</h2>
      {!issue.comments.length && <p className="text-sm text-muted">No comments yet. Ask a question or share an update.</p>}
      <ul className="space-y-3">
        {issue.comments.map((c) => (
          <li key={c.id} className={`rounded-xl border border-line px-4 py-3 ${c.authorId === userId ? 'bg-tint/50' : ''}`}>
            <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-[13px]"><span className="font-semibold">{c.by}</span><span className="text-muted">{fmtDateTime(c.at)}</span></p>
            <p className="mt-1 whitespace-pre-wrap break-words text-[15px] leading-relaxed">{c.body}</p>
          </li>
        ))}
      </ul>
      {!closed && (
        <form onSubmit={send} className="flex flex-col items-end gap-3">
          <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={2} maxLength={2000} placeholder="Write a comment" aria-label="Write a comment" className="field resize-y" />
          <button type="submit" disabled={busy || !body.trim()} className="btn-solid w-full !py-2 text-[13px] sm:w-auto">{busy ? 'Sending…' : 'Send'}</button>
        </form>
      )}
    </section>
  );
}
