import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import { useToast } from '../components/Toast.jsx';
import { getTerms, resetTerms, saveTerms } from '../lib/documentsApi.js';
import { isSuperAdmin, useSession } from '../lib/session.jsx';

const toItems = (terms) => terms.split('\n').map((l) => l.replace(/^•\s*/, '').trim()).filter(Boolean);
const toText = (items) => items.map((t) => `• ${t.trim()}`).join('\n');

/** The terms and conditions every new HR letter starts from. A letter keeps its own copy, so changing these never touches a draft or a letter already sent. */
export default function DocumentTerms() {
  const { user } = useSession();
  const toast = useToast();
  const [state, setState] = useState(null); // { terms, custom, builtIn }
  const [items, setItems] = useState([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const allowed = isSuperAdmin(user) || Boolean(user.isHr);

  const load = (t) => { setState(t); setItems(toItems(t.terms)); setDraft(''); };
  useEffect(() => {
    if (!allowed) return;
    getTerms().then(load).catch((e) => toast.error(e.message));
  }, [allowed]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!allowed) return <Navigate to="/documents" replace />;

  const add = () => {
    const t = draft.trim().replace(/\s*\n\s*/g, ' ');
    if (!t) return;
    setItems((all) => [...all, t]);
    setDraft('');
  };
  const current = items.map((t) => t.trim()).filter(Boolean);
  // A term typed in the box but not added yet is saved too.
  const pending = draft.trim().replace(/\s*\n\s*/g, ' ');
  const finalItems = pending ? [...current, pending] : current;
  const dirty = state && toText(finalItems) !== state.terms;

  async function run(action, done) {
    setBusy(true);
    try { load(await action()); toast.success(done); } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl">Default terms and conditions</h1>
          <p className="mt-1 text-sm text-muted">New letters start with these terms. Whoever writes a letter can still change the terms for that one person; that never changes what is saved here, and letters already written keep their own terms.</p>
        </div>
        <Link to="/documents" className="btn-line">Back to HR letters</Link>
      </div>
      {!state ? <LoadingSkeleton /> : (
        <section className="space-y-5 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-8">
          <div>
            <h2 className="text-sm font-semibold">Terms and conditions</h2>
            <p className="mt-1 text-[13px] text-muted">Each term is one point in the letter. You can use {'{{probation}}'} and {'{{noticePeriod}}'}; they are filled in for each person. {state.custom ? 'These are your saved terms.' : 'These are the built-in terms.'}</p>
          </div>

          {items.length > 0 && (
            <ol className="space-y-3">
              {items.map((t, i) => (
                <li key={i} className="flex items-start gap-3 rounded-xl border border-line p-3">
                  <span className="mt-2 grid h-6 w-6 flex-none place-items-center rounded-full bg-tint text-xs font-semibold text-accent">{i + 1}</span>
                  <textarea value={t} aria-label={`Term ${i + 1}`} rows={Math.max(2, Math.ceil(t.length / 60) + 1)} maxLength={1000}
                    onChange={(e) => setItems((all) => all.map((x, j) => (j === i ? e.target.value : x)))} className="field min-w-0 flex-1 resize-y leading-relaxed" />
                  <button type="button" onClick={() => setItems((all) => all.filter((_, j) => j !== i))} className="mt-1.5 flex-none rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-red-600 transition hover:bg-red-500/10">Remove</button>
                </li>
              ))}
            </ol>
          )}

          <div className="rounded-xl border border-dashed border-line p-3">
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold">Add a term</span>
              <textarea value={draft} rows={2} maxLength={1000} placeholder="Write one term, then press Add" onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); add(); } }} className="field resize-y leading-relaxed" />
            </label>
            <div className="mt-2.5 flex items-center justify-between gap-3">
              <p className="text-[13px] text-muted">Press Enter to add it to the list.</p>
              <button type="button" disabled={!draft.trim()} onClick={add} className="btn-line">Add term</button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
            <button type="button" disabled={busy || !state.custom} onClick={() => run(resetTerms, 'Back to the built-in terms.')} className="btn-line">Use built-in terms</button>
            <div className="flex gap-3">
              <Link to="/documents" className="btn-line">Cancel</Link>
              <button type="button" disabled={busy || !dirty || finalItems.length === 0} onClick={() => run(() => saveTerms(toText(finalItems)), 'Default terms saved.')} className="btn-solid">{busy ? 'Saving…' : 'Save terms'}</button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
