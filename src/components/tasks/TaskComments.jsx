import { useState } from 'react';
import { useToast } from '../Toast.jsx';
import CommentThread from '../CommentThread.jsx';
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
      <div className="p-6 sm:p-8">
        <CommentThread comments={task.comments} userId={userId} canWrite={!closed} body={body} setBody={setBody} busy={busy} onSend={send} />
      </div>
    </section>
  );
}
