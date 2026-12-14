import { useEffect, useState } from 'react';
import LoadingSkeleton from '../../components/LoadingSkeleton.jsx';
import { getPaymentBook } from '../../lib/paymentsApi.js';

const dateOf = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const timeOf = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
const rupees = (n) => `₹${n.toLocaleString('en-IN')}`;
const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const stateOf = (p) => (p.paid ? 'paid' : p.refunded ? 'refunded' : 'unpaid');
/** The month a moment falls in, as it is in India: "2026-12". */
const monthOf = (at) => new Date(at + 330 * 60_000).toISOString().slice(0, 7);
const card = 'rounded-2xl border border-line bg-surface shadow-card';

// Money that came in and money that did not are never in one list: each has its own tab and says what it is.
const LISTS = [
  ['paid', 'Received', 'Money that has come in.'],
  ['unpaid', 'Not completed', 'These people opened the payment screen and did not pay. No money was received.'],
  ['refunded', 'Refunded', 'Paid, then given back. Not counted in what was received.'],
];

/** What came in during each of the last six months, from the listed payments. */
function Months({ payments }) {
  const [year, month] = monthOf(Date.now()).split('-').map(Number);
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(year, month - 6 + i, 1));
    return { key: d.toISOString().slice(0, 7), label: d.toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' }), value: 0 };
  });
  for (const p of payments) {
    const hit = p.paid && months.find((m) => m.key === monthOf(Date.parse(p.createdAt)));
    if (hit) hit.value += p.amount;
  }
  const best = Math.max(...months.map((m) => m.value), 1);
  return (
    <section className={`${card} flex flex-col p-5 lg:col-span-3`}>
      <h2 className="text-[13px] font-semibold text-muted">Last 6 months</h2>
      <ul className="mt-6 flex h-32 items-end gap-2 border-b border-line sm:gap-4">
        {months.map((m, i) => (
          <li key={m.key} className="flex h-full flex-1 items-end justify-center" data-tip={`${m.label}\n${rupees(m.value)}`}>
            <span className={`grow-y relative w-full max-w-[24px] rounded-t ${i === 5 ? 'bg-accent' : 'bg-accent/40'}`} style={{ height: `${(m.value / best) * 100}%` }}>
              {m.value > 0 && <span className="absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px] font-semibold tabular-nums">{rupees(m.value)}</span>}
            </span>
            <span className="sr-only">{m.label}: {rupees(m.value)}</span>
          </li>
        ))}
      </ul>
      <div aria-hidden="true" className="mt-2 flex gap-2 sm:gap-4">
        {months.map((m) => <span key={m.key} className="flex-1 text-center text-[12px] text-muted">{m.label}</span>)}
      </div>
    </section>
  );
}

