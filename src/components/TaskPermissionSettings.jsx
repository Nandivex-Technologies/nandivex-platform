import { useCallback, useEffect, useState } from 'react';
import Avatar from './Avatar.jsx';
import Checkbox from './Checkbox.jsx';
import Modal from './Modal.jsx';
import { useToast } from './Toast.jsx';
import { isManagerRole } from '../data/roles.js';
import { listEmployees, setTaskAssign } from '../lib/employeesApi.js';

const avatarClass = 'grid h-10 w-10 flex-none place-items-center overflow-hidden rounded-full bg-accent font-display text-sm font-bold text-white';

function Person({ p }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3">
      <Avatar user={p} path={`/employees/${p.id}/photo`} defer className={avatarClass} />
      <span className="min-w-0">
        <span className="block truncate text-[14px] font-semibold">{p.name}</span>
        <span className="block truncate text-[13px] text-muted">{p.role}</span>
      </span>
    </span>
  );
}

function AddPeople({ people, subtitle, busy, onAdd, onClose }) {
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState([]);
  const q = query.trim().toLowerCase();
  const shown = people.filter((p) => `${p.name} ${p.role}`.toLowerCase().includes(q));
  const pick = (id, on) => setPicked((ids) => (on ? [...ids, id] : ids.filter((x) => x !== id)));

  return (
    <Modal title="Add people" subtitle={subtitle} onClose={onClose}>
      <div className="border-b border-line px-6 py-3">
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or role" aria-label="Search people" autoFocus className="field" />
      </div>
      <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
        {shown.map((p) => (
          <li key={p.id}>
            <Checkbox checked={picked.includes(p.id)} onChange={(e) => pick(p.id, e.target.checked)} className="!flex w-full px-6 py-3 hover:bg-tint [&>span:last-child]:min-w-0 [&>span:last-child]:flex-1">
              <Person p={p} />
            </Checkbox>
          </li>
        ))}
        {!shown.length && <li className="px-6 py-6 text-center text-[13px] text-muted">{people.length ? 'No one matches that search.' : 'Everyone already has this permission.'}</li>}
      </ul>
      <div className="flex justify-end gap-2 border-t border-line px-6 py-4">
        <button type="button" onClick={onClose} className="btn-line !py-2.5 text-[13px]">Cancel</button>
        <button type="button" onClick={() => onAdd(picked)} disabled={busy || !picked.length} className="btn-solid !py-2.5 text-[13px]">{busy ? 'Adding…' : picked.length ? `Add ${picked.length}` : 'Add'}</button>
      </div>
    </Modal>
  );
}

/** Managers choose who else may give tasks, or (with other props) another piece of work. */
export default function TaskPermissionSettings({
  title = 'Who can assign tasks',
  hint = 'Founders, Co-Founders and Admins always can. People added here edit and review only the tasks they gave.',
  empty = 'No one else can assign tasks yet.',
  flag = 'canAssignTasks',
  save = setTaskAssign,
  eligible = (p) => !isManagerRole(p.role),
}) {
  const toast = useToast();
  const [people, setPeople] = useState(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = useCallback(() => setAdding(false), []);

  useEffect(() => {
    listEmployees()
      .then((all) => setPeople(all.filter(eligible)))
      .catch((err) => setError(err.message));
  }, []);

  async function setAllowed(ids, allowed) {
    setBusy(true);
    try {
      for (const id of ids) {
        await save(id, allowed);
        setPeople((list) => list.map((p) => (p.id === id ? { ...p, [flag]: allowed } : p)));
      }
      toast.success(allowed ? 'Permission given' : 'Permission removed');
      setAdding(false);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  const allowed = people?.filter((p) => p[flag]) ?? [];

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-base">{title}</h2>
          <p className="mt-1 text-[13px] text-muted">{hint}</p>
        </div>
        <button type="button" onClick={() => setAdding(true)} disabled={!people || busy} className="btn-solid w-full !py-2 text-[13px] sm:w-auto">Add people</button>
      </header>
      {error && <p role="alert" className="px-5 py-4 text-[13px] text-red-600 sm:px-6">{error}</p>}
      {!people && !error && <p className="px-5 py-6 text-[13px] text-muted sm:px-6">Loading…</p>}
      {people && !allowed.length && <p className="px-5 py-8 text-center text-[13px] text-muted sm:px-6">{empty}</p>}
      {allowed.length > 0 && (
        <ul className="grid gap-3 p-4 sm:grid-cols-2 sm:p-6 xl:grid-cols-3">
          {allowed.map((p) => (
            <li key={p.id} className="flex min-w-0 items-center gap-3 rounded-xl border border-line px-3 py-3">
              <Person p={p} />
              <button type="button" onClick={() => setAllowed([p.id], false)} disabled={busy} aria-label={`Remove ${p.name}`} className="rounded-full px-3 py-1.5 text-[13px] font-semibold text-red-600 transition hover:bg-red-500/10 disabled:opacity-50">Remove</button>
            </li>
          ))}
        </ul>
      )}
      {adding && <AddPeople people={people.filter((p) => !p[flag])} subtitle={`${title}: choose people.`} busy={busy} onAdd={(ids) => setAllowed(ids, true)} onClose={close} />}
    </section>
  );
}
