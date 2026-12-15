/** The line at the bottom, as in Explorer: how many items, how many are selected, and the details of the selection. */
export default function StatusBar({ count, selected = 0, detail = '', hint = '' }) {
  const plural = (n) => `${n} ${n === 1 ? 'item' : 'items'}`;
  return (
    <div role="status" className="flex min-h-[2.5rem] shrink-0 flex-wrap items-center gap-x-3 gap-y-0.5 rounded-xl border border-line bg-surface px-4 py-2 text-xs text-muted shadow-card">
      <span>{plural(count)}</span>
      {selected > 0 && <><span aria-hidden="true" className="h-3.5 w-px bg-line" /><span className="font-semibold text-ink">{selected} {selected === 1 ? 'item' : 'items'} selected</span></>}
      {selected > 0 && detail && <><span aria-hidden="true" className="h-3.5 w-px bg-line" /><span className="min-w-0 truncate">{detail}</span></>}
      {selected === 0 && hint && <span className="ml-auto hidden sm:inline">{hint}</span>}
    </div>
  );
}