/** What each product has brought in, with its share of the whole. Choosing one narrows the whole page to it. */
function Products({ totals, chosen, onChoose, rank }) {
  const whole = totals.reduce((n, t) => n + t.amount, 0);
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg">By product</h2>
        {chosen
          ? <button type="button" onClick={() => onChoose('')} className="text-[13px] font-semibold text-accent hover:underline">Show all products</button>
          : <p className="text-[12.5px] text-muted">Choose one to see only its payments</p>}
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[...totals].sort((a, b) => b.amount - a.amount).map((t) => {
          const share = whole ? Math.round((t.amount / whole) * 100) : 0;
          return (
            <li key={t.product}>
              <button type="button" aria-pressed={chosen === t.product} onClick={() => onChoose(chosen === t.product ? '' : t.product)}
                className={`${card} h-full w-full p-4 text-left transition hover:border-accent/50 ${chosen === t.product ? '!border-accent ring-1 ring-accent' : ''}`}>
                <span className="flex items-baseline justify-between gap-2"><span className="font-semibold">{t.product}</span><span className="text-[12px] text-muted">{share}% of total</span></span>
                <span className="mt-2 block font-display text-2xl font-bold tabular-nums">{rupees(t.amount)}</span>
                <span aria-hidden="true" className="mt-2 block h-1.5 overflow-hidden rounded-full bg-tint"><span className="block h-full rounded-full bg-accent" style={{ width: `${share}%` }} /></span>
                <span className="mt-2 block text-[12.5px] text-muted">{many(t.count, 'payment')}, {rupees(t.monthAmount)} this month</span>
                {t.product === 'NandiRank' && rank.trainers > 0 && <span className="mt-1 block text-[12.5px] text-muted">Of this, {rupees(rank.trainers)} is the trainers&apos; share</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function List({ rows, list }) {
  const amount = list === 'paid' ? 'text-emerald-700' : 'text-muted';
  const who = (p) => (p.phone ? `${p.email} · ${p.phone}` : p.email);
  const reference = (p) => [p.code, p.paymentId].filter(Boolean);
  return (
    <>
      {/* On a phone each payment is a small card; a table would have to be dragged sideways. */}
      <ul className={`divide-y divide-line md:hidden ${card}`}>
        {rows.map((p) => (
          <li key={p.id} className="space-y-1 px-4 py-3 text-sm">
            <div className="flex items-start justify-between gap-3">
              <span className="min-w-0 break-words font-semibold">{p.name}</span>
              <span className={`shrink-0 font-semibold tabular-nums ${amount}`}>{rupees(p.amount)}</span>
            </div>
            <p className="break-all text-xs text-muted">{who(p)}</p>
            <p className="text-xs text-muted">{p.product}{p.renewal ? ' renewal' : ''} · {dateOf(p.createdAt)}, {timeOf(p.createdAt)}</p>
            {reference(p).length > 0 && <p className="break-all font-mono text-[11px] text-muted">{reference(p).join(' · ')}</p>}
          </li>
        ))}
      </ul>
      <div className={`hidden overflow-x-auto md:block ${card}`}>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-xs text-muted">
            <tr>
              {['Customer', 'Product', 'When', ...(list === 'unpaid' ? [] : ['Reference'])].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}
              <th className="px-4 py-3 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-3"><span className="block font-semibold">{p.name}</span><span className="block text-xs text-muted">{who(p)}</span></td>
                <td className="px-4 py-3">{p.product}{p.renewal && <span className="block text-xs text-muted">renewal</span>}</td>
                <td className="whitespace-nowrap px-4 py-3"><span className="block">{dateOf(p.createdAt)}</span><span className="block text-xs text-muted">{timeOf(p.createdAt)}</span></td>
                {list !== 'unpaid' && <td className="px-4 py-3 font-mono text-xs">{reference(p).map((r) => <span key={r} className="block">{r}</span>)}</td>}
                <td className={`px-4 py-3 text-right font-semibold tabular-nums ${amount}`}>{rupees(p.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** What has come in from everything we sell: the total first, then by month and product, then who paid. */
export default function Payments() {
  const [book, setBook] = useState(null);
  const [error, setError] = useState('');
  const [list, setList] = useState('paid');
  const [product, setProduct] = useState('');

  useEffect(() => { getPaymentBook().then(setBook).catch((err) => setError(err.message)); }, []);

  const mine = (item) => !product || item.product === product;
  const payments = (book?.payments || []).filter(mine);
  const totals = (book?.totals || []).filter(mine);
  const add = (key) => totals.reduce((n, t) => n + t[key], 0);
  const count = (state) => payments.filter((p) => stateOf(p) === state).length;
  // The refunded tab is only there once something has been refunded.
  const lists = LISTS.filter(([key]) => key !== 'refunded' || count('refunded'));
  const [shown, , meaning] = lists.find(([key]) => key === list) || lists[0];
  const rows = payments.filter((p) => stateOf(p) === shown);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl">Payments</h1>
        <p className="mt-1 text-sm text-muted">Money received from everything we sell{product ? `: showing ${product} only` : ''}.</p>
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {!book && !error && <LoadingSkeleton />}

      {book && (
        <>
          {book.nandirank.state !== 'ok' && (
            <p role="alert" className="rounded-xl border border-amber-500/40 bg-amber-400/10 px-4 py-3 text-[13px]">
              NandiRank payments are not included: {book.nandirank.state === 'not-set-up' ? 'it is not connected yet.' : 'it did not answer. Reload to try again.'}
            </p>
          )}

          <div className="grid gap-3 lg:grid-cols-5">
            <section className={`${card} flex flex-col justify-between gap-5 p-5 lg:col-span-2`}>
              <div>
                <h2 className="text-[13px] font-semibold text-muted">Total received</h2>
                <p className="mt-1 font-display text-5xl font-bold text-emerald-700">{rupees(add('amount'))}</p>
                <p className="mt-1 text-[13px] text-muted">{many(add('count'), 'payment')} since the start, before gateway charges</p>
              </div>
              <div className="border-t border-line pt-4">
                <p className="text-[13px] text-muted">Of which this month</p>
                <p className="font-display text-2xl font-bold tabular-nums">{rupees(add('monthAmount'))} <span className="text-[13px] font-normal text-muted">from {many(add('monthCount'), 'payment')}</span></p>
              </div>
            </section>
            <Months payments={payments} />
          </div>

          <Products totals={book.totals} chosen={product} onChoose={setProduct} rank={book.nandirank} />

          <section className="space-y-3">
            <h2 className="text-lg">Payments list</h2>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Which payments">
              {lists.map(([key, label]) => (
                <button key={key} type="button" aria-pressed={shown === key} onClick={() => setList(key)}
                  className={`rounded-full border px-4 py-1.5 text-[13px] font-semibold ${shown === key ? 'border-accent bg-accent text-white' : 'border-line bg-surface text-muted hover:border-accent hover:text-accent'}`}>
                  {label} ({count(key)})
                </button>
              ))}
            </div>
            <p className="text-[13px] text-muted">{meaning}</p>
            {rows.length ? <List rows={rows} list={shown} /> : <div className={`${card} p-10 text-center text-sm text-muted`}>Nothing here yet.</div>}
          </section>
        </>
      )}
    </div>
  );
}
