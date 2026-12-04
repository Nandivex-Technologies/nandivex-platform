import { useEffect, useState } from 'react';
import LoadingSkeleton from '../../components/LoadingSkeleton.jsx';
import { getPayments } from '../../lib/paymentsApi.js';

const dateOf = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const timeOf = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();

const STATUS = [['all', 'All'], ['paid', 'Paid'], ['unpaid', 'Not paid']];

/** Who paid and who did not, for every product sold from this platform, in one list. */
export default function Payments() {
  const [payments, setPayments] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('all');
  const [product, setProduct] = useState('all');

  useEffect(() => { getPayments().then(setPayments).catch((err) => setError(err.message)); }, []);

  const products = [...new Set((payments || []).map((p) => p.product))];
  const inProduct = (payments || []).filter((p) => product === 'all' || p.product === product);
  const paidList = inProduct.filter((p) => p.paid);
  const unpaidList = inProduct.filter((p) => !p.paid);
  const total = paidList.reduce((n, p) => n + p.amount, 0);
  const rows = status === 'paid' ? paidList : status === 'unpaid' ? unpaidList : inProduct;
  const pill = (on) => `rounded-full border px-4 py-1.5 text-[13px] font-semibold ${on ? 'border-accent bg-accent text-white' : 'border-line bg-surface text-muted hover:border-accent hover:text-accent'}`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl">Payments</h1>
        <p className="mt-1 text-sm text-muted">Who paid and who did not, for every product we sell from this platform.</p>
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {!payments && !error && <LoadingSkeleton />}

      {payments && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-line bg-surface p-5 shadow-card"><p className="text-xs text-muted">Paid</p><p className="mt-1 font-display text-2xl font-bold text-emerald-700">{paidList.length}</p><p className="text-xs text-muted">₹{total.toLocaleString('en-IN')} received</p></div>
            <div className="rounded-2xl border border-line bg-surface p-5 shadow-card"><p className="text-xs text-muted">Not paid</p><p className="mt-1 font-display text-2xl font-bold text-amber-700">{unpaidList.length}</p><p className="text-xs text-muted">Opened the checkout, did not finish</p></div>
            <div className="rounded-2xl border border-line bg-surface p-5 shadow-card"><p className="text-xs text-muted">All attempts</p><p className="mt-1 font-display text-2xl font-bold">{inProduct.length}</p></div>
          </div>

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
                    {['Customer', 'Product', 'Amount', 'Status', 'Code', 'When'].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.id} className={`border-b border-line last:border-0 ${p.paid ? '' : 'bg-amber-400/10'}`}>
                      <td className="px-4 py-3"><span className="block font-semibold">{p.name}</span><span className="block text-xs text-muted">{p.email}{p.phone ? ` · ${p.phone}` : ''}</span></td>
                      <td className="px-4 py-3">{p.product}</td>
                      <td className="px-4 py-3 font-semibold">₹{p.amount}{p.renewal && <span className="ml-1.5 text-xs font-normal text-muted">renewal</span>}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${p.paid ? 'bg-emerald-500/15 text-emerald-700' : 'bg-amber-400/25 text-amber-800'}`}>{p.paid ? 'Paid' : 'Not paid'}</span>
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
