const STYLES = {
  open: ['Open', 'bg-red-500/10 text-red-600'],
  review: ['Waiting for approval', 'bg-amber-500/15 text-amber-700'],
  closed: ['Closed', 'bg-emerald-500/10 text-emerald-700'],
};

export default function IssueStatus({ status }) {
  const [label, style] = STYLES[status];
  return <span className={`flex-none rounded-full px-2.5 py-1 text-xs font-semibold ${style}`}>{label}</span>;
}

export const PRIORITIES = [['urgent', 'Urgent'], ['normal', 'Normal'], ['low', 'Low']];

const PRIORITY_STYLES = {
  urgent: 'bg-red-600 text-white',
  normal: 'bg-sky-500/10 text-sky-700',
  low: 'border border-line text-muted',
};

export function PriorityTag({ priority }) {
  return <span className={`flex-none rounded-full px-2.5 py-1 text-xs font-semibold ${PRIORITY_STYLES[priority]}`}>{PRIORITIES.find(([key]) => key === priority)[1]}</span>;
}

/** A padlock and the name, shown while someone is working on an open issue. */
export function LockTag({ name }) {
  return (
    <span title={`${name} is working on this`} className="inline-flex min-w-0 max-w-[14rem] items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-700">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
      <span className="truncate">{name}</span>
    </span>
  );
}
