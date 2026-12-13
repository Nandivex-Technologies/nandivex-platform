import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import PolicyTerms, { readPolicyTerms, writePolicyTerms } from '../components/PolicyTerms.jsx';
import { useToast } from '../components/Toast.jsx';
import { getTerms, resetTerms, saveTerms } from '../lib/documentsApi.js';
import { isSuperAdmin, useSession } from '../lib/session.jsx';

export default function DocumentTerms() {
  const { user } = useSession();
  const toast = useToast();
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const allowed = isSuperAdmin(user) || Boolean(user.isHr);

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    getTerms()
      .then((policy) => { if (active) { setSaved(policy); setDraft(readPolicyTerms(policy.terms)); } })
      .catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [allowed]);

  if (!allowed) return <Navigate to="/documents" replace />;

  const text = writePolicyTerms(draft);
  const dirty = saved && text !== saved.terms;
  const tooLong = text.length > 6000;

  async function publish(event) {
    event.preventDefault();
    if (!dirty || !text || busy || tooLong) return;
    setBusy(true);
    setError('');
    try {
      const policy = await (text === saved.builtIn ? resetTerms() : saveTerms(text));
      setSaved(policy);
      setDraft(readPolicyTerms(policy.terms));
      toast.success('Company terms saved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl">Company terms and conditions</h1>
        <p className="mt-1 text-sm text-muted">Set the starting terms for every new offer and appointment letter.</p>
      </header>
      {!saved && error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 p-4 text-sm text-red-600">{error}</p>}
      {!saved && !error && <LoadingSkeleton />}
      {saved && (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_17rem]">
          <form onSubmit={publish} className="rounded-2xl border border-line bg-surface shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-4 sm:px-8">
              <h2 className="text-base">Default terms</h2>
              {dirty && <span role="status" className="text-xs font-semibold text-amber-700">Unsaved changes</span>}
            </div>
            <div className="space-y-4 p-6 sm:p-8">
              <PolicyTerms value={draft} onChange={setDraft} disabled={busy} label="Company policy terms" />
              {tooLong && <p role="alert" className="text-sm text-red-600">Keep the terms under 6,000 characters.</p>}
              {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-6 py-5 sm:px-8">
              <button type="button" disabled={busy || text === saved.builtIn} onClick={() => setDraft(readPolicyTerms(saved.builtIn))} className="btn-line">Restore built-in terms</button>
              <button type="submit" disabled={busy || !dirty || !text || tooLong} className="btn-solid">{busy ? 'Saving…' : 'Save company terms'}</button>
            </div>
          </form>

          <aside className="rounded-2xl border border-line bg-surface p-5 shadow-card">
            <h2 className="text-sm">Letter fields you can reuse</h2>
            <dl className="mt-3 space-y-3 text-xs text-muted">
              <div><dt><code className="rounded bg-tint px-1.5 py-1 font-semibold text-accent">{'{{probation}}'}</code></dt><dd className="mt-1.5">The probation period from the draft.</dd></div>
              <div><dt><code className="rounded bg-tint px-1.5 py-1 font-semibold text-accent">{'{{noticePeriod}}'}</code></dt><dd className="mt-1.5">The notice period from the draft.</dd></div>
            </dl>
          </aside>
        </div>
      )}
    </div>
  );
}
