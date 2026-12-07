import { useState } from 'react';
import { useToast } from '../Toast.jsx';
import { fmtDateTime } from '../../lib/taskRules.js';
import { addComment } from '../../lib/tasksApi.js';

/** Questions and answers on one task. Closed once the task is approved. */
export default function TaskComments({ task, userId, onAdd }) {
  const toast = useToast();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const closed = task.status === 'approved';
  if (closed && !task.comments.length) return null;

  async function send(e) {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    try {
      onAdd(await addComment(task.id, body.trim()));
      setBody('');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <div className="space-y-4 p-6 sm:p-8">
        <h2 className="text-lg">Comments</h2>
        {!task.comments.length && <p className="text-sm text-muted">No comments yet. Ask a question or share an update.</p>}
        <ul className="space-y-3">
          {task.comments.map((c) => (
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
      </div>
    </section>
  );
}
