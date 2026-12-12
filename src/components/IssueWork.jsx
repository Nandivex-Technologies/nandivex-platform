import { useState } from 'react';
import Select from './Select.jsx';
import { useToast } from './Toast.jsx';
import CommentThread from './CommentThread.jsx';
import { addIssueComment, setIssuePriority } from '../lib/teamApi.js';
import { PRIORITIES } from './IssueStatus.jsx';

const card = 'space-y-3 rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-6';

/** Who looks after it and how urgent it is. `embedded` drops the card, for use inside another card. */
export function IssueOwnership({ issue, userId, onChange, embedded = false }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  if (issue.status === 'closed') return null;

  async function run(action) {
    setBusy(true);
    try { onChange(await action()); } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  }

  return (
    <section className={embedded ? 'border-t border-line pt-5' : `${card} !space-y-0`}>
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <span className="mb-1.5 block text-sm font-semibold">Handled by</span>
          <span className={`text-[15px] ${issue.handlers.length ? 'font-semibold' : 'text-muted'}`}>{issue.handlers.join(', ') || 'Managers (no one is set for this area)'}</span>
        </div>
        <div>
          <span className="mb-1.5 block text-sm font-semibold">Priority</span>
          {issue.reporterId === userId ? (
            <Select value={issue.priority} disabled={busy} onChange={(priority) => run(() => setIssuePriority(issue.id, priority))} aria-label="Priority" options={PRIORITIES.map(([value, label]) => ({ value, label }))} />
          ) : <span className="text-[15px]">{PRIORITIES.find(([key]) => key === issue.priority)[1]}</span>}
        </div>
      </div>
    </section>
  );
}

/** Questions and answers on one issue, until it is closed. `before` is shown at the top of the same card. */
export function IssueComments({ issue, userId, onChange, before = null }) {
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
    <section className={`${card} !space-y-6`}>
      {before}
      <CommentThread comments={issue.comments} userId={userId} canWrite={!closed} body={body} setBody={setBody} busy={busy} onSend={send} />
    </section>
  );
}
