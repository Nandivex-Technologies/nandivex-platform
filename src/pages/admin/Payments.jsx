import { useEffect, useRef, useState } from 'react';
import LoadingSkeleton from '../../components/LoadingSkeleton.jsx';
import Dialog from '../../components/admin/Dialog.jsx';
import Pager, { usePaged } from '../../components/Pager.jsx';
import { getExams, getPayers, getSummary, getTransactions, refundPayment } from '../../lib/paymentsApi.js';

/* Laid out the way an accountant reads it: choose a period, see one statement (collected, less refunds, less
   trainers' share, leaves NandiVex's share), then the same money by product and month, by exam, and payment by payment.
   Every figure on the page comes from the same sales list, so the tables always add up to the statement. */

const rupees = (paise) => `${paise < 0 ? '−' : ''}₹${(Math.abs(paise) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
const dateOf = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
/** The month a moment falls in, as it is in India: "2026-12". */
const monthOf = (iso) => new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(0, 7);
const monthName = (month) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const card = 'rounded-2xl border border-line bg-surface shadow-card';
const PRODUCTS = ['Nandi', 'Vasuki', 'NandiRank'];
const TYPES = [['', 'All exams'], ['live', 'NandiVex live'], ['on-demand', 'NandiVex on-demand'], ['trainer', 'Trainer']];
const STATUS = [['paid', 'Received'], ['refunded', 'Refunded'], ['unpaid', 'Not completed']];

/** One-click periods beside the two month calendars. The financial year starts in April. */
function presets(thisMonth) {
  const [year, month] = thisMonth.split('-').map(Number);
  const last = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
  return {
    month: { text: 'This month', from: thisMonth, to: thisMonth },
    lastMonth: { text: 'Last month', from: last, to: last },
    year: { text: 'This financial year', from: `${month >= 4 ? year : year - 1}-04`, to: thisMonth },
    all: { text: 'All time', from: '', to: '' },
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FIRST_MONTH = '2024-01';

/** A calendar of months: step through the years and pick one. Values are "2026-12", or '' for no limit. */
function MonthPicker({ label, value, min, max, placeholder, onChange }) {
  const wrap = useRef(null);
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(0);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!wrap.current?.contains(e.target)) setOpen(false); };
    const escape = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', escape); };
  }, [open]);
  const step = (by, text, off) => (
    <button type="button" onClick={() => setYear(year + by)} disabled={off} aria-label={`${by < 0 ? 'Previous' : 'Next'} year`} className="grid h-8 w-8 place-items-center rounded-full border border-line text-muted enabled:hover:border-accent enabled:hover:text-accent disabled:opacity-40">{text}</button>
  );
  return (
    <div ref={wrap} className="relative">
      <span className="block text-xs font-semibold text-muted">{label}</span>
      <button type="button" aria-label={`${label} month: ${value ? monthName(value) : placeholder}`} aria-haspopup="dialog" aria-expanded={open}
        onClick={() => { setYear(Number((value || max).slice(0, 4))); setOpen(!open); }}
        className={`field mt-1 flex w-44 items-center justify-between gap-3 text-left text-sm ${open ? '!border-accent !ring-4 !ring-accent/15' : ''}`}>
        <span className={value ? '' : 'text-muted'}>{value ? `${MONTHS[Number(value.slice(5)) - 1]} ${value.slice(0, 4)}` : placeholder}</span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none text-muted"><rect x="3.5" y="5" width="17" height="15.5" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>
      </button>
      {open && (
        <div role="dialog" aria-label={`Choose the ${label.toLowerCase()} month`} className="select-pop absolute left-0 top-full z-40 mt-2 w-64 rounded-2xl border border-line bg-surface p-3 shadow-lift">
          <div className="mb-3 flex items-center justify-between">
            {step(-1, '‹', year <= Number(min.slice(0, 4)))}
            <span className="font-semibold tabular-nums">{year}</span>
            {step(1, '›', year >= Number(max.slice(0, 4)))}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {MONTHS.map((name, i) => {
              const month = `${year}-${String(i + 1).padStart(2, '0')}`;
              return (
                <button key={name} type="button" disabled={month < min || month > max} aria-pressed={month === value} onClick={() => { onChange(month); setOpen(false); }}
                  className={`rounded-xl py-2 text-sm ${month === value ? 'bg-accent font-semibold text-white' : 'enabled:hover:bg-tint enabled:hover:text-accent disabled:text-muted/40'}`}>
                  {name}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

const addUp = (rows) => {
  const t = { count: 0, collected: 0, refunded: 0, trainers: 0 };
  for (const r of rows) {
    t.count += r.count;
    t.collected += r.collected;
    t.refunded += r.refunded;
    t.trainers += r.trainers;
  }
  return { ...t, net: t.collected - t.refunded, ours: t.collected - t.refunded - t.trainers };
};

/** Downloads rows as a CSV file. A leading = + - @ is quoted so a spreadsheet never runs it as a formula. */
function download(name, rows) {
  const cell = (v) => {
    const text = String(v ?? '');
    return `"${(/^[=+\-@]/.test(text) && typeof v !== 'number' ? `'${text}` : text).replaceAll('"', '""')}"`;
  };
  const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\n')], { type: 'text/csv' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: `${name}.csv` });
  link.click();
  URL.revokeObjectURL(url);
}

