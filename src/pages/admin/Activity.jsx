import { useEffect, useState } from 'react';
import LoadingSkeleton from '../../components/LoadingSkeleton.jsx';
import Pager, { usePaged } from '../../components/Pager.jsx';
import { fmtDateTime } from '../../lib/taskRules.js';
import { listActivity } from '../../lib/teamApi.js';

export default function Activity() {
  const [rows, setRows] = useState(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { listActivity().then(setRows).catch((e) => setError(e.message)); }, []);
  const q = query.trim().toLowerCase();
  const shown = rows?.filter((r) => `${r.actor} ${r.action} ${r.target}`.toLowerCase().includes(q));
  const paged = usePaged(shown ?? [], 25, q);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl">Activity log</h1>
        <p className="mt-1 text-sm text-muted">The latest 300 recorded actions: sensitive details viewed, permissions, accounts and product codes.</p>
      </div>
      <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by person or action" aria-label="Search activity" className="field sm:max-w-sm" />
      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {!rows && !error && <LoadingSkeleton />}
      {shown && (
        <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          {!shown.length && <p className="p-8 text-center text-sm text-muted">{rows.length ? 'Nothing matches that search.' : 'Nothing recorded yet.'}</p>}
          <ul className="divide-y divide-line">
            {paged.rows.map((r) => (
              <li key={r.id} className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <p className="min-w-0 break-words text-[14px]"><span className="font-semibold">{r.actor}</span> {r.action}{r.target && <> <span className="font-semibold">{r.target}</span></>}</p>
                <p className="flex-none text-[13px] text-muted">{fmtDateTime(r.at)}</p>
              </li>
            ))}
          </ul>
          {paged.total > paged.size && <div className="border-t border-line px-5 py-3"><Pager {...paged} /></div>}
        </section>
      )}
    </div>
  );
}
