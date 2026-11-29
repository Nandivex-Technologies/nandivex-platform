import { useState } from 'react';
import Select from '../Select.jsx';
import { useToast } from '../Toast.jsx';
import { deleteUpdate, saveUpdate } from '../../lib/updatesApi.js';
import { STATUS_OPTIONS, shift } from './updateUtils.js';

const MAX_ITEMS = 20;
const blank = () => ({ key: Math.random().toString(36).slice(2), title: '', status: 'DONE' });

const field = 'w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-[14px] outline-none transition placeholder:text-muted/70 focus:border-accent focus:ring-4 focus:ring-accent/10';

/** Write or change the signed-in person's work report for today or yesterday. */
export default function UpdateForm({ existing, editing, onSaved, onDeleted, onCancel, todayOnly = false }) {
  const toast = useToast();
  const free = (todayOnly ? [shift(0)] : [shift(0), shift(-1)]).filter((d) => !existing.has(d));
  const [date, setDate] = useState(editing ? editing.date : free[0]);
  const [items, setItems] = useState(() => (editing?.items.length
    ? editing.items.map((i) => ({ key: i.id, title: i.title, status: i.status }))
    : [blank()]));
  const [plan, setPlan] = useState(editing?.plan || '');
  const [blockers, setBlockers] = useState(editing?.blockers || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const has = !!editing;

  const change = (key, patch) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  async function submit(e) {
    e.preventDefault();
    const filled = items.filter((i) => i.title.trim());
    if (filled.length === 0) { setError('Add at least one piece of work.'); return; }
    setBusy(true); setError('');
    try {
      await saveUpdate(date, {
        items: filled.map((i) => ({ title: i.title.trim(), status: i.status })),
        plan, blockers,
      });
      toast.success(has ? 'Report saved' : 'Report submitted');
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  }

  async function remove() {
    setBusy(true);
    try { await deleteUpdate(date); toast.success('Report deleted'); onDeleted(); }
    catch (err) { setError(err.message); setBusy(false); setConfirmDelete(false); }
  }

  const days = [[shift(0), 'Today'], [shift(-1), 'Yesterday']].filter(([d]) => !todayOnly || d === shift(0)).filter(([d]) => (editing ? d === editing.date : free.includes(d)));
  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" noValidate>
      <div className="slim-scroll min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-6">
        <div className="inline-flex rounded-full bg-soft p-1" role="group" aria-label="Day">
          {days.map(([d, label]) => (
            <button key={d} type="button" onClick={() => { setDate(d); setError(''); }} aria-pressed={date === d} disabled={days.length === 1}
              className={`rounded-full px-4 py-1.5 text-[13px] font-semibold transition ${date === d ? 'bg-surface text-accent shadow-card' : 'text-muted hover:text-ink'}`}>{label}</button>
          ))}
        </div>

        <section>
          <div className="mb-2 flex items-center justify-between gap-3">
            <h3 className="text-[13px] font-semibold">Work done</h3>
          </div>
          <ul className="space-y-3">
            {items.map((i, n) => (
              <li key={i.key} className="rounded-xl border border-line bg-soft/40 p-3">
                <div className="grid gap-2.5 sm:grid-cols-[1fr_9rem_auto] sm:items-center">
                  <input className={field} value={i.title} onChange={(e) => change(i.key, { title: e.target.value })} maxLength={500} placeholder="What did you work on?" aria-label={`Work item ${n + 1}`} />
                  <Select compact value={i.status} onChange={(v) => change(i.key, { status: v })} options={STATUS_OPTIONS} aria-label="Status" />
                  <button type="button" onClick={() => setItems((list) => (list.length > 1 ? list.filter((x) => x.key !== i.key) : [blank()]))} aria-label="Remove item" className="justify-self-end rounded-full px-2.5 py-1 text-[12px] font-semibold text-muted transition hover:bg-red-500/10 hover:text-red-600">Remove</button>
                </div>
              </li>
            ))}
          </ul>
          {items.length < MAX_ITEMS && (
            <button type="button" onClick={() => setItems((list) => [...list, blank()])} className="mt-3 text-[13px] font-semibold text-accent hover:underline">+ Add another item</button>
          )}
        </section>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="u-plan" className="mb-2 block text-[13px] font-semibold">Plan for next working day <span className="font-normal text-muted">(optional)</span></label>
            <textarea id="u-plan" value={plan} onChange={(e) => setPlan(e.target.value)} rows={3} maxLength={2000} className={`${field} resize-none leading-relaxed`} />
          </div>
          <div>
            <label htmlFor="u-blk" className="mb-2 block text-[13px] font-semibold">Blockers or risks <span className="font-normal text-muted">(optional)</span></label>
            <textarea id="u-blk" value={blockers} onChange={(e) => setBlockers(e.target.value)} rows={3} maxLength={2000} placeholder="Managers are notified when you report one" className={`${field} resize-none leading-relaxed`} />
          </div>
        </div>

        {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface px-6 py-4">
        <div>
          {has && (confirmDelete
            ? <span className="flex items-center gap-3 text-[13px]"><button type="button" onClick={remove} disabled={busy} className="font-semibold text-red-600 hover:underline">Yes, delete</button><button type="button" onClick={() => setConfirmDelete(false)} className="text-muted hover:text-ink">Keep</button></span>
            : <button type="button" onClick={() => setConfirmDelete(true)} className="rounded-full px-3 py-1.5 text-[13px] font-semibold text-red-600 transition hover:bg-red-500/10">Delete</button>)}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className="btn-line !py-2.5 text-[13px]">Cancel</button>
          <button type="submit" disabled={busy} className="btn-solid !py-2.5 text-[13px]">{busy ? 'Saving…' : has ? 'Save changes' : 'Submit report'}</button>
        </div>
      </footer>
    </form>
  );
}
