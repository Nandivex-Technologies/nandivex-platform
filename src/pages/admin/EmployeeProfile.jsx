import { canHaveTasks, roleLabel } from '../../data/roles.js';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import Dialog from '../../components/admin/Dialog.jsx';
import { useToast } from '../../components/Toast.jsx';
import Avatar from '../../components/Avatar.jsx';
import EmployeeIdField from '../../components/EmployeeIdField.jsx';
import LoadingSkeleton from '../../components/LoadingSkeleton.jsx';
import DatePicker from '../../components/DatePicker.jsx';
import RoleSelect, { roleNameOk } from '../../components/RoleSelect.jsx';
import { accessLabel, getEmployeeProfile, listLogins, resendEmployeeInvite, resetPassword, revealSecret, setEmployeeAccess, updateEmployee, updateEmployment } from '../../lib/employeesApi.js';
import { TasksCard } from '../../components/tasks/PersonTasks.jsx';
import { listTasks } from '../../lib/tasksApi.js';
import { isSuperAdmin, useSession } from '../../lib/session.jsx';
import { deviceName, fmtWhen } from '../../lib/loginUtils.js';

const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtDob = (ymd) => (ymd ? new Date(`${ymd}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : '');

function Card({ title, children }) {
  return (
    <section className="rounded-2xl border border-line bg-surface shadow-card">
      <h2 className="border-b border-line px-6 py-4 text-base sm:px-8">{title}</h2>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-5 p-6 sm:grid-cols-2 sm:p-8">{children}</dl>
    </section>
  );
}

function Item({ label, value, wide = false, mono = false }) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className={`mt-1 break-words text-[15px] font-medium ${mono ? 'font-mono' : ''}`}>{value || <span className="text-muted">Not added</span>}</dd>
    </div>
  );
}

/** A PAN or account number: masked until a manager chooses to show it. Showing it is recorded on the server. */
function Secret({ label, saved, last4, load }) {
  const { user } = useSession();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function show() {
    setBusy(true);
    setError('');
    try { setValue(await load()); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  if (!saved) return <Item label={label} value="" />;
  return (
    <div>
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="mt-1 flex items-center gap-3">
        <span className="break-all font-mono text-[15px] font-medium">{value || `••••••${last4}`}</span>
        {isSuperAdmin(user) && (value
          ? <button type="button" onClick={() => setValue('')} className="text-[13px] font-semibold text-muted hover:text-accent">Hide</button>
          : <button type="button" onClick={show} disabled={busy} className="text-[13px] font-semibold text-accent hover:text-accent-dark disabled:opacity-60">{busy ? 'Loading…' : 'Show'}</button>)}
      </dd>
      {error && <p className="mt-1 text-[13px] text-red-500">{error}</p>}
    </div>
  );
}

const iconProps = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
const KeyIcon = () => <svg {...iconProps}><circle cx="8" cy="15" r="4" /><path d="M10.8 12.2 20 3M16 7l3 3M14 9l2 2" /></svg>;

const addressText = (a) => {
  // The country alone is not an address.
  if (![a.line1, a.line2, a.city, a.state, a.pincode].some((x) => x && x.trim())) return '';
  return [a.line1, a.line2, [a.city, a.state].filter(Boolean).join(', '), [a.pincode, a.country].filter(Boolean).join(' ')].filter((x) => x && x.trim()).join('\n');
};

const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Name, email and role are set by an admin. The employee cannot change them, so this is the only place they are edited. */
function AccountCard({ id, p, onSaved }) {
  const { user: me, setUser } = useSession();
  const toast = useToast();
  const [v, setV] = useState({ name: p.fullName, email: p.email, role: p.role });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const dirty = v.name !== p.fullName || v.email !== p.email || v.role !== p.role;
  const set = (k) => (val) => { setV((x) => ({ ...x, [k]: val })); setErrors((x) => ({ ...x, [k]: undefined })); };

  async function save(e) {
    e.preventDefault();
    const found = {};
    if (v.name.trim().length < 2) found.name = 'Enter the full name.';
    if (!emailRe.test(v.email.trim())) found.email = 'Enter a valid email address.';
    if (!v.role.trim()) found.role = 'Choose a role.';
    else if (!roleNameOk(v.role)) found.role = 'Role name: 2 to 40 characters, letters and numbers only.';
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const updated = await updateEmployee(id, v);
      if (me?.id === id) setUser(updated);
      onSaved(updated);
      toast.success('Account details saved');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  const input = (k) => `field ${errors[k] ? 'field-error' : ''}`;
  return (
    <section className="rounded-2xl border border-line bg-surface shadow-card">
      <h2 className="border-b border-line px-6 py-4 text-base sm:px-8">Account</h2>
      <form onSubmit={save} noValidate className="grid grid-cols-1 gap-5 p-6 sm:grid-cols-2 sm:p-8">
        <div>
          <label htmlFor="acc-name" className="mb-1.5 block text-sm font-semibold">Full name</label>
          <input id="acc-name" value={v.name} onChange={(e) => set('name')(e.target.value)} autoComplete="off" aria-invalid={!!errors.name} className={input('name')} />
          {errors.name && <p className="mt-1.5 text-[13px] text-red-500">{errors.name}</p>}
        </div>
        <div>
          <label htmlFor="acc-email" className="mb-1.5 block text-sm font-semibold">Email</label>
          <input id="acc-email" type="email" value={v.email} onChange={(e) => set('email')(e.target.value)} autoComplete="off" aria-invalid={!!errors.email} className={input('email')} />
          {errors.email && <p className="mt-1.5 text-[13px] text-red-500">{errors.email}</p>}
        </div>
        <div>
          <label htmlFor="acc-role" className="mb-1.5 block text-sm font-semibold">Portal role</label>
          <RoleSelect id="acc-role" value={v.role} onChange={set('role')} invalid={!!errors.role} />
          {errors.role && <p className="mt-1.5 text-[13px] text-red-500">{errors.role}</p>}
        </div>
        <EmployeeIdField value={p.employeeId} />
        <div className="flex items-center gap-4 sm:col-span-2 sm:justify-end">
          {dirty && !busy && (
            <button type="button" onClick={() => { setV({ name: p.fullName, email: p.email, role: p.role }); setErrors({}); }} className="text-[13px] font-semibold leading-none text-muted transition hover:text-accent">Discard</button>
          )}
          <button type="submit" disabled={!dirty || busy} className="btn-solid !px-5 !py-2.5 text-[13px]">{busy ? 'Saving…' : 'Save changes'}</button>
        </div>
      </form>
    </section>
  );
}

function EmploymentCard({ id, person, editable, onSaved }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [joiningDate, setJoiningDate] = useState(person.joiningDate);
  if (!editable) return (
    <Card title="Team details">
      <Item label="Designation" value={person.designation} />
      <Item label="Reporting contact" value={person.reportingContact} />
      <Item label="Joining date" value={fmtDob(person.joiningDate)} />
    </Card>
  );

  async function save(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const details = { designation: values.designation.trim(), reportingContact: values.reportingContact.trim(), joiningDate };
    setBusy(true);
    try {
      await updateEmployment(id, { ...details, joiningDate: details.joiningDate || null });
      onSaved(details);
      toast.success('Team details saved.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-line bg-surface shadow-card">
      <h2 className="border-b border-line px-6 py-4 text-base sm:px-8">Team details</h2>
      <form onSubmit={save} className="grid gap-5 p-6 sm:grid-cols-2 sm:p-8">
        <label className="space-y-1.5 text-sm font-semibold">
          <span>Designation</span>
          <input name="designation" defaultValue={person.designation} maxLength={100} className="field" />
        </label>
        <label className="space-y-1.5 text-sm font-semibold">
          <span>Reporting contact</span>
          <input name="reportingContact" defaultValue={person.reportingContact} maxLength={100} className="field" />
        </label>
        <div>
          <label htmlFor="employee-joining-date" className="mb-1.5 block text-sm font-semibold">Joining date</label>
          <DatePicker id="employee-joining-date" value={joiningDate} onChange={setJoiningDate} max="2100-12-31" />
        </div>
        <div className="flex items-end justify-end">
          <button type="submit" disabled={busy} className="btn-solid">{busy ? 'Saving…' : 'Save team details'}</button>
        </div>
      </form>
    </section>
  );
}

/** Recent sign-ins (and failed attempts) for this person. */
function LoginHistoryCard({ id }) {
  const [logins, setLogins] = useState(null);
  useEffect(() => {
    let active = true;
    setLogins(null);
    listLogins(id).then((l) => { if (active) setLogins(l); }).catch(() => { if (active) setLogins([]); });
    return () => { active = false; };
  }, [id]);

  return (
    <section className="rounded-2xl border border-line bg-surface shadow-card">
      <h2 className="border-b border-line px-6 py-4 text-base sm:px-8">Login history</h2>
      {!logins && <p className="p-6 text-[13px] text-muted sm:p-8">Loading…</p>}
      {logins && logins.length === 0 && <p className="p-6 text-[13px] text-muted sm:p-8">No sign-ins recorded yet.</p>}
      {logins && logins.length > 0 && (
        <ul className="max-h-96 divide-y divide-line overflow-y-auto">
          {logins.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-6 py-3 sm:px-8">
              <div className="min-w-0">
                <p className="text-[14px] font-medium">{fmtWhen(l.at)}</p>
                <p className="text-[13px] text-muted">{deviceName(l.userAgent)}{l.ip ? ` · ${l.ip}` : ''}</p>
              </div>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${l.success ? 'bg-tint text-accent-dark' : 'bg-red-500/10 text-red-600'}`}>{l.success ? 'Signed in' : 'Failed attempt'}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function EmployeeProfile() {
  const { id } = useParams();
  const { user: me } = useSession();
  const [p, setP] = useState(null);
  const [error, setError] = useState('');
  const [tasks, setTasks] = useState(null);
  const [changingAccess, setChangingAccess] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issued, setIssued] = useState(null); // { password, emailSent } after a reset
  const toast = useToast();

  useEffect(() => {
    let active = true;
    setP(null);
    setError('');
    getEmployeeProfile(id)
      .then((profile) => { if (active) setP({ ...profile, employeeId: profile.employeeId ?? '' }); })
      .catch((err) => { if (active) setError(err.message); });
    setTasks(null);
    listTasks().then((all) => setTasks(all.filter((t) => t.assignee.id === id))).catch(() => setTasks([]));
    return () => { active = false; };
  }, [id]);

  const closeAccess = useCallback(() => setChangingAccess(false), []);
  const isMe = me?.id === id;
  const boss = isSuperAdmin(me);

  async function onResend() {
    setBusy(true);
    try {
      setIssued(await resetPassword(id));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function onInvite() {
    setBusy(true);
    try {
      await resendEmployeeInvite(id);
      setP(await getEmployeeProfile(id));
      toast.success('Portal invitation sent.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function onAccess() {
    const active = p.status === 'deactivated';
    setBusy(true);
    try {
      await setEmployeeAccess(id, active);
      setP(await getEmployeeProfile(id));
      toast.success(active ? 'Portal access restored.' : 'Portal access deactivated.');
      closeAccess();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  const current = p ? addressText(p.currentAddress) : '';
  const permanent = p ? addressText(p.permanentAddress) : '';

  return (
    <>
      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {!p && !error && <LoadingSkeleton variant="detail" count={2} />}

      {p && (
        <div className="space-y-6">
          <section className="flex flex-col gap-6 rounded-2xl border border-line bg-surface p-6 shadow-card sm:flex-row sm:items-center sm:p-8">
            <Avatar
              user={{ name: p.fullName, photoVersion: p.photoVersion }} path={`/employees/${id}/photo`}
              className="grid h-24 w-24 flex-none place-items-center overflow-hidden rounded-full bg-accent font-display text-3xl font-bold text-white"
            />
            <div className="min-w-0">
              <h1 className="truncate text-2xl sm:text-3xl">{p.fullName}</h1>
              <p className="mt-1 select-all font-mono text-sm text-muted [overflow-wrap:anywhere]">{p.employeeId}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-tint px-3 py-1 text-xs font-semibold text-accent-dark">{roleLabel(p.role)}</span>
                <span className="rounded-full bg-soft px-3 py-1 text-xs font-semibold text-muted">{accessLabel[p.status]}</span>
                <span className="text-xs text-muted">Member since {fmtDate(p.createdAt)}</span>
              </div>
            </div>
          </section>

          {tasks && canHaveTasks(p.role) && <TasksCard tasks={tasks} personId={id} canAssign={p.status !== 'deactivated'} />}

          {boss && <AccountCard key={`${p.fullName}|${p.email}|${p.role}`} id={id} p={p} onSaved={(u) => setP((x) => ({ ...x, fullName: u.name, email: u.email, role: u.role, status: u.status }))} />}
          <EmploymentCard key={id} id={id} person={p} editable={boss} onSaved={(details) => setP((x) => ({ ...x, ...details }))} />

          <Card title="Personal">
            <Item label="Date of birth" value={fmtDob(p.dateOfBirth)} />
            <Item label="Mobile number" value={p.phone} />
            <Item label="Gender" value={p.gender} />
            <Item label="Blood group" value={p.bloodGroup} />
          </Card>

          <Card title="Address">
            <Item label="Current address" value={current && <span className="whitespace-pre-line">{current}</span>} />
            <Item label="Permanent address" value={permanent && <span className="whitespace-pre-line">{permanent}</span>} />
          </Card>

          <Card title="Bank details">
            <Item label="Account holder name" value={p.bank.holder} />
            <Item label="Bank name" value={p.bank.name} />
            <Secret label="Account number" saved={p.bank.accountSaved} last4={p.bank.accountLast4} load={() => revealSecret(id, 'bankAccount')} />
            <Item label="IFSC code" value={p.bank.ifsc} mono />
            <Item label="Branch" value={p.bank.branch} />
          </Card>

          {boss && <LoginHistoryCard id={id} />}

          {boss && <section className="rounded-2xl border border-line bg-surface shadow-card">
            <h2 className="border-b border-line px-6 py-4 text-base sm:px-8">Actions</h2>
            <div className="flex flex-col gap-3 p-6 sm:flex-row sm:flex-wrap sm:items-center sm:p-8">
              {!isMe && p.status !== 'deactivated' && (p.inviteRequired
                ? <button type="button" onClick={onInvite} disabled={busy} className="btn-line">{p.status === 'invite-needed' ? 'Send invitation' : 'Resend invitation'}</button>
                : <button type="button" onClick={onResend} disabled={busy} className="btn-line"><KeyIcon /> New password</button>)}
              {!isMe && (
                <button type="button" onClick={() => setChangingAccess(true)} disabled={busy} className={p.status === 'deactivated' ? 'btn-line' : 'btn border-red-500/40 bg-surface text-red-600 hover:border-red-600 hover:bg-red-500/5'}>
                  {p.status === 'deactivated' ? 'Restore access' : 'Deactivate access'}
                </button>
              )}
              {isMe && <p className="text-[13px] text-muted">Manage your own password from your profile.</p>}
            </div>
          </section>}
        </div>
      )}

      {issued && p && (
        <Dialog title="New password" description={issued.emailSent ? `It was also emailed to ${p.email}.` : `The email to ${p.email} could not be sent, so pass this password on yourself.`} onClose={() => setIssued(null)}>
          <p className="select-all break-all rounded-xl bg-soft px-4 py-3 text-center font-mono text-lg font-semibold tracking-wide">{issued.password}</p>
          <p className="mt-3 text-[13px] text-muted">This is shown only once. Close this window and it cannot be seen again.</p>
          <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => setIssued(null)} className="btn-line">Close</button>
            <button type="button" onClick={() => navigator.clipboard?.writeText(issued.password).then(() => toast.success('Password copied')).catch(() => toast.error('Could not copy. Select the password and copy it.'))} className="btn-solid">Copy password</button>
          </div>
        </Dialog>
      )}

      {changingAccess && p && (
        <Dialog title={p.status === 'deactivated' ? 'Restore portal access?' : 'Deactivate portal access?'} description={p.status === 'deactivated' ? `${p.fullName} can sign in again with their existing credentials or a fresh invitation.` : `${p.fullName} will be signed out. Their profile, tasks, files and letters will be kept.`} onClose={closeAccess}>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button type="button" onClick={closeAccess} className="btn-line">Cancel</button>
            <button type="button" onClick={onAccess} disabled={busy} className={p.status === 'deactivated' ? 'btn-solid' : 'btn border-red-600 bg-red-600 text-white hover:bg-red-700'}>{p.status === 'deactivated' ? 'Restore access' : 'Deactivate access'}</button>
          </div>
        </Dialog>
      )}

    </>
  );
}
