import { useState } from 'react';

/* Page numbers under a long list: first, last and the pages around the current one. */

/** For a list already in the browser: the rows of the current page, its number and a setter. */
export function usePaged(rows, size = 10, resetKey = '') {
  const [{ page, key }, setState] = useState({ page: 1, key: resetKey });
  // A different filter or tab starts again at page 1.
  if (key !== resetKey) setState({ page: 1, key: resetKey });
  const last = Math.max(1, Math.ceil(rows.length / size));
  const shown = key !== resetKey ? 1 : Math.min(page, last); // a shorter list, after filtering, must not leave an empty page
  return { rows: rows.slice((shown - 1) * size, shown * size), page: shown, size, total: rows.length, onPage: (n) => setState({ page: n, key: resetKey }) };
}

export default function Pager({ page, size, total, onPage }) {
  const last = Math.ceil(total / size);
  if (last <= 1) return null;
  const numbers = [...new Set([1, page - 1, page, page + 1, last])].filter((n) => n >= 1 && n <= last);
  const button = 'grid h-9 min-w-9 place-items-center rounded-full border px-2.5 text-[13px] font-semibold tabular-nums transition';
  const idle = 'border-line bg-surface enabled:hover:border-accent enabled:hover:text-accent disabled:opacity-40';
  const count = (n) => n.toLocaleString('en-IN');
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-[13px] text-muted">{count((page - 1) * size + 1)}–{count(Math.min(page * size, total))} of {count(total)}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" aria-label="Previous page" disabled={page === 1} onClick={() => onPage(page - 1)} className={`${button} ${idle}`}>‹</button>
        {numbers.map((n, i) => (
          <span key={n} className="flex items-center gap-1.5">
            {i > 0 && n - numbers[i - 1] > 1 && <span aria-hidden="true" className="text-muted">…</span>}
            <button type="button" aria-current={n === page ? 'page' : undefined} onClick={() => onPage(n)} className={`${button} ${n === page ? 'border-accent bg-accent text-white' : idle}`}>{count(n)}</button>
          </span>
        ))}
        <button type="button" aria-label="Next page" disabled={page === last} onClick={() => onPage(page + 1)} className={`${button} ${idle}`}>›</button>
      </div>
    </nav>
  );
}
