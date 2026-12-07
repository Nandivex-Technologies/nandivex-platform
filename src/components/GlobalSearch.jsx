import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Modal from './Modal.jsx';
import { searchAll } from '../lib/teamApi.js';

/* The search button in the top bar (also Ctrl+K / ⌘K). */
export default function GlobalSearch() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null); // null while there is nothing to show
  const [error, setError] = useState('');
  const close = useCallback(() => { setOpen(false); setQuery(''); }, []);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(true); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    setError('');
    setResults(null);
    if (query.trim().length < 2) return undefined;
    let live = true;
    const wait = setTimeout(() => {
      searchAll(query.trim()).then((r) => { if (live) setResults(r); }).catch((e) => { if (live) setError(e.message); });
    }, 250);
    return () => { live = false; clearTimeout(wait); };
  }, [query]);

  const go = (link) => { close(); navigate(link); };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Search" title="Search (Ctrl+K)" className="grid h-9 w-9 place-items-center rounded-full border border-line bg-surface text-ink transition hover:border-accent/50 hover:bg-soft">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      </button>
      {open && (
        <Modal title="Search" subtitle="Tasks, issues, files, announcements and people." onClose={close}>
          <form className="border-b border-line px-6 py-3" onSubmit={(e) => { e.preventDefault(); if (results?.length) go(results[0].link); }}>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus maxLength={80} placeholder="Type at least 2 letters, or an issue ID" aria-label="Search" className="field" />
          </form>
          <div className="min-h-[12rem] flex-1 overflow-y-auto pb-2" aria-live="polite">
            {error && <p role="alert" className="px-6 py-4 text-sm text-red-600">{error}</p>}
            {!error && query.trim().length >= 2 && !results && <p className="px-6 py-4 text-sm text-muted">Searching…</p>}
            {results?.length === 0 && <p className="px-6 py-4 text-sm text-muted">Nothing found.</p>}
            {results?.map((r, i) => (
              <div key={`${r.group}-${r.id}`}>
                {r.group !== results[i - 1]?.group && <p className="px-6 pb-1 pt-4 text-[11px] font-bold uppercase tracking-wide text-muted">{r.group}</p>}
                <button type="button" onClick={() => go(r.link)} className="flex w-full items-center justify-between gap-4 px-6 py-2.5 text-left transition hover:bg-tint">
                  <span className="min-w-0 truncate text-[14px] font-semibold">{r.title}</span>
                  <span className="flex-none text-[12px] text-muted">{r.hint}</span>
                </button>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
