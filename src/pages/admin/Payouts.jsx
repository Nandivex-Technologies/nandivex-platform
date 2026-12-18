import { useEffect, useState } from 'react';
import Dialog from '../../components/admin/Dialog.jsx';
import LoadingSkeleton from '../../components/LoadingSkeleton.jsx';
import Pager, { usePaged } from '../../components/Pager.jsx';
import { getPayoutBook, getStatement, payRequest, payTrainer, rejectRequest, verifyTrainer } from '../../lib/paymentsApi.js';

const rupees = (paise) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
const dateOf = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const card = 'rounded-2xl border border-line bg-surface shadow-card';
const primary = 'rounded-full bg-accent px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-50';
const quiet = 'rounded-full border border-line px-4 py-2 text-[13px] font-semibold hover:border-accent hover:text-accent';
const field = 'mt-1.5 w-full rounded-xl border border-line bg-surface px-3 py-2.5 font-normal';
const TABS = [['pay', 'To pay'], ['history', 'History'], ['earnings', 'Trainer earnings']];
const BADGE = { PAID: 'bg-emerald-500/10 text-emerald-700', REQUESTED: 'bg-amber-400/15 text-amber-700', REJECTED: 'bg-red-500/10 text-red-600' };
const titled = (text) => text.charAt(0) + text.slice(1).toLowerCase();

