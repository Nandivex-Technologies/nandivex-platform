import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Select from '../../components/Select.jsx';
import { roleLabel } from '../../data/roles.js';
import { createEmployee } from '../../lib/employeesApi.js';
import { listJoiners } from '../../lib/documentsApi.js';

const LETTER = { offer: 'offer letter', appointment: 'appointment letter' };
const longDay = (ymd) => new Date(`${ymd}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

/** Adding someone is a confirmation: their name, email and role were filled in with their joining letters. */
export default function AddEmployee() {
  const navigate = useNavigate();
  const [joiners, setJoiners] = useState(null);
  const [picked, setPicked] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { listJoiners().then(setJoiners).catch((e) => { setJoiners([]); setError(e.message); }); }, []);

  const joiner = joiners?.find((j) => j.email === picked);
  const none = joiners?.length === 0;
  const blocked = !joiner ? '' : !joiner.role ? 'No role is chosen yet. Edit the offer letter and choose one.'
    : joiner.missing.length ? `The ${joiner.missing.map((k) => LETTER[k]).join(' and ')} is not prepared yet.` : joiner.problem;
  const rows = joiner && [
    ['Full name', joiner.name], ['Email', joiner.email], ['Role', joiner.role ? roleLabel(joiner.role) : '—'],
    ['Joining date', joiner.joiningDate ? longDay(joiner.joiningDate) : '—'],
    ['Letters', joiner.kinds.map((k) => LETTER[k]).join(', ')],
  ];

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      const { employee } = await createEmployee({ name: joiner.name, email: joiner.email, role: joiner.role });
      navigate('/admin', { state: { toast: `Account created. Offer letter and login details emailed to ${employee.email}.` } });
    } catch (err) {
      setError(err.message || 'Could not create the account. Try again.');
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-line bg-surface shadow-card">
      <div className="space-y-5 p-6 sm:p-8">
        {!joiners && <p className="text-sm text-muted">Loading…</p>}
        {none && !error && (
          <div className="py-6 text-center">
            <p className="font-display text-lg font-bold">No one available</p>
            <p className="mt-1 text-sm text-muted">The letters come first. HR prepares them, or the Founder for HR and admin roles, in <Link to="/documents" className="font-semibold text-accent hover:underline">Documents</Link>.</p>
          </div>
        )}
        {joiners && !none && (
          <div>
            <span className="mb-1.5 block text-sm font-semibold">Person with letters ready</span>
            <Select
              value={picked} onChange={(v) => { setPicked(v); setError(''); }} aria-label="Person with letters ready" placeholder="Choose the person"
              options={joiners.map((j) => ({ value: j.email, label: `${j.name} (${j.email})` }))}
            />
          </div>
        )}
        {rows && (
          <dl className="grid gap-4 rounded-xl border border-line p-4 sm:grid-cols-2">
            {rows.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-[13px] text-muted">{label}</dt><dd className="break-words text-sm font-semibold">{value}</dd></div>)}
          </dl>
        )}
        {joiner && !blocked && <p className="text-[13px] text-muted">A password is generated and emailed to them with the offer letter.</p>}
        {(blocked || error) && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{blocked || error}</p>}
      </div>
      <div className="flex flex-col-reverse gap-3 border-t border-line px-6 py-5 sm:flex-row sm:justify-end sm:px-8">
        <Link to="/admin" className="btn-line">Cancel</Link>
        {!none && <button type="button" onClick={confirm} disabled={busy || !joiner || Boolean(blocked)} className="btn-solid">{busy ? 'Adding…' : 'Add employee'}</button>}
      </div>
    </section>
  );
}
