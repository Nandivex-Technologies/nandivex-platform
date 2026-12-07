const STYLES = {
  open: ['Open', 'bg-red-500/10 text-red-600'],
  review: ['Waiting for approval', 'bg-amber-500/15 text-amber-700'],
  closed: ['Closed', 'bg-emerald-500/10 text-emerald-700'],
};

export default function IssueStatus({ status }) {
  const [label, style] = STYLES[status];
  return <span className={`flex-none rounded-full px-2.5 py-1 text-xs font-semibold ${style}`}>{label}</span>;
}
