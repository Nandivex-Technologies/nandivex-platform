import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import DatePicker from '../../components/DatePicker.jsx';
import RoleSelect, { roleNameOk } from '../../components/RoleSelect.jsx';
import { createEmployee } from '../../lib/employeesApi.js';

export default function AddEmployee() {
  const navigate = useNavigate();
  const [role, setRole] = useState('');
  const [joiningDate, setJoiningDate] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (!roleNameOk(role)) {
      setError('Choose or enter a valid portal role.');
      return;
    }
    const details = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      const { emailSent } = await createEmployee({ ...details, role, joiningDate: joiningDate || null });
      navigate('/admin', {
        state: { toast: emailSent ? 'Portal invitation sent.' : 'Account saved. The invitation email failed. Retry it from this profile.', ok: emailSent },
      });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border border-line bg-surface shadow-card">
      <div className="space-y-5 p-6 sm:p-8">
        <p className="text-sm text-muted">The invite lets this person set their own password. Offer and appointment letters are handled from <Link to="/documents" className="font-semibold text-accent hover:underline">HR Letters</Link>.</p>
        <div className="grid gap-5 sm:grid-cols-2">
          <label className="space-y-1.5 text-sm font-semibold">
            <span>Full name</span>
            <input required name="name" autoComplete="name" maxLength={100} minLength={2} className="field" />
          </label>
          <label className="space-y-1.5 text-sm font-semibold">
            <span>Email</span>
            <input required name="email" type="email" autoComplete="email" className="field" />
          </label>
          <div>
            <label htmlFor="invite-role" className="mb-1.5 block text-sm font-semibold">Portal role</label>
            <RoleSelect id="invite-role" value={role} onChange={setRole} />
          </div>
          <label className="space-y-1.5 text-sm font-semibold">
            <span>Designation (optional)</span>
            <input name="designation" maxLength={100} className="field" />
          </label>
          <label className="space-y-1.5 text-sm font-semibold">
            <span>Reporting contact (optional)</span>
            <input name="reportingContact" maxLength={100} className="field" />
          </label>
          <div>
            <label htmlFor="invite-joining-date" className="mb-1.5 block text-sm font-semibold">Joining date (optional)</label>
            <DatePicker id="invite-joining-date" value={joiningDate} onChange={setJoiningDate} max="2100-12-31" />
          </div>
        </div>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      </div>
      <div className="flex flex-col-reverse gap-3 border-t border-line px-6 py-5 sm:flex-row sm:justify-end sm:px-8">
        <Link to="/admin" className="btn-line">Cancel</Link>
        <button type="submit" disabled={busy} className="btn-solid">{busy ? 'Sending…' : 'Send portal invitation'}</button>
      </div>
    </form>
  );
}
