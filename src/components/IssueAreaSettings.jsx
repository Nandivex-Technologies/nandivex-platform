import { useSession } from '../lib/session.jsx';
import { useCallback, useEffect, useState } from 'react';
import Checkbox from './Checkbox.jsx';
import Dialog from './admin/Dialog.jsx';
import { useToast } from './Toast.jsx';
import { addIssueArea, listIssueAreas, listMeetingPeople, removeIssueArea, renameIssueArea, setAreaHandlers } from '../lib/teamApi.js';

/** Managers keep the list of places an issue can be raised against. */
export default function IssueAreaSettings() {
  const toast = useToast();
  const [areas, setAreas] = useState(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(null); // { id, name }
  const [removing, setRemoving] = useState(null);
  const [assigning, setAssigning] = useState(null); // { id, name, userIds }
  const [people, setPeople] = useState([]);
  // Only the Super Admin opens this, and issues are never assigned to them.
  const { user } = useSession();
  const closeAssign = useCallback(() => setAssigning(null), []);
  const [busy, setBusy] = useState(false);
  const closeEdit = useCallback(() => setEditing(null), []);
  const closeRemove = useCallback(() => setRemoving(null), []);

  useEffect(() => {
    listIssueAreas().then(setAreas).catch((e) => setError(e.message));
    listMeetingPeople().then(setPeople).catch((e) => setError(e.message));
  }, []);

  async function run(action, done) {
    setBusy(true);
    try {
      setAreas(await action());
      toast.success(done);
      setEditing(null);
      setRemoving(null);
      setAssigning(null);
      return true;
    } catch (err) {
      toast.error(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add(e) {
    e.preventDefault();
    if (await run(() => addIssueArea(name.trim()), 'Area added')) setName('');
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <header className="border-b border-line px-5 py-4 sm:px-6">
        <h2 className="text-base">Issue areas</h2>
        <p className="mt-1 text-[13px] text-muted">Choose who looks after each area: only they get and fix its issues. "Other", and areas with no one, come to managers.</p>
      </header>
      <form onSubmit={add} className="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:px-6">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="New area, e.g. a product name" aria-label="New area name" className="field sm:max-w-sm" />
        <button type="submit" disabled={busy || name.trim().length < 2} className="btn-solid !py-2 text-[13px]">Add area</button>
      </form>
      {error && <p role="alert" className="px-5 py-4 text-[13px] text-red-600 sm:px-6">{error}</p>}
      {!areas && !error && <p className="px-5 py-6 text-[13px] text-muted sm:px-6">Loading…</p>}
      {areas && (
        <ul className="grid gap-3 p-4 sm:grid-cols-2 sm:p-6 xl:grid-cols-3">
          {areas.map((a) => (
            <li key={a.id} className="flex min-w-0 flex-col gap-2 rounded-xl border border-line px-4 py-3">
              <span className="truncate text-[15px] font-bold">{a.name}</span>
              <span className={`min-h-[2.5rem] break-words text-[13px] ${a.handlers.length ? '' : 'text-amber-700'}`}>{a.handlers.map((h) => h.name).join(', ') || 'No one yet'}</span>
              <span className="-mx-2 flex flex-wrap gap-1 border-t border-line pt-2">
                <button type="button" onClick={() => setAssigning({ id: a.id, name: a.name, userIds: a.handlers.map((h) => h.id) })} className="rounded-full px-3 py-1.5 text-[13px] font-semibold text-accent transition hover:bg-tint">Who handles it</button>
                <button type="button" onClick={() => setEditing({ ...a })} className="rounded-full px-3 py-1.5 text-[13px] font-semibold text-accent transition hover:bg-tint">Rename</button>
                <button type="button" onClick={() => setRemoving(a)} className="rounded-full px-3 py-1.5 text-[13px] font-semibold text-red-600 transition hover:bg-red-500/10">Remove</button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {assigning && (
        <Dialog title={`Who handles ${assigning.name}?`} description="Only the people you tick get and fix its issues." onClose={closeAssign}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => setAreaHandlers(assigning.id, assigning.userIds), 'Saved'); }}>
            <div className="max-h-72 space-y-3 overflow-y-auto rounded-xl border border-line p-4">
              {people.filter((p) => p.id !== user.id).map((p) => (
                <div key={p.id}><Checkbox checked={assigning.userIds.includes(p.id)} onChange={(e) => setAssigning({ ...assigning, userIds: e.target.checked ? [...assigning.userIds, p.id] : assigning.userIds.filter((id) => id !== p.id) })}>{p.name}</Checkbox></div>
              ))}
            </div>
            <div className="flex justify-end gap-3">
              <button type="button" className="btn-line" onClick={closeAssign}>Cancel</button>
              <button type="submit" className="btn-solid" disabled={busy}>Save</button>
            </div>
          </form>
        </Dialog>
      )}
      {editing && (
        <Dialog title="Rename area" description="Issues already raised here get the new name too." onClose={closeEdit}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => renameIssueArea(editing.id, editing.name.trim()), 'Area renamed'); }}>
            <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} maxLength={40} aria-label="Area name" className="field" />
            <div className="flex justify-end gap-3">
              <button type="button" className="btn-line" onClick={closeEdit}>Cancel</button>
              <button type="submit" className="btn-solid" disabled={busy || editing.name.trim().length < 2}>Save</button>
            </div>
          </form>
        </Dialog>
      )}
      {removing && (
        <Dialog title={`Remove ${removing.name}?`} description="No new issues can be raised there. Existing issues keep the name." onClose={closeRemove}>
          <div className="flex justify-end gap-3">
            <button type="button" className="btn-line" onClick={closeRemove}>Cancel</button>
            <button type="button" disabled={busy} onClick={() => run(() => removeIssueArea(removing.id), 'Area removed')} className="btn border-red-600 bg-red-600 text-white hover:bg-red-700">Remove</button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
