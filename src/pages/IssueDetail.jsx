import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import IssueEdit from '../components/IssueEdit.jsx';
import IssueImages from '../components/IssueImages.jsx';
import IssueStatus, { PriorityTag } from '../components/IssueStatus.jsx';
import { IssueComments, IssueOwnership } from '../components/IssueWork.jsx';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import { useToast } from '../components/Toast.jsx';
import { useSession } from '../lib/session.jsx';
import { fmtDateTime } from '../lib/taskRules.js';
import { getIssue, reviewIssue, sendIssueFix, withdrawIssueFix } from '../lib/teamApi.js';

const card = 'space-y-3 rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-6';

export default function IssueDetail() {
  const { id } = useParams();
  const { user } = useSession();
  const toast = useToast();
  const [issue, setIssue] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    setIssue(null);
    setError('');
    setEditing(false);
    getIssue(id).then(setIssue).catch((e) => setError(e.message));
  }, [id]);

  async function run(action, done) {
    setBusy(true);
    try {
      setIssue(await action());
      setNote('');
      toast.success(done);
    } catch (err) {
      toast.error(err.message);
      if (err.status === 409) getIssue(id).then(setIssue).catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-8 text-center shadow-card">
        <p role="alert" className="text-sm text-red-600">{error}</p>
        <Link to="/issues" className="btn-line mt-5 inline-flex">Back to Issues</Link>
      </div>
    );
  }
  if (!issue) return <LoadingSkeleton variant="detail" count={2} />;

  const mine = issue.reporterId === user.id;
  // The reason the reporter gave when the last fix was sent back, so whoever fixes it again can read it.
  const last = issue.events[issue.events.length - 1];
  const sentBack = issue.status === 'open' && last?.kind === 'sent_back' ? last : null;

  return (
    <div className="space-y-4">
      {editing ? <IssueEdit issue={issue} userId={user.id} onClose={() => setEditing(false)} onSaved={(next) => { setIssue(next); setEditing(false); }} /> : (
      <section className={card}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="min-w-0 break-words text-2xl">{issue.title}</h1>
          <span className="flex items-center gap-2"><PriorityTag priority={issue.priority} /><IssueStatus status={issue.status} />
            {issue.status === 'open' && issue.canFix && (
              <button type="button" disabled={busy} onClick={() => run(() => sendIssueFix(issue.id, ''), 'Marked as fixed')} className="btn-solid flex-none !bg-emerald-600 !border-emerald-600 !px-4 !py-1.5 text-[13px] hover:!bg-emerald-700">{busy ? 'Saving…' : 'Mark as fixed'}</button>
            )}
            {issue.status === 'review' && issue.fixerId === user.id && (
              <button type="button" disabled={busy} onClick={() => run(() => withdrawIssueFix(issue.id), 'Fix withdrawn')} className="btn-solid flex-none !bg-amber-600 !border-amber-600 !px-4 !py-1.5 text-[13px] hover:!bg-amber-700">{busy ? 'Saving…' : 'Withdraw fix'}</button>
            )}
            {issue.canEdit && <button type="button" onClick={() => setEditing(true)} className="btn-line !py-1.5 text-[13px]">Edit</button>}</span>
        </div>
        <p className="text-[13px] text-muted"><span className="mr-2 inline-block rounded-full border border-accent/20 bg-tint px-2.5 py-0.5 font-mono text-xs font-semibold text-accent-dark">{issue.code}</span><span className="font-bold text-ink">{issue.area}</span> · raised by {issue.reporter}, {fmtDateTime(issue.createdAt)}</p>
        <IssueOwnership issue={issue} userId={user.id} onChange={setIssue} embedded />
      </section>
      )}

      {editing ? (
        <>
          <IssueOwnership issue={issue} userId={user.id} onChange={setIssue} />
          <IssueImages issue={issue} userId={user.id} onChange={setIssue} />
        </>
      ) : (
        <section className={card}>
          <h2 className="text-base">Description</h2>
          <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{issue.description}</p>
          <IssueImages issue={issue} userId={user.id} onChange={setIssue} embedded />
        </section>
      )}

      {issue.status === 'review' && mine && (
        <section className={card}>
          <h2 className="text-base">Check the fix</h2>
          <p className="text-[13px] text-muted">Try it yourself. Approve only if the problem is gone.</p>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={2000} placeholder="Needed only if you send it back" aria-label="Note" className="field resize-y" />
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
            <button type="button" disabled={busy || !note.trim()} onClick={() => run(() => reviewIssue(issue.id, 'reject', note.trim()), 'Sent back')} className="btn-line !border-red-500/50 !text-red-600">Request changes</button>
            <button type="button" disabled={busy} onClick={() => run(() => reviewIssue(issue.id, 'approve', note.trim()), 'Issue closed')} className="btn-solid">Approve and close</button>
          </div>
        </section>
      )}

      {sentBack?.note && (
        <section className="space-y-1 rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3">
          <p className="text-[13px] font-semibold text-red-600">Sent back by {sentBack.by}</p>
          <p className="whitespace-pre-wrap break-words text-[14px]">{sentBack.note}</p>
        </section>
      )}

      <IssueComments issue={issue} userId={user.id} onChange={setIssue} />
    </div>
  );
}
