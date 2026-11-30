import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import LoadingSkeleton from '../../components/LoadingSkeleton.jsx';
import { listAllLogins } from '../../lib/employeesApi.js';
import { deviceName, fmtWhen } from '../../lib/loginUtils.js';

const tabs = [['all', 'All'], ['ok', 'Signed in'], ['failed', 'Failed']];

/** Everyone's recent sign-ins (employees and admins), newest first. */
export default function LoginHistory() {
  const [logins, setLogins] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');

  useEffect(() => { listAllLogins().then(setLogins).catch((err) => setError(err.message)); }, []);

  const q = query.trim().toLowerCase();
  const shown = (logins || []).filter((l) => {
    if (filter === 'ok' && !l.success) return false;
    if (filter === 'failed' && l.success) return false;
    if (!q) return true;
    return [l.user?.name, l.user?.email, l.user?.role, l.ip].some((v) => v && v.toLowerCase().includes(q));
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl">Login history</h1>
        <p className="mt-1 text-[14px] text-muted">The latest 200 sign-in attempts by employees and admins.</p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-2" role="tablist">
          {tabs.map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={filter === key} onClick={() => setFilter(key)}
              className={`rounded-full border px-4 py-1.5 text-[13px] font-semibold transition ${filter === key ? 'border-accent bg-tint text-accent-dark' : 'border-line bg-surface text-muted hover:text-accent'}`}>
              {label}
            </button>
          ))}
        </div>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, email, role or IP" aria-label="Search logins" className="field sm:max-w-xs" />
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {!logins && !error && <LoadingSkeleton variant="detail" count={2} />}

      {logins && (
        <section className="rounded-2xl border border-line bg-surface shadow-card">
          {shown.length === 0 ? (
            <p className="p-6 text-[13px] text-muted sm:p-8">{logins.length === 0 ? 'No sign-ins recorded yet.' : 'Nothing matches.'}</p>
          ) : (
            <ul className="divide-y divide-line">
              {shown.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-6 py-3.5 sm:px-8">
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-semibold">
                      {l.user ? <Link to={`/admin/employees/${l.user.id}`} className="hover:text-accent">{l.user.name}</Link> : 'Removed account'}
                      {l.user && <span className="ml-2 text-[12px] font-normal text-muted">{l.user.role}</span>}
                    </p>
                    <p className="text-[13px] text-muted">{fmtWhen(l.at)} · {deviceName(l.userAgent)}{l.ip ? ` · ${l.ip}` : ''}</p>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${l.success ? 'bg-tint text-accent-dark' : 'bg-red-500/10 text-red-600'}`}>{l.success ? 'Signed in' : 'Failed attempt'}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
