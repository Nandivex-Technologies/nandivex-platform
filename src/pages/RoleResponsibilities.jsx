import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import PolicyTerms, { readPolicyTerms, writePolicyParagraphs } from '../components/PolicyTerms.jsx';
import { roleNameOk } from '../components/RoleSelect.jsx';
import Select from '../components/Select.jsx';
import { useToast } from '../components/Toast.jsx';
import { listRoleResponsibilities, responsibilityRoleKey, saveRoleResponsibilities } from '../lib/documentsApi.js';
import { isSuperAdmin, useSession } from '../lib/session.jsx';

const OTHER = '__other__';

export default function RoleResponsibilities() {
  const { user } = useSession();
  const toast = useToast();
  const allowed = isSuperAdmin(user) || Boolean(user.isHr);
  const [roles, setRoles] = useState(null);
  const [selected, setSelected] = useState('');
  const [other, setOther] = useState('');
  const [edits, setEdits] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    listRoleResponsibilities().then((result) => { if (active) setRoles(result); })
      .catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [allowed]);

  if (!allowed) return <Navigate to="/documents" replace />;

  const role = selected === OTHER ? other.trim() : selected;
  const key = responsibilityRoleKey(role);
  const existing = roles?.find((entry) => responsibilityRoleKey(entry.role) === key);
  const saved = existing?.responsibilities ?? '';
  const draft = Object.hasOwn(edits, key) ? edits[key] : readPolicyTerms(saved);
  const responsibilities = writePolicyParagraphs(draft);
  const dirty = responsibilities !== saved;
  const tooLong = responsibilities.length > 2000;
  const canSave = !busy && dirty && !tooLong && roleNameOk(role);

  async function save(event) {
    event.preventDefault();
    if (!canSave) return;
    setBusy(true);
    setError('');
    try {
      const result = await saveRoleResponsibilities(role, responsibilities);
      setRoles((prior) => [...prior.filter((entry) => responsibilityRoleKey(entry.role) !== key), result]
        .sort((a, b) => a.role.localeCompare(b.role)));
      setEdits((prior) => {
        const next = { ...prior };
        delete next[key];
        return next;
      });
      setSelected(result.role);
      setOther('');
      toast.success('Role responsibilities saved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl">Role responsibilities</h1>
        <p className="mt-1 text-sm text-muted">Set the duties that appear in new offer and appointment letters for each role.</p>
      </header>
      {!roles && !error && <LoadingSkeleton />}
      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {roles && (
        <form onSubmit={save} className="rounded-2xl border border-line bg-surface shadow-card">
          <div className="space-y-5 p-6 sm:p-8">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="responsibility-role" className="mb-1.5 block text-sm font-semibold">Role</label>
                <Select id="responsibility-role" value={selected} onChange={(next) => { setSelected(next); setError(''); }} disabled={busy}
                  options={[...roles.map(({ role: value }) => ({ value, label: value })), { value: OTHER, label: 'Add a role preset…' }]} placeholder="Choose a role" />
              </div>
              {selected === OTHER && (
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold">Role name</span>
                  <input value={other} onChange={(event) => setOther(event.target.value)} maxLength={40} disabled={busy} className="field" />
                </label>
              )}
            </div>
            {role && (
              <PolicyTerms label="Responsibilities" itemLabel="responsibility" pluralLabel="responsibilities" value={draft}
                onChange={(value) => setEdits((prior) => ({ ...prior, [key]: value }))} disabled={busy} />
            )}
            {tooLong && <p role="alert" className="text-sm text-red-600">Keep responsibilities under 2,000 characters.</p>}
          </div>
          <div className="flex justify-end border-t border-line px-6 py-5 sm:px-8">
            <button type="submit" disabled={!canSave} className="btn-solid">{busy ? 'Saving…' : 'Save responsibilities'}</button>
          </div>
        </form>
      )}
    </div>
  );
}
