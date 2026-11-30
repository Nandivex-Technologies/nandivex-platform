import { useRef, useState } from 'react';
import Avatar from '../Avatar.jsx';

const PAGE_SIZE = 6;

export default function AssigneePicker({ people, currentUserId, value, onChange, error, disabled }) {
  const trigger = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [page, setPage] = useState(0);
  const picked = new Set(value);
  const search = query.trim().toLowerCase();
  const matches = (people || []).filter((person) => (
    (!selectedOnly || picked.has(person.id)) &&
    (person.name.toLowerCase().includes(search) || person.role.toLowerCase().includes(search))
  ));
  const pageCount = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const start = currentPage * PAGE_SIZE;
  const allMatched = matches.length > 0 && matches.every((person) => picked.has(person.id));
  const selectedName = value.length === 1 ? people?.find((person) => person.id === value[0])?.name : null;
  const summary = selectedName || (value.length ? 'Change selection' : 'Choose people');
  const bulkLabel = allMatched
    ? (search ? 'Clear matches' : 'Clear all')
    : (search && matches.length ? `Select all ${matches.length} matches` : 'Select all');

  function toggle(id) {
    if (picked.has(id)) picked.delete(id);
    else picked.add(id);
    onChange([...picked]);
  }

  function toggleMatches() {
    for (const person of matches) {
      if (allMatched) picked.delete(person.id);
      else picked.add(person.id);
    }
    onChange([...picked]);
  }

  return (
    <div onKeyDown={(event) => {
      if (event.key !== 'Escape' || !open) return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    }}>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <p id="t-who-label" className="text-sm font-semibold">Assign to</p>
        <p aria-live="polite" className="text-[13px] text-muted">{value.length ? `${value.length} selected` : 'Pick one or more people'}</p>
      </div>
      <button
        ref={trigger} type="button" id="t-who-trigger" aria-labelledby="t-who-label t-who-summary"
        aria-expanded={open} aria-controls="t-who-panel" aria-describedby={error ? 't-who-error' : undefined}
        aria-invalid={error ? true : undefined} disabled={disabled} onClick={() => setOpen(!open)}
        className={`field flex w-full items-center justify-between gap-3 text-left disabled:opacity-60 ${error ? 'field-error' : ''}`}
      >
        <span id="t-who-summary" className={`min-w-0 [overflow-wrap:anywhere] ${value.length ? 'font-medium' : 'text-muted'}`}>{summary}</span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
          className={`flex-none text-muted transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <fieldset id="t-who-panel" hidden={!open} disabled={disabled} className="mt-2 min-w-0 rounded-xl border border-line bg-surface">
        <legend className="sr-only">Choose assignees</legend>
        {open && (
          <>
            <div className="border-b border-line p-3">
              <input
                type="search" value={query} aria-label="Search by name or role" placeholder="Search by name or role"
                onChange={(event) => { setQuery(event.target.value); setPage(0); }}
                onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }}
                className="field !py-2 text-sm"
              />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[13px]">
                <button type="button" aria-pressed={selectedOnly} onClick={() => { setSelectedOnly(!selectedOnly); setPage(0); }}
                  className="rounded-md px-2 py-1 font-semibold text-muted hover:bg-soft aria-pressed:bg-tint aria-pressed:text-accent-dark">
                  Selected only
                </button>
                {!selectedOnly && (
                  <button type="button" onClick={toggleMatches} disabled={!matches.length}
                    className="rounded-md px-2 py-1 font-semibold text-accent hover:bg-tint disabled:opacity-50">
                    {bulkLabel}
                  </button>
                )}
              </div>
            </div>
            {matches.length ? (
              <ul className="divide-y divide-line">
                {matches.slice(start, start + PAGE_SIZE).map((person) => (
                  <li key={person.id}>
                    <label className="flex cursor-pointer items-center gap-2 px-3 py-2.5 hover:bg-tint/30 sm:gap-3">
                      <input type="checkbox" checked={picked.has(person.id)} onChange={() => toggle(person.id)} className="size-4 flex-none accent-accent" />
                      <Avatar user={person} path={`/employees/${person.id}/photo`} defer className="grid size-8 flex-none place-items-center overflow-hidden rounded-full bg-accent text-xs font-bold text-white" />
                      <span className="flex min-w-0 flex-1 flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-3">
                        <span className="min-w-0 text-sm font-semibold leading-snug [overflow-wrap:anywhere] sm:flex-1">
                          {person.name}{person.id === currentUserId && <span className="ml-1.5 whitespace-nowrap text-xs text-accent">(You)</span>}
                        </span>
                        <span className="max-w-full flex-none rounded-full bg-tint px-2.5 py-0.5 text-xs font-semibold text-accent-dark [overflow-wrap:anywhere] sm:max-w-[40%]">{person.role}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            ) : (
              <p role="status" className="px-3 py-4 text-center text-sm text-muted">
                {!people ? 'Loading people…' : search ? 'No one matches your search.' : selectedOnly ? 'No people selected.' : 'No people available.'}
              </p>
            )}
            {matches.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2 text-[13px]">
                <span role="status" className="tabular-nums text-muted">{start + 1}–{Math.min(start + PAGE_SIZE, matches.length)} of {matches.length}</span>
                {pageCount > 1 && (
                  <div className="flex items-center gap-3">
                    <button type="button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)} className="rounded-md px-2 py-1 font-semibold text-accent hover:bg-tint disabled:opacity-50">Previous</button>
                    <button type="button" disabled={currentPage + 1 === pageCount} onClick={() => setPage(currentPage + 1)} className="rounded-md px-2 py-1 font-semibold text-accent hover:bg-tint disabled:opacity-50">Next</button>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </fieldset>
      {error && <p id="t-who-error" className="mt-1.5 text-[13px] text-red-500">{error}</p>}
    </div>
  );
}
