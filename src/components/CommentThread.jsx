import { fmtDateTime } from '../lib/taskRules.js';

/** Comments as chat bubbles with an avatar, and a one-line box with the Send button in the same row.
    Used on issues and tasks. `onSend` is called with the form event. */
export default function CommentThread({ comments, userId, canWrite, body, setBody, busy, onSend }) {
  return (
    <div className="space-y-4">
      <h2 className="flex items-center gap-2 text-lg">Comments {comments.length > 0 && <span className="grid h-6 min-w-[24px] place-items-center rounded-full bg-accent/10 px-2 text-xs font-bold tabular-nums text-accent">{comments.length}</span>}</h2>
      {!comments.length && (
        <div className="rounded-2xl border border-dashed border-line bg-soft/40 px-4 py-6 text-center text-sm text-muted">No comments yet. Ask a question or share an update.</div>
      )}
      <ul className="space-y-4">
        {comments.map((c) => {
          const mine = c.authorId === userId;
          return (
            <li key={c.id} className={`flex gap-3 ${mine ? 'flex-row-reverse' : ''}`}>
              <span aria-hidden="true" className={`grid h-9 w-9 flex-none place-items-center rounded-full font-display text-sm font-bold ${mine ? 'bg-accent text-white' : 'bg-tint text-accent-dark'}`}>{c.by.trim()[0]?.toUpperCase()}</span>
              <div className={`min-w-0 max-w-[85%] rounded-2xl px-4 py-3 ${mine ? 'rounded-tr-md bg-accent/10' : 'rounded-tl-md bg-soft'}`}>
                <p className="flex flex-wrap items-baseline gap-x-2 text-[12px]"><span className="text-[13px] font-semibold">{mine ? 'You' : c.by}</span><span className="text-muted">{fmtDateTime(c.at)}</span></p>
                <p className="mt-1 whitespace-pre-wrap break-words text-[15px] leading-relaxed">{c.body}</p>
              </div>
            </li>
          );
        })}
      </ul>
      {canWrite && (
        <form onSubmit={onSend} className="flex items-center gap-2 rounded-full border border-line bg-surface py-1.5 pl-5 pr-1.5 transition focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20">
          <input value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} placeholder="Write a comment" aria-label="Write a comment" className="min-w-0 flex-1 border-0 bg-transparent py-2 text-[15px] outline-none placeholder:text-muted" />
          <button type="submit" disabled={busy || !body.trim()} className="btn-solid flex-none !py-2 text-[13px]">{busy ? 'Sending…' : 'Send'}</button>
        </form>
      )}
    </div>
  );
}
