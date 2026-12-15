/** Where you are, like the address bar in Explorer: an up button, then each step. The last crumb is this place.
 *  crumbs: { key, label, onClick, drop (drag-and-drop props), over (being dragged onto) }. */
export default function AddressBar({ crumbs }) {
  const up = crumbs[crumbs.length - 2];
  return (
    <nav aria-label="Folder path" className="flex min-w-0 flex-1 items-center gap-1 rounded-xl border border-line bg-surface px-2 py-2 text-sm">
      <button type="button" onClick={up?.onClick} disabled={!up} aria-label={up ? `Back to ${up.label}` : 'Back'} title="Up one level (Backspace)"
        className="grid h-8 w-8 flex-none place-items-center rounded-lg text-muted transition hover:bg-tint hover:text-accent disabled:opacity-40">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" /></svg>
      </button>
      <span className="flex min-w-0 flex-wrap items-center gap-0.5">
        {crumbs.map((c, i) => {
          const current = i === crumbs.length - 1;
          return (
            <span key={c.key} className="flex min-w-0 items-center gap-0.5">
              {i > 0 && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="flex-none text-muted/60" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>}
              <button type="button" onClick={c.onClick} aria-current={current ? 'page' : undefined} {...(!current ? c.drop : {})}
                className={`max-w-[12rem] truncate rounded-lg px-2 py-1 font-semibold transition ${c.over ? 'bg-accent text-white' : current ? 'text-ink' : 'text-muted hover:bg-tint hover:text-accent'}`}>{c.label}</button>
            </span>
          );
        })}
      </span>
    </nav>
  );
}
