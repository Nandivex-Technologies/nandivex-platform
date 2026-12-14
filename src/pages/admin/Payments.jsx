import { useEffect, useState } from 'react';
import LoadingSkeleton from '../../components/LoadingSkeleton.jsx';
import { getPaymentBook } from '../../lib/paymentsApi.js';

const dateOf = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const timeOf = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();

const STATUS = [['all', 'All'], ['paid', 'Paid'], ['unpaid', 'Not paid'], ['refunded', 'Refunded']];
const rupees = (n) => `₹${n.toLocaleString('en-IN')}`;
const stateOf = (p) => (p.paid ? 'paid' : p.refunded ? 'refunded' : 'unpaid');
const BADGE = {
  paid: ['Paid', 'bg-emerald-500/15 text-emerald-700'],
  unpaid: ['Not paid', 'bg-amber-400/25 text-amber-800'],
  refunded: ['Refunded', 'bg-red-500/10 text-red-600'],
};
const tile = 'rounded-2xl border border-line bg-surface p-5 shadow-card';

/** What has come in, and who paid and who did not, for every product in one list. */
export default function Payments() {
  const [book, setBook] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('all');
  const [product, setProduct] = useState('all');

  useEffect(() => { getPaymentBook().then(setBook).catch((err) => setError(err.message)); }, []);

  const payments = book?.payments;
  const rank = book?.nandirank;
  const products = [...new Set([...(payments || []).map((p) => p.product), ...(book?.totals || []).map((t) => t.product)])];
  const inProduct = (payments || []).filter((p) => product === 'all' || p.product === product);
  const rows = status === 'all' ? inProduct : inProduct.filter((p) => stateOf(p) === status);
  const unpaid = inProduct.filter((p) => stateOf(p) === 'unpaid').length;
  const totals = (book?.totals || []).filter((t) => product === 'all' || t.product === product);
  const add = (key) => totals.reduce((n, t) => n + t[key], 0);
  const pill = (on) => `rounded-full border px-4 py-1.5 text-[13px] font-semibold ${on ? 'border-accent bg-accent text-white' : 'border-line bg-surface text-muted hover:border-accent hover:text-accent'}`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl">Payments</h1>
        <p className="mt-1 text-sm text-muted">What has come in from everything we sell, and who did not finish paying.</p>
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {!payments && !error && <LoadingSkeleton />}

      {payments && (
        <>
          {rank.state !== 'ok' && (
            <p role="alert" className="rounded-xl border border-amber-500/40 bg-amber-400/10 px-4 py-3 text-[13px]">
              NandiRank payments are not included: {rank.state === 'not-set-up' ? 'it is not connected yet.' : 'it did not answer. Reload to try again.'}
            </p>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className={tile}><p className="text-xs text-muted">Received in total</p><p className="mt-1 font-display text-2xl font-bold text-emerald-700">{rupees(add('amount'))}</p><p className="text-xs text-muted">{add('count')} payments, before gateway charges</p></div>
            <div className={tile}><p className="text-xs text-muted">This month</p><p className="mt-1 font-display text-2xl font-bold">{rupees(add('monthAmount'))}</p><p className="text-xs text-muted">{add('monthCount')} payments</p></div>
            <div className={tile}><p className="text-xs text-muted">Not paid</p><p className="mt-1 font-display text-2xl font-bold text-amber-700">{unpaid}</p><p className="text-xs text-muted">Opened the checkout, did not finish</p></div>
          </div>

          {product === 'all' && totals.length > 1 && (
            <ul className="divide-y divide-line rounded-2xl border border-line bg-surface shadow-card">
              {totals.map((t) => (
                <li key={t.product} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                  <span className="font-semibold">{t.product}</span>
                  <span className="text-muted">{rupees(t.amount)} in total, {rupees(t.monthAmount)} this month</span>
                </li>
              ))}
            </ul>
          )}

          {rank.state === 'ok' && (product === 'all' || product === 'NandiRank') && (
            <p className="text-[13px] text-muted">NandiRank&apos;s money includes the trainers&apos; share: {rupees(rank.trainers)} is theirs and {rupees(rank.company)} is NandiVex&apos;s.</p>
          )}

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Status">
              {STATUS.map(([k, l]) => <button key={k} type="button" onClick={() => setStatus(k)} className={pill(status === k)}>{l}</button>)}
            </div>
            {products.length > 1 && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Product">
                {['all', ...products].map((k) => <button key={k} type="button" onClick={() => setProduct(k)} className={pill(product === k)}>{k === 'all' ? 'All products' : k}</button>)}
              </div>
            )}
          </div>

          {rows.length === 0 ? (
            <div className="rounded-2xl border border-line bg-surface p-10 text-center shadow-card"><p className="font-display text-lg font-bold">No payments here yet</p></div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-card">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="border-b border-line bg-soft/40 text-xs text-muted">
                  <tr>
                    {['Customer', 'Product', 'Amount', 'Status', 'Code or receipt', 'When'].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.id} className={`border-b border-line last:border-0 ${stateOf(p) === 'unpaid' ? 'bg-amber-400/10' : ''}`}>
                      <td className="px-4 py-3"><span className="block font-semibold">{p.name}</span><span className="block text-xs text-muted">{p.email}{p.phone ? ` · ${p.phone}` : ''}</span></td>
                      <td className="px-4 py-3">{p.product}</td>
                      <td className="px-4 py-3 font-semibold">₹{p.amount}{p.renewal && <span className="ml-1.5 text-xs font-normal text-muted">renewal</span>}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${BADGE[stateOf(p)][1]}`}>{BADGE[stateOf(p)][0]}</span>
                        {p.paymentId && <span className="mt-1 block font-mono text-[11px] text-muted">{p.paymentId}</span>}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">{p.code || <span className="text-muted">-</span>}</td>
                      <td className="px-4 py-3"><span className="block whitespace-nowrap">{dateOf(p.createdAt)}</span><span className="block whitespace-nowrap text-xs text-muted">{timeOf(p.createdAt)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