const Export = ({ onClick, disabled }) => (
  <button type="button" onClick={onClick} disabled={disabled} className="rounded-full border border-line bg-surface px-4 py-1.5 text-[13px] font-semibold hover:border-accent hover:text-accent disabled:opacity-40">Download CSV</button>
);

function Choice({ label, options, value, onChange }) {
  return (
    <div className="flex flex-wrap gap-1 rounded-full border border-line bg-surface p-1" role="group" aria-label={label}>
      {options.map(([key, text]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}
          className={`rounded-full px-3.5 py-1 text-[13px] font-semibold ${value === key ? 'bg-accent text-white' : 'text-muted hover:text-accent'}`}>
          {text}
        </button>
      ))}
    </div>
  );
}

/** A table of money: text columns on the left, amounts right-aligned, totals in the last row. */
function Table({ heads, textColumns = 1, children, foot }) {
  return (
    <div className={`overflow-x-auto ${card}`}>
      <table className="w-full text-sm">
        <thead className="border-b border-line text-xs text-muted">
          <tr>{heads.map((h, i) => <th key={h} scope="col" className={`whitespace-nowrap px-4 py-3 font-semibold ${i < textColumns ? 'text-left' : 'text-right'}`}>{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
        {foot && <tfoot className="border-t-2 border-line font-bold">{foot}</tfoot>}
      </table>
    </div>
  );
}
const Num = ({ children, strong }) => <td className={`whitespace-nowrap px-4 py-2.5 text-right tabular-nums ${strong ? 'font-semibold' : ''}`}>{children}</td>;
const Text = ({ children }) => <td className="px-4 py-2.5 text-left">{children}</td>;
const Empty = ({ text }) => <div className={`${card} p-10 text-center text-sm text-muted`}>{text}</div>;
/* Only NandiRank has trainers and refunds. For the apps alone those columns would always be zero, so they are left out. */
const moneyCells = (t, full) => <><Num>{t.count}</Num><Num>{rupees(t.collected)}</Num>{full && <><Num>{rupees(t.refunded)}</Num><Num>{rupees(t.trainers)}</Num><Num strong>{rupees(t.ours)}</Num></>}</>;
const moneyHeads = (full) => ['Sales', 'Collected', ...(full ? ['Refunds', "Trainers' share", "NandiVex's share"] : [])];
const csvMoney = (t, full = true) => [t.count, t.collected / 100, ...(full ? [t.refunded / 100, t.trainers / 100, t.ours / 100] : [])];

/** The period in figures: what came in, what goes back out of it, and what is ours. */
function Statement({ total, full }) {
  const sold = `${total.count} ${total.count === 1 ? 'sale' : 'sales'}`;
  const figures = [
    ['Collected', total.collected, sold],
    ...(full ? [
      ['Refunds', total.refunded, 'Returned to customers'],
      ["Trainers' share", total.trainers, 'Belongs to trainers'],
      ["NandiVex's share", total.ours, 'Collected, less the two before'],
    ] : []),
  ];
  return (
    <section className="space-y-2" aria-label="Statement for the period">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {figures.map(([label, paise, note], i) => {
          const ours = i === figures.length - 1;
          return (
            <div key={label} style={{ '--i': i }} className={`stagger-in ${card} p-5 transition hover:-translate-y-0.5 hover:shadow-lift ${ours ? '!border-emerald-600/40' : ''}`}>
              <h2 className="text-[13px] font-semibold text-muted">{label}</h2>
              <p className={`mt-1 whitespace-nowrap font-display text-2xl font-bold tabular-nums ${ours ? 'text-emerald-700' : ''}`}>{rupees(paise)}</p>
              <p className="mt-1 text-xs text-muted">{note}</p>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-muted">Before gateway charges, taxes and expenses.</p>
    </section>
  );
}

function Summary({ sales, products, label, full }) {
  const months = [...new Set(sales.map((s) => s.month))].sort().reverse();
  const byProduct = products.map((p) => [p, addUp(sales.filter((s) => s.product === p))]);
  const byMonth = months.map((m) => [m, addUp(sales.filter((s) => s.month === m))]);
  const total = addUp(sales);
  const foot = <tr><Text>Total</Text>{moneyCells(total, full)}</tr>;
  const save = (name, first, rows) => download(`${name}-${label}`, [[first, ...moneyHeads(full)], ...rows.map(([key, t]) => [key, ...csvMoney(t, full)]), ['Total', ...csvMoney(total, full)]]);
  if (!sales.length) return <Empty text="No sales in this period." />;
  return (
    <div className="space-y-6">
      {/* With one product chosen this would only repeat the statement. */}
      {products.length > 1 && (
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-3"><h2 className="text-base">By product</h2><Export onClick={() => save('by-product', 'Product', byProduct)} /></div>
          <Table heads={['Product', ...moneyHeads(full)]} foot={foot}>
            {byProduct.map(([p, t]) => <tr key={p}><Text>{p}</Text>{moneyCells(t, full)}</tr>)}
          </Table>
        </section>
      )}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-3"><h2 className="text-base">By month</h2><Export onClick={() => save('by-month', 'Month', byMonth)} /></div>
        <Table heads={['Month', ...moneyHeads(full)]} foot={foot}>
          {byMonth.map(([m, t]) => <tr key={m}><Text>{monthName(m)}</Text>{moneyCells(t, full)}</tr>)}
        </Table>
      </section>
    </div>
  );
}

/** NandiRank exam by exam; opening one shows who paid. */
function Exams({ from, to, label }) {
  const [type, setType] = useState('');
  const [open, setOpen] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setData(null);
    getExams({ from, to })
      .then((answer) => { if (live) { setData(answer); setError(''); } })
      .catch((err) => { if (live) setError(err.message); });
    return () => { live = false; };
  }, [from, to]);

  const rows = (data || []).filter((e) => !type || e.group === type).map((e) => ({ exam: e, total: addUp([e]) }));
  const total = addUp(rows.map((r) => r.exam));
  const paged = usePaged(rows);
  const typeName = (g) => TYPES.find(([key]) => key === g)?.[1];
  const runBy = (exam) => exam.trainer?.name || 'NandiVex';
  const csv = () => download(`by-exam-${label}`, [
    ['Exam', 'Code', 'Type', 'Run by', 'Students', 'Collected', 'Refunds', "Trainer's share", "NandiVex's share"],
    ...rows.map((r) => [r.exam.title, r.exam.code, typeName(r.exam.group), runBy(r.exam), r.exam.students, ...csvMoney(r.total).slice(1)]),
  ]);
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Choice label="Exam type" options={TYPES} value={type} onChange={(value) => { setType(value); paged.onPage(1); }} />
        <Export onClick={csv} disabled={!rows.length} />
      </div>
      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {!data && !error && <LoadingSkeleton />}
      {data && (!rows.length ? <Empty text="No exam sales in this period." /> : (
        <div className={`overflow-x-auto ${card}`}>
          <div className="min-w-[720px]">
            <div className={`${EXAM_GRID} border-b border-line px-5 py-3 text-xs font-semibold text-muted`}>
              <span>Exam</span><span className="text-right">Students</span><span className="text-right">Collected</span><span className="text-right">Trainer's share</span><span className="text-right">NandiVex's share</span><span />
            </div>
            <ul className="divide-y divide-line">
              {paged.rows.map((r, i) => (
                <ExamRow key={r.exam.id} index={i} row={r} from={from} to={to} type={typeName(r.exam.group)} by={runBy(r.exam)} open={open === r.exam.id} onToggle={() => setOpen(open === r.exam.id ? '' : r.exam.id)} />
              ))}
            </ul>
            <div className={`${EXAM_GRID} border-t-2 border-line px-5 py-3.5 text-sm font-bold tabular-nums`}>
              <span>Total{total.refunded > 0 && <span className="ml-2 text-xs font-normal text-muted">after {rupees(total.refunded)} refunds</span>}</span>
              <span className="text-right">{rows.reduce((n, r) => n + r.exam.students, 0)}</span><span className="text-right">{rupees(total.collected)}</span><span className="text-right">{rupees(total.trainers)}</span><span className="text-right">{rupees(total.ours)}</span><span />
            </div>
          </div>
        </div>
      ))}
      <Pager {...paged} />
    </section>
  );
}

const EXAM_GRID = 'grid grid-cols-[minmax(0,1fr)_80px_120px_120px_130px_32px] items-center gap-3';
const BADGE = { live: 'bg-emerald-500/10 text-emerald-700', 'on-demand': 'bg-sky-500/10 text-sky-700', trainer: 'bg-tint text-accent' };
const initials = (name) => name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

/** Who paid for one exam, ten at a time. Read from NandiRank only when the exam is opened. */
function Payers({ exam, from, to }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    getPayers(exam.id, { from, to, page, size: 10 })
      .then((answer) => { if (live) setData(answer); })
      .catch((err) => { if (live) setError(err.message); });
    return () => { live = false; };
  }, [exam.id, from, to, page]);
  if (error) return <p role="alert" className="text-[13px] text-red-600">{error}</p>;
  if (!data) return <p className="py-3 text-[13px] text-muted" role="status">Loading…</p>;
  return (
    <>
      <table className="w-full overflow-hidden rounded-xl border border-line bg-surface text-sm">
        <thead className="border-b border-line text-left text-xs text-muted">
          <tr><th className="px-4 py-2.5 font-semibold">Paid by</th><th className="px-4 py-2.5 font-semibold">For</th><th className="px-4 py-2.5 font-semibold">Date</th><th className="px-4 py-2.5 text-right font-semibold">Amount</th></tr>
        </thead>
        <tbody className="divide-y divide-line">
          {data.rows.map((s, i) => (
            <tr key={s.id} className="stagger-in" style={{ '--i': i }}>
              <td className="px-4 py-2.5">
                <span className="flex items-center gap-3">
                  <span aria-hidden="true" className="grid h-8 w-8 flex-none place-items-center rounded-full bg-tint text-xs font-bold text-accent">{initials(s.name)}</span>
                  <span><span className="block font-semibold">{s.name}</span><span className="block text-xs text-muted">{s.email}</span></span>
                </span>
              </td>
              <td className="px-4 py-2.5">{s.purpose === 'EXAM_JOIN' ? 'Student fee' : 'Publishing or seats'}{s.status !== 'CAPTURED' && <span className="ml-2 rounded-full bg-red-500/10 px-2 py-0.5 text-xs font-semibold text-red-600">Refunded</span>}</td>
              <td className="whitespace-nowrap px-4 py-2.5 text-muted">{dateOf(s.createdAt)}</td>
              <td className="whitespace-nowrap px-4 py-2.5 text-right font-semibold tabular-nums">{rupees(s.paise)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3"><Pager page={page} size={10} total={data.count} onPage={setPage} /></div>
    </>
  );
}

/** One exam: its figures on a clickable row, and underneath, when opened, who paid. */
function ExamRow({ row, type, by, open, onToggle, index, from, to }) {
  const { exam, total } = row;
  const panel = `exam-${exam.id}`;
  const [seen, setSeen] = useState(false); // so that closed rows cost nothing
  if (open && !seen) setSeen(true);
  return (
    <li className={`stagger-in ${open ? 'bg-soft' : ''}`} style={{ '--i': index }}>
      <button type="button" aria-expanded={open} aria-controls={panel} onClick={onToggle} className={`${EXAM_GRID} w-full px-5 py-3.5 text-left text-sm tabular-nums transition hover:bg-soft`}>
        <span className="min-w-0">
          <span className="block truncate font-semibold">{exam.title}</span>
          <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
            <span className={`rounded-full px-2 py-0.5 font-semibold ${BADGE[exam.group]}`}>{type}</span>
            <span className="truncate">{[by, exam.code].filter(Boolean).join(' · ')}</span>
          </span>
        </span>
        <span className="text-right">{exam.students}</span>
        <span className="text-right">{rupees(total.collected)}{total.refunded > 0 && <span className="block text-xs text-red-600">{rupees(total.refunded)} refunded</span>}</span>
        <span className="text-right text-muted">{rupees(total.trainers)}</span>
        <span className="text-right font-bold">{rupees(total.ours)}</span>
        <span aria-hidden="true" className={`grid h-8 w-8 place-items-center rounded-full border transition-all duration-300 ${open ? 'rotate-180 border-accent bg-accent text-white' : 'border-line text-muted'}`}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg>
        </span>
      </button>
      {/* Kept in the page so that closing slides shut too. */}
      <div id={panel} className={`collapse ${open ? 'is-open' : ''}`}>
        <div>
          <div className="px-5 pb-4">{seen && <Payers exam={exam} from={from} to={to} />}</div>
        </div>
      </div>
    </li>
  );
}

const PAGE_SIZE = 25;

/** Every payment, to search, reconcile against the bank or gateway, and refund. */
function Transactions({ product, from, to, label, version, onRefund }) {
  const [status, setStatus] = useState('paid');
  const [query, setQuery] = useState('');
  const [{ q, page }, setLook] = useState({ q: '', page: 1 });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const filters = { status, product, from, to, q };

  // Search once the typing stops, not on every letter.
  useEffect(() => {
    const timer = setTimeout(() => setLook((look) => (look.q === query.trim() ? look : { q: query.trim(), page: 1 })), 300);
    return () => clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    let live = true;
    getTransactions({ ...filters, page, size: PAGE_SIZE })
      .then((answer) => { if (live) { setData(answer); setError(''); } })
      .catch((err) => { if (live) setError(err.message); });
    return () => { live = false; };
  }, [status, product, from, to, q, page, version]);

  async function csv() {
    setSaving(true);
    try {
      const every = await getTransactions({ ...filters, all: '1' });
      download(`transactions-${status}-${label}`, [
        ['Date', 'Customer', 'Email', 'Phone', 'Product', 'Receipt or code', 'Gateway payment id', 'Amount'],
        ...every.rows.map((p) => [dateOf(p.createdAt), p.name, p.email, p.phone, p.product, p.code, p.paymentId, p.amount]),
      ]);
    } catch (err) {
      setError(err.message);
    }
    setSaving(false);
  }

  const rows = data?.rows || [];
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Choice label="Payment status" options={STATUS} value={status} onChange={(value) => { setStatus(value); setData(null); setLook((look) => ({ ...look, page: 1 })); }} />
        <div className="flex flex-wrap items-center gap-2">
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, email, receipt or payment id" aria-label="Search payments" className="w-72 max-w-full rounded-full border border-line bg-surface px-4 py-1.5 text-[13px]" />
          <Export onClick={csv} disabled={!data?.count || saving} />
        </div>
      </div>
      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {data?.rankMissing && <p role="alert" className="rounded-xl border border-amber-500/40 bg-amber-400/10 px-4 py-3 text-[13px]">NandiRank payments are missing from this list. Reload to try again.</p>}
      {status === 'unpaid' && <p className="text-[13px] text-muted">These people opened the payment screen and did not pay. No money was received.</p>}
      {!data && !error && <LoadingSkeleton />}
      {data && (!rows.length ? <Empty text="No payments match." /> : (
        <Table heads={['Date', 'Customer', 'Product', 'Receipt / payment id', 'Amount', '']} textColumns={4} foot={<tr><Text>Total</Text><Text>{data.count.toLocaleString('en-IN')} payments</Text><Text /><Text /><Num>{rupees(data.sum)}</Num><td /></tr>}>
          {rows.map((p) => (
            <tr key={p.id}>
              <Text><span className="whitespace-nowrap">{dateOf(p.createdAt)}</span></Text>
              <Text><span className="block font-semibold">{p.name}</span><span className="block text-xs text-muted">{p.email}{p.phone && ` · ${p.phone}`}</span></Text>
              <Text>{p.product}{p.renewal && <span className="block text-xs text-muted">renewal</span>}</Text>
              <Text><span className="block font-mono text-xs">{p.code}</span><span className="block font-mono text-xs text-muted">{p.paymentId}</span></Text>
              <Num strong>{rupees(Math.round(p.amount * 100))}</Num>
              <Num>{p.paid && p.id.startsWith('nandirank-') && <button type="button" onClick={() => onRefund(p)} className="rounded-full border border-red-500/40 px-3 py-1 text-xs font-semibold text-red-600 hover:bg-red-500/10">Refund</button>}</Num>
            </tr>
          ))}
        </Table>
      ))}
      {data && <Pager page={page} size={PAGE_SIZE} total={data.count} onPage={(next) => setLook((look) => ({ ...look, page: next }))} />}
    </section>
  );
}

/** A refund sends real money back, so it asks for a reason and a second click. */
function Refund({ payment, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await refundPayment(payment.id.replace('nandirank-', ''), reason.trim());
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return (
    <Dialog title={`Refund ${rupees(Math.round(payment.amount * 100))}`} description={`${payment.name} (${payment.email}). The money goes back to them and their seat is cancelled. This cannot be undone.`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-semibold">Reason
          <input autoFocus required minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className="mt-1.5 w-full rounded-xl border border-line bg-surface px-3 py-2.5 font-normal" />
        </label>
        {error && <p role="alert" className="text-[13px] text-red-600">{error}</p>}
        <button type="submit" disabled={busy || reason.trim().length < 3} className="rounded-full bg-red-600 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Refunding…' : 'Refund this payment'}</button>
      </form>
    </Dialog>
  );
}

export default function Payments() {
  const [thisMonth] = useState(() => monthOf(new Date().toISOString()));
  const [quick] = useState(() => presets(thisMonth));
  const [{ from, to }, setRange] = useState(() => ({ from: quick.year.from, to: quick.year.to }));
  const [product, setProduct] = useState('');
  const [tab, setTab] = useState('summary');
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');
  const [refunding, setRefunding] = useState(null);
  const [version, setVersion] = useState(0); // reads the transactions again after a refund

  const load = () => getSummary().then((data) => { setSummary(data); setError(''); }).catch((err) => setError(err.message));
  useEffect(() => { load(); }, []);

  const ready = Boolean(summary);
  const inPeriod = (row) => (!from || row.month >= from) && (!to || row.month <= to) && (!product || row.product === product);
  const picked = Object.keys(quick).find((key) => quick[key].from === from && quick[key].to === to);
  const period = `${from || 'start'}-to-${to || thisMonth}`; // names the downloaded files
  const sales = (summary?.rows || []).filter(inPeriod);
  const owed = summary?.owed ?? 0;
  // Trainers and refunds exist only in NandiRank.
  const full = !product || product === 'NandiRank';
  const shown = tab === 'exams' && !full ? 'summary' : tab;
  const TABS = [['summary', 'Summary'], ...(full ? [['exams', 'By exam']] : []), ['transactions', 'Transactions']];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl">Payments</h1>
          <p className="mt-1 text-sm text-muted">What we collected, what was given back, and what is ours.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Choice label="Product" options={[['', 'All products'], ...PRODUCTS.map((p) => [p, p])]} value={product} onChange={setProduct} />
        </div>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <Choice label="Quick period" options={Object.entries(quick).map(([key, q]) => [key, q.text])} value={picked} onChange={(key) => setRange({ from: quick[key].from, to: quick[key].to })} />
        <div className="flex flex-wrap items-end gap-2">
          <MonthPicker label="From" value={from} min={FIRST_MONTH} max={to || thisMonth} placeholder="Beginning" onChange={(value) => setRange({ from: value, to })} />
          <MonthPicker label="To" value={to} min={from || FIRST_MONTH} max={thisMonth} placeholder="Today" onChange={(value) => setRange({ from, to: value })} />
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {summary?.rankMissing && <p role="alert" className="rounded-xl border border-amber-500/40 bg-amber-400/10 px-4 py-3 text-[13px]">NandiRank money is missing from every figure below: it did not answer. Reload to try again.</p>}
      {!ready && !error && <LoadingSkeleton />}

      {ready && (
        <>
          <Statement total={addUp(sales)} full={full} />
          {full && (
            <section className={`flex flex-wrap items-center gap-x-8 gap-y-2 px-5 py-3 text-[13px] ${card}`} aria-label="Trainer money, as of today">
              <h2 className="text-[13px] font-semibold">Trainer money today</h2>
              {[['To be paid', owed], ['Ready to pay now', summary.payableNow], ['Paid so far', addUp(summary.rows).trainers - owed]].map(([text, paise]) => (
                <p key={text} className="text-muted">{text} <span className="ml-1 font-semibold tabular-nums text-ink">{rupees(paise)}</span></p>
              ))}
              <a href="/admin/payouts" className="group ml-auto inline-flex items-center gap-2 rounded-full bg-accent py-1.5 pl-4 pr-1.5 font-semibold text-white shadow-card transition hover:-translate-y-0.5 hover:shadow-lift">Go to Payouts<span aria-hidden="true" className="grid h-6 w-6 place-items-center rounded-full bg-white/20 transition-transform duration-300 group-hover:translate-x-0.5"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg></span></a>
            </section>
          )}

          <div className="flex gap-6 border-b border-line" role="tablist">
            {TABS.map(([key, text]) => (
              <button key={key} type="button" role="tab" aria-selected={shown === key} onClick={() => setTab(key)}
                className={`-mb-px border-b-2 pb-2.5 text-sm font-semibold ${shown === key ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-accent'}`}>
                {text}
              </button>
            ))}
          </div>

          <div key={shown} className="stagger-in space-y-3">
          {shown === 'summary' && <Summary sales={sales} products={product ? [product] : PRODUCTS} label={period} full={full} />}
          {shown === 'exams' && <Exams key={period} from={from} to={to} label={period} />}
          {shown === 'transactions' && <Transactions key={`${product}-${period}`} product={product} from={from} to={to} label={period} version={version} onRefund={setRefunding} />}
          </div>
        </>
      )}
      {refunding && <Refund payment={refunding} onClose={() => setRefunding(null)} onDone={() => { setRefunding(null); load(); setVersion((v) => v + 1); }} />}
    </div>
  );
}
