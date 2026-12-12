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

const EVENTS = { withdrawn: 'took the fix back', edited: 'edited the issue', fixed: 'sent a fix', sent_back: 'sent it back', approved: 'approved the fix and closed the issue' };
const card = 'space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-8';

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

  return (
    <div className="space-y-6">
      {editing ? <IssueEdit issue={issue} userId={user.id} onClose={() => setEditing(false)} onSaved={(next) => { setIssue(next); setEditing(false); }} /> : (
      <section className={card}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="min-w-0 break-words text-2xl">{issue.title}</h1>
          <span className="flex items-center gap-2"><PriorityTag priority={issue.priority} /><IssueStatus status={issue.status} />{issue.canEdit && <button type="button" onClick={() => setEditing(true)} className="btn-line !py-1.5 text-[13px]">Edit</button>}</span>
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
          <h2 className="text-lg">Description</h2>
          <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{issue.description}</p>
          <IssueImages issue={issue} userId={user.id} onChange={setIssue} embedded />
        </section>
      )}

      {issue.events.length > 0 && (
        <section className={card}>
          <h2 className="text-lg">History</h2>
          <ul className="divide-y divide-line">
            {issue.events.map((e) => (
              <li key={e.id} className="py-3 first:pt-0 last:pb-0">
                <p className="flex flex-wrap items-baseline justify-between gap-x-4 text-[14px]"><span><span className="font-semibold">{e.by}</span> {EVENTS[e.kind]}</span><span className="text-[13px] text-muted">{fmtDateTime(e.at)}</span></p>
                {e.note && <p className="mt-1 whitespace-pre-wrap break-words text-[15px]">{e.note}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {issue.status === 'open' && mine && (
        <p className="rounded-2xl border border-line bg-surface px-6 py-4 text-sm text-muted shadow-card">You raised this issue, so someone else has to fix it. You will check the fix.</p>
      )}

      {issue.status === 'review' && mine && (
        <section className={card}>
          <h2 className="text-lg">Check the fix</h2>
          <p className="text-[13px] text-muted">Try it yourself. Approve only if the problem is gone.</p>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={2000} placeholder="Needed if you send it back" aria-label="Note" className="field resize-y" />
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
            <button type="button" disabled={busy || !note.trim()} onClick={() => run(() => reviewIssue(issue.id, 'reject', note.trim()), 'Sent back')} className="btn-line !border-red-500/50 !text-red-600">Request changes</button>
            <button type="button" disabled={busy} onClick={() => run(() => reviewIssue(issue.id, 'approve', note.trim()), 'Issue closed')} className="btn-solid">Approve and close</button>
          </div>
        </section>
      )}

      {issue.status === 'review' && !mine && (
        <p className="rounded-2xl border border-line bg-surface px-6 py-4 text-sm text-muted shadow-card">Waiting for {issue.reporter} to check the fix. Only they can approve it.</p>
      )}

      {issue.status === 'review' && issue.fixerId === user.id && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/5 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm">Sent the fix on the wrong issue, or not ready yet?</p>
          <button type="button" disabled={busy} onClick={() => run(() => withdrawIssueFix(issue.id), 'Fix withdrawn')} className="btn-line justify-center">Withdraw fix</button>
        </div>
      )}

      <IssueComments issue={issue} userId={user.id} onChange={setIssue} before={issue.status === 'open' && issue.canFix && (
        <div className="rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-emerald-500/10 via-emerald-500/5 to-transparent p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <span aria-hidden="true" className="grid h-10 w-10 flex-none place-items-center rounded-xl bg-emerald-600 text-white shadow-card">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
            </span>
            <div className="min-w-0">
              <h2 className="text-lg leading-tight">Send a fix</h2>
              <p className="mt-0.5 text-[13px] text-muted">Say what you fixed so {issue.reporter} can check it and close the issue.</p>
            </div>
          </div>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={2000} placeholder="What did you fix, and how can it be checked?" aria-label="What did you fix" className="field mt-4 resize-y bg-surface" />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <span className="text-[12px] tabular-nums text-muted">{note.length} / 2000</span>
            <button type="button" disabled={busy || note.trim().length < 3} onClick={() => run(() => sendIssueFix(issue.id, note.trim()), 'Sent for approval')} className="btn-solid w-full !bg-emerald-600 !border-emerald-600 hover:!bg-emerald-700 sm:w-auto">{busy ? 'Sending…' : 'Send for approval'}</button>
          </div>
        </div>
      )} />
    </div>
  );
}
