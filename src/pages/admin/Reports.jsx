import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import LoadingSkeleton from '../../components/LoadingSkeleton.jsx';
import Pager, { usePaged } from '../../components/Pager.jsx';
import { getTaskReport } from '../../lib/teamApi.js';

const PERIODS = [[30, 'Last 30 days'], [90, 'Last 90 days'], [0, 'All time']];
const COLUMNS = [['total', 'Tasks'], ['open', 'Open'], ['review', 'In review'], ['approved', 'Approved'], ['onTime', 'On time'], ['late', 'Late'], ['overdue', 'Overdue'], ['sentBack', 'Sent back']];
const ALERT = ['late', 'overdue'];

export default function Reports() {
  const [days, setDays] = useState(30);
  const [people, setPeople] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    setPeople(null);
    setError('');
    getTaskReport(days).then((p) => { if (live) setPeople(p); }).catch((e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [days]);

  const paged = usePaged(people ?? [], 15, String(days));
  const total = (key) => people.reduce((sum, p) => sum + p[key], 0);
  const tone = (key, value) => (value && ALERT.includes(key) ? 'font-semibold text-red-600' : value ? '' : 'text-muted');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl">Reports</h1>
          <p className="mt-1 text-sm text-muted">Tasks given in the chosen period, person by person.</p>
        </div>
        <div className="flex w-full rounded-full border border-line bg-surface p-1 sm:w-auto" role="group" aria-label="Period">
          {PERIODS.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={days === value} onClick={() => setDays(value)}
              className={`flex-1 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-semibold transition ${days === value ? 'bg-accent text-white' : 'text-muted hover:text-accent'}`}>{label}</button>
          ))}
        </div>
      </div>
      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {!people && !error && <LoadingSkeleton />}
      {people && (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {['total', 'approved', 'late', 'overdue'].map((key) => (
              <div key={key} className="rounded-2xl border border-line bg-surface p-4 shadow-card">
                <dt className="text-[13px] text-muted">{COLUMNS.find(([k]) => k === key)[1]}</dt>
                <dd className={`mt-1 font-display text-2xl font-bold ${tone(key, total(key))}`}>{total(key)}</dd>
              </div>
            ))}
          </dl>
          {/* On a phone each person is a card: the table would have to be dragged sideways. */}
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface shadow-card md:hidden">
            {paged.rows.map((p) => (
              <li key={p.id} className="space-y-2 px-4 py-3">
                <div>
                  <Link to={`/tasks/for/${p.id}`} className="block font-semibold text-accent hover:text-accent-dark">{p.name}</Link>
                  <span className="text-[12px] text-muted">{p.role}</span>
                </div>
                <dl className="grid grid-cols-3 gap-2">
                  {COLUMNS.map(([key, label]) => (
                    <div key={key}>
                      <dt className="text-[11px] leading-tight text-muted">{label}</dt>
                      <dd className={`text-[15px] font-semibold tabular-nums ${tone(key, p[key])}`}>{p[key]}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
          <section className="hidden overflow-x-auto rounded-2xl border border-line bg-surface shadow-card md:block">
            <table className="w-full min-w-[44rem] text-[14px]">
              <thead>
                <tr className="border-b border-line text-left text-[12px] uppercase tracking-wide text-muted">
                  <th className="sticky left-0 bg-surface px-4 py-3 font-semibold">Person</th>
                  {COLUMNS.map(([key, label]) => <th key={key} className="px-3 py-3 text-right font-semibold">{label}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {paged.rows.map((p) => (
                  <tr key={p.id}>
                    <td className="sticky left-0 bg-surface px-4 py-3">
                      <Link to={`/tasks/for/${p.id}`} className="block font-semibold text-accent hover:text-accent-dark">{p.name}</Link>
                      <span className="text-[12px] text-muted">{p.role}</span>
                    </td>
                    {COLUMNS.map(([key]) => <td key={key} className={`px-3 py-3 text-right tabular-nums ${tone(key, p[key])}`}>{p[key]}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <Pager {...paged} />
        </>
      )}
    </div>
  );
}
