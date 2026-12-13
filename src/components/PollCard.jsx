/** One poll with its answers and how many chose each. Without onVote it is only read, as after a meeting. */
export default function PollCard({ poll, onVote, onEnd }) {
  const open = poll.open && !!onVote;
  return (
    <li className="rounded-2xl border border-line bg-surface p-3.5">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 break-words text-[14px] font-bold">{poll.question}</p>
        <span className={`flex-none rounded-full px-2 py-0.5 text-[11px] font-bold ${poll.open ? 'bg-emerald-50 text-emerald-700' : 'bg-soft text-muted'}`}>{poll.open ? 'Open' : 'Ended'}</span>
      </div>
      <ul className="mt-2.5 space-y-1.5">
        {poll.options.map((o, i) => {
          const share = poll.total ? Math.round((o.votes / poll.total) * 100) : 0;
          const mine = poll.mine === i;
          return (
            <li key={i}>
              <button type="button" disabled={!open} aria-pressed={mine} onClick={() => onVote(i)}
                className={`relative flex w-full items-center justify-between gap-2 overflow-hidden rounded-xl border px-3 py-2 text-left text-[13px] transition ${mine ? 'border-accent' : 'border-line'} ${open ? 'hover:border-accent' : 'cursor-default'}`}>
                <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-tint transition-[width] duration-500" style={{ width: `${share}%` }} />
                <span className={`relative min-w-0 break-words ${mine ? 'font-bold text-accent-dark' : 'font-medium'}`}>{mine ? '✓ ' : ''}{o.text}</span>
                <span className="relative flex-none text-[12px] font-semibold tabular-nums text-muted">{o.votes} · {share}%</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-2.5 flex items-center justify-between gap-2 text-[11.5px] text-muted">
        <span>{poll.total} {poll.total === 1 ? 'vote' : 'votes'} · asked by {poll.by}</span>
        {poll.open && onEnd && <button type="button" onClick={onEnd} className="rounded-full border border-line px-3 py-1 text-[12px] font-semibold text-ink hover:border-accent hover:text-accent">End poll</button>}
      </div>
    </li>
  );
}
