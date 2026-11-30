import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Avatar from '../../components/Avatar.jsx';
import LoadingSkeleton from '../../components/LoadingSkeleton.jsx';
import { listLoginSummary, listLogins } from '../../lib/employeesApi.js';
import { deviceName, fmtWhen } from '../../lib/loginUtils.js';

const tabs = [['all', 'All'], ['failed', 'With failed attempts']];

/** The sign-ins of one person, loaded when their row is opened. */
function Sessions({ id }) {
  const [logins, setLogins] = useState(null);
  useEffect(() => {
    let active = true;
    listLogins(id).then((l) => { if (active) setLogins(l); }).catch(() => { if (active) setLogins([]); });
    return () => { active = false; };
  }, [id]);

  if (!logins) return <p className="px-6 py-4 text-[13px] text-muted sm:px-8">Loading…</p>;
  if (logins.length === 0) return <p className="px-6 py-4 text-[13px] text-muted sm:px-8">No sign-ins recorded yet.</p>;
  return (
    <ul className="max-h-80 divide-y divide-line overflow-y-auto border-t border-line bg-soft/40">
      {logins.map((l) => (
        <li key={l.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-6 py-2.5 sm:px-8">
          <p className="text-[13px]"><span className="font-medium">{fmtWhen(l.at)}</span> <span className="text-muted">· {deviceName(l.userAgent)}{l.ip ? ` · ${l.ip}` : ''}</span></p>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${l.success ? 'bg-tint text-accent-dark' : 'bg-red-500/10 text-red-600'}`}>{l.success ? 'Signed in' : 'Failed attempt'}</span>
        </li>
      ))}
    </ul>
  );
}

/** Sign-in history grouped by employee: totals per person, and each person's sign-ins when opened. */
export default function LoginHistory() {
  const [people, setPeople] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState(null);

  useEffect(() => { listLoginSummary().then(setPeople).catch((err) => setError(err.message)); }, []);

  const q = query.trim().toLowerCase();
  const shown = (people || []).filter((p) => {
    if (filter === 'failed' && !p.failed) return false;
    return !q || [p.name, p.email, p.role].some((v) => v && v.toLowerCase().includes(q));
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl">Login history</h1>
        <p className="mt-1 text-[14px] text-muted">Every employee and admin, with when they last signed in. Open a person to see all their sign-ins.</p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2" role="tablist">
          {tabs.map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={filter === key} onClick={() => setFilter(key)}
              className={`rounded-full border px-4 py-1.5 text-[13px] font-semibold transition ${filter === key ? 'border-accent bg-tint text-accent-dark' : 'border-line bg-surface text-muted hover:text-accent'}`}>
              {label}
            </button>
          ))}
        </div>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, email or role" aria-label="Search employees" className="field sm:max-w-xs" />
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {!people && !error && <LoadingSkeleton variant="detail" count={2} />}

      {people && (
        <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          {shown.length === 0 ? (
            <p className="p-6 text-[13px] text-muted sm:p-8">Nothing matches.</p>
          ) : (
            <ul className="divide-y divide-line">
              {shown.map((p) => {
                const open = openId === p.id;
                return (
                  <li key={p.id}>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-6 py-3.5 sm:px-8">
                      <button type="button" onClick={() => setOpenId(open ? null : p.id)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                        <Avatar user={{ name: p.name }} className="grid h-10 w-10 flex-none place-items-center overflow-hidden rounded-full bg-accent text-sm font-bold text-white" />
                        <span className="min-w-0">
                          <span className="block truncate text-[14px] font-semibold">{p.name} <span className="ml-1 text-[12px] font-normal text-muted">{p.role}</span></span>
                          <span className="block text-[13px] text-muted">{p.lastLoginAt ? `Last signed in ${fmtWhen(p.lastLoginAt)}` : 'Never signed in'}</span>
                        </span>
                      </button>
                      <div className="flex items-center gap-2">
                        {p.signIns > 0 && <span className="rounded-full bg-tint px-2.5 py-0.5 text-xs font-semibold text-accent-dark">{p.signIns} sign-in{p.signIns === 1 ? '' : 's'}</span>}
                        {p.failed > 0 && <span className="rounded-full bg-red-500/10 px-2.5 py-0.5 text-xs font-semibold text-red-600">{p.failed} failed</span>}
                        <Link to={`/admin/employees/${p.id}`} className="ml-1 text-[13px] font-semibold text-accent hover:text-accent-dark">Profile</Link>
                      </div>
                    </div>
                    {open && <Sessions id={p.id} />}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