/** Recording a payout: the money is sent by UPI or bank outside the portal, then its reference is entered here. */
function Pay({ row, onClose, onDone }) {
  const amount = row.request ? row.request.amountPaise : row.balances.payablePaise;
  const [utr, setUtr] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (row.request) await payRequest(row.request.id, { utr: utr.trim() });
      else await payTrainer({ examinerId: row.examinerId, amountPaise: amount, utr: utr.trim() });
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return (
    <Dialog title={`Record ${rupees(amount)} paid`} description={`Send the money to ${row.name} first, at ${row.destination}. Then enter the UPI or bank reference.`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-semibold">Payment reference (UTR)
          <input autoFocus required value={utr} onChange={(e) => setUtr(e.target.value)} className={field} />
        </label>
        {error && <p role="alert" className="text-[13px] text-red-600">{error}</p>}
        <button type="submit" disabled={busy || !utr.trim()} className={primary}>{busy ? 'Saving…' : 'Mark as paid'}</button>
      </form>
    </Dialog>
  );
}

function Reject({ row, onClose, onDone }) {
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    try {
      await rejectRequest(row.request.id, note.trim());
      onDone();
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <Dialog title="Reject this request" description={`${row.name} asked for ${rupees(row.request.amountPaise)}. The money stays owed to them.`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-semibold">Reason
          <input autoFocus required minLength={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className={field} />
        </label>
        {error && <p role="alert" className="text-[13px] text-red-600">{error}</p>}
        <button type="submit" disabled={note.trim().length < 3} className={primary}>Reject request</button>
      </form>
    </Dialog>
  );
}

const Empty = ({ title, text }) => (
  <div className={`stagger-in ${card} px-6 py-12 text-center`}>
    <span aria-hidden="true" className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-tint text-accent">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
    </span>
    <p className="mt-3 font-semibold">{title}</p>
    <p className="mt-1 text-sm text-muted">{text}</p>
  </div>
);

function Who({ name, email }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span aria-hidden="true" className="grid h-10 w-10 flex-none place-items-center rounded-full bg-tint text-[13px] font-bold text-accent">{name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}</span>
      <span className="min-w-0 text-left"><span className="block truncate font-semibold">{name}</span><span className="block truncate text-xs text-muted">{email}</span></span>
    </span>
  );
}

const Figure = ({ label, children, strong }) => (
  <span className="block text-right"><span className="block text-[11px] text-muted">{label}</span><span className={`block tabular-nums ${strong ? 'font-display text-lg font-bold' : 'font-semibold'}`}>{children}</span></span>
);

/** One trainer waiting for money: where it goes, how much, and the one thing to do next. */
function ToPay({ row, index, onVerify, onPay, onReject }) {
  const next = !row.destination ? 'Waiting for the trainer to add UPI or bank details'
    : !row.detailsVerified ? 'Check these details, then verify them' : 'Send the money, then record the reference';
  return (
    <li style={{ '--i': index }} className={`stagger-in ${card} p-4 transition hover:-translate-y-0.5 hover:shadow-lift`}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Who name={row.name} email={row.email} />
        <div className="flex items-center gap-8">
          {row.request && <Figure label={`Requested ${dateOf(row.request.requestedAt)}`}>{rupees(row.request.amountPaise)}</Figure>}
          <Figure label="Payable now" strong>{rupees(row.balances.payablePaise)}</Figure>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
        <div className="text-[13px]">
          <p className="font-semibold">{row.destination || 'No payout details'}
            {row.destination && <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-semibold ${row.detailsVerified ? BADGE.PAID : BADGE.REQUESTED}`}>{row.detailsVerified ? 'Verified' : 'Not verified'}</span>}
          </p>
          <p className="text-muted">{next}</p>
        </div>
        <div className="flex gap-2">
          {row.request && <button type="button" className={quiet} onClick={onReject}>Reject</button>}
          {row.destination && !row.detailsVerified && <button type="button" className={primary} onClick={onVerify}>Verify details</button>}
          {row.detailsVerified && <button type="button" className={primary} onClick={onPay}>Record payment</button>}
        </div>
      </div>
    </li>
  );
}

/** A trainer's share, drawn as one bar: paid, ready to pay, and still waiting for results. */
function Earning({ trainer: t, index }) {
  const waiting = Math.max(0, t.shareEarnedPaise - t.paidOutPaise - t.payableNowPaise);
  const width = (paise) => `${t.shareEarnedPaise ? (paise / t.shareEarnedPaise) * 100 : 0}%`;
  return (
    <li style={{ '--i': index }} className="stagger-in px-4 py-4 transition hover:bg-soft">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Who name={t.name} email={t.email} />
        <div className="flex flex-wrap items-center gap-8">
          <Figure label="Students paid in">{rupees(t.collectedPaise)}</Figure>
          <Figure label="Paid">{rupees(t.paidOutPaise)}</Figure>
          <Figure label="Ready">{rupees(t.payableNowPaise)}</Figure>
          <Figure label="Their share" strong>{rupees(t.shareEarnedPaise)}</Figure>
        </div>
      </div>
      <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-tint" role="img" aria-label={`${rupees(t.paidOutPaise)} paid, ${rupees(t.payableNowPaise)} ready to pay, ${rupees(waiting)} waiting for results`}>
        <span className="grow-x bg-emerald-500" style={{ width: width(t.paidOutPaise) }} />
        <span className="grow-x bg-accent" style={{ width: width(t.payableNowPaise) }} />
        <span className="grow-x bg-amber-400" style={{ width: width(waiting) }} />
      </div>
    </li>
  );
}

export default function Payouts() {
  const [book, setBook] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('pay');
  const [paying, setPaying] = useState(null);
  const [rejecting, setRejecting] = useState(null);

  const load = () => getPayoutBook().then((data) => { setBook(data); setError(''); }).catch((err) => setError(err.message));
  useEffect(() => { load(); }, []);
  const done = () => { setPaying(null); setRejecting(null); load(); };

  async function statement(p) {
    try {
      const { filename, body } = await getStatement(p.id);
      const url = URL.createObjectURL(new Blob([body], { type: 'text/csv;charset=utf-8' }));
      const link = Object.assign(document.createElement('a'), { href: url, download: filename });
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  }

  async function verify(row) {
    try {
      await verifyTrainer(row.examinerId);
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
  const trainers = book?.trainers || [];
  const toPay = usePaged(book?.payable || []);
  const past = usePaged(book?.history || []);
  const earners = usePaged(trainers);
  const earned = sum(trainers, 'shareEarnedPaise');
  const paid = sum(trainers, 'paidOutPaise');
  const ready = sum(trainers, 'payableNowPaise');
  const figures = [
    ["Trainers' share", earned, 'Earned from student fees', 'bg-muted'],
    ['Paid', paid, 'Already sent to trainers', 'bg-emerald-500'],
    ['Ready to pay', ready, 'Results published', 'bg-accent'],
    ['Waiting', Math.max(0, earned - paid - ready), 'Until results are published', 'bg-amber-400'],
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl">Payouts</h1>
        <p className="mt-1 text-sm text-muted">What NandiRank trainers are owed, and what has been paid to them.</p>
      </div>
      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {!book && !error && <LoadingSkeleton />}
      {book && !book.balanced && <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-[13px] font-semibold text-red-600">NandiRank's ledger does not add up to zero. Stop payouts and check the books.</p>}

      {book && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {figures.map(([label, paise, note, dot], i) => (
              <section key={label} style={{ '--i': i }} className={`stagger-in ${card} p-5 transition hover:-translate-y-0.5 hover:shadow-lift`}>
                <h2 className="flex items-center gap-2 text-[13px] font-semibold text-muted"><span aria-hidden="true" className={`h-2 w-2 rounded-full ${dot}`} />{label}</h2>
                <p className="mt-1 font-display text-2xl font-bold tabular-nums">{rupees(paise)}</p>
                <p className="mt-1 text-xs text-muted">{note}</p>
              </section>
            ))}
          </div>

          <div className="flex gap-6 border-b border-line" role="tablist">
            {TABS.map(([key, label]) => {
              const count = { pay: book.payable.length, history: book.history.length, earnings: trainers.length }[key];
              return (
                <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
                  className={`-mb-px border-b-2 pb-2.5 text-sm font-semibold ${tab === key ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-accent'}`}>
                  {label} <span className="ml-1 rounded-full bg-tint px-2 py-0.5 text-xs">{count}</span>
                </button>
              );
            })}
          </div>

          <div key={tab}>
            {tab === 'pay' && (book.payable.length ? (
              <ul className="space-y-3">
                {toPay.rows.map((row, i) => <ToPay key={row.examinerId} row={row} index={i} onVerify={() => verify(row)} onPay={() => setPaying(row)} onReject={() => setRejecting(row)} />)}
              </ul>
            ) : <Empty title="All settled" text="Nobody is waiting to be paid." />)}

            {tab === 'history' && (book.history.length ? (
              <ul className={`divide-y divide-line overflow-hidden ${card}`}>
                {past.rows.map((p, i) => (
                  <li key={p.id} style={{ '--i': i }} className="stagger-in flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 transition hover:bg-soft">
                    <Who name={p.examinerName} email={p.examinerEmail} />
                    <div className="flex flex-wrap items-center gap-6 text-sm">
                      <span className="text-right"><span className="block text-muted">{dateOf(p.paidAt || p.requestedAt)}</span><span className="block font-mono text-xs">{p.utr || p.note}</span></span>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${BADGE[p.status]}`}>{titled(p.status)}</span>
                      <span className="min-w-[90px] text-right font-display text-lg font-bold tabular-nums">{rupees(p.amountPaise)}</span>
                      {p.status === 'PAID' ? <button type="button" className={quiet} onClick={() => statement(p)}>Statement</button> : <span className="w-[98px]" />}
                    </div>
                  </li>
                ))}
              </ul>
            ) : <Empty title="No payouts yet" text="Payments you record will be listed here." />)}

            {tab === 'earnings' && (trainers.length ? (
              <ul className={`divide-y divide-line overflow-hidden ${card}`}>
                {earners.rows.map((t, i) => <Earning key={t.examinerId} trainer={t} index={i} />)}
              </ul>
            ) : <Empty title="No trainers yet" text="Trainer earnings will be listed here." />)}
            <div className="mt-3"><Pager {...{ pay: toPay, history: past, earnings: earners }[tab]} /></div>
          </div>
        </>
      )}

      {paying && <Pay row={paying} onClose={() => setPaying(null)} onDone={done} />}
      {rejecting && <Reject row={rejecting} onClose={() => setRejecting(null)} onDone={done} />}
    </div>
  );
}
