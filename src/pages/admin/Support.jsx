import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import LoadingSkeleton from '../../components/LoadingSkeleton.jsx';
import Pager, { usePaged } from '../../components/Pager.jsx';
import Dialog from '../../components/admin/Dialog.jsx';
import { useToast } from '../../components/Toast.jsx';
import { createIssueFromReport, deleteBugReport, getBugReports, setBugStatus } from '../../lib/bugReportsApi.js';

const icon = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
const TrashIcon = () => <svg {...icon}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>;

/* Nandi comes first: it is the product being worked on. */
const PRODUCTS = [['nandi', 'Nandi'], ['vasuki', 'Vasuki'], ['all', 'All products']];
const STATUSES = [['new', 'New'], ['in_progress', 'In progress'], ['resolved', 'Resolved'], ['all', 'All']];
const STATUS_LABEL = { new: 'New', in_progress: 'In progress', resolved: 'Resolved' };

const when = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

function Pills({ label, options, value, counts, onChange }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={label}>
      {options.map(([key, text]) => (
        <button key={key} type="button" role="tab" aria-selected={value === key} onClick={() => onChange(key)}
          className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-[13px] font-semibold transition ${value === key ? 'border-accent bg-accent text-white shadow-lift' : 'border-line bg-surface text-muted hover:border-accent hover:text-accent'}`}>
          {text} <span className={value === key ? 'text-white/80' : 'text-muted/70'}>{counts[key] || 0}</span>
        </button>
      ))}
    </div>
  );
}

const countBy = (list, field) => list.reduce((acc, item) => ({ ...acc, [item[field]]: (acc[item[field]] || 0) + 1 }), { all: list.length });

/** Bug reports from the Help & Support form inside the apps. */
export default function Support() {
  const toast = useToast();
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [product, setProduct] = useState('nandi');
  const [status, setStatus] = useState('new');
  const [openId, setOpenId] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { getBugReports().then(setList).catch((err) => setError(err.message)); }, []);

  const reports = list || [];
  const ofProduct = product === 'all' ? reports : reports.filter((r) => r.product === product);
  const shown = status === 'all' ? ofProduct : ofProduct.filter((r) => r.status === status);
  const paged = usePaged(shown, 10, `${product}-${status}`);

  async function change(report, next) {
    setBusy(true);
    try {
      const saved = await setBugStatus(report.id, next);
      setList((all) => all.map((x) => (x.id === saved.id ? saved : x)));
      toast.success(`Marked as ${STATUS_LABEL[next].toLowerCase()}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function makeIssue(report) {
    setBusy(true);
    try {
      const saved = await createIssueFromReport(report.id);
      setList((all) => all.map((x) => (x.id === saved.id ? saved : x)));
      toast.success(`${saved.issue.code} created`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    setBusy(true);
    try {
      await deleteBugReport(deleting.id);
      setList((all) => all.filter((r) => r.id !== deleting.id));
      toast.success('Report deleted');
      setDeleting(null);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }
  const close = useCallback(() => setDeleting(null), []);

  return (
    <>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl">Support</h1>
          <p className="mt-1 text-sm text-muted">Bug reports people send from Help &amp; Support inside the apps. Reply from your email and keep the status up to date.</p>
        </div>

        {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
        {!list && !error && <LoadingSkeleton />}

        {list && (
          <>
            <Pills label="Filter by product" options={PRODUCTS} value={product} counts={countBy(reports, 'product')} onChange={setProduct} />
            <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
              <div className="border-b border-line px-4 py-4 sm:px-6">
                <Pills label="Filter by status" options={STATUSES} value={status} counts={countBy(ofProduct, 'status')} onChange={setStatus} />
              </div>

              {shown.length === 0 ? (
                <div className="p-10 text-center">
                  <p className="font-display text-lg font-bold">{ofProduct.length === 0 ? 'No bug reports yet' : 'Nothing here'}</p>
                  <p className="mt-1 text-sm text-muted">{ofProduct.length === 0 ? 'Reports sent from the app will show here.' : 'Pick another tab.'}</p>
                </div>
              ) : (
                <>
                <ul className="divide-y divide-line">
                  {paged.rows.map((r) => {
                    const open = openId === r.id;
                    const facts = [
                      ['Name', r.name], ['Activation code', r.activationCode], ['App version', r.appVersion],
                      ['Phone', r.device], ['Android', r.osVersion],
                    ].filter(([, value]) => value);
                    return (
                      <li key={r.id} className="px-4 py-3.5 sm:px-6">
                        <button type="button" onClick={() => setOpenId(open ? null : r.id)} aria-expanded={open} className="w-full text-left">
                          <span className={`block break-words ${r.status === 'new' ? 'font-extrabold' : 'font-semibold'}`}>{r.title}</span>
                          <span className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                            <span className="rounded-full bg-tint px-2.5 py-0.5 font-semibold text-accent-dark">{r.productName}</span>
                            <span className="rounded-full border border-line px-2.5 py-0.5 font-semibold text-muted">{STATUS_LABEL[r.status]}</span>
                            <span className="min-w-0 break-all text-muted">{r.email}</span>
                            <span className="text-muted">{when(r.createdAt)}</span>
                          </span>
                          {!open && <span className="mt-1.5 block truncate text-sm text-muted">{r.details}</span>}
                        </button>
                        {open && (
                          <div className="mt-3 space-y-3 rounded-xl bg-soft/60 p-4 text-sm">
                            <p className="whitespace-pre-wrap break-words leading-relaxed">{r.details}</p>
                            <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-[13px] sm:grid-cols-2">
                              <div><dt className="inline font-semibold">Email: </dt><dd className="inline break-all"><a href={`mailto:${r.email}`} className="text-accent hover:underline">{r.email}</a></dd></div>
                              {facts.map(([label, value]) => <div key={label}><dt className="inline font-semibold">{label}: </dt><dd className="inline break-words">{value}</dd></div>)}
                            </dl>
                            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                              <a href={`mailto:${r.email}?subject=${encodeURIComponent(`Re: your ${r.productName} bug report: ${r.title}`)}`} className="btn-line !py-2 text-[13px]">Reply by email</a>
                              {r.issue
                                ? <Link to={`/issues/${r.issue.id}`} className="btn-line !py-2 text-[13px]">Open {r.issue.code}</Link>
                                : <button type="button" onClick={() => makeIssue(r)} disabled={busy} className="btn-solid !py-2 text-[13px]">Create issue</button>}
                              {Object.entries(STATUS_LABEL).filter(([key]) => key !== r.status).map(([key, label]) => (
                                <button key={key} type="button" onClick={() => change(r, key)} disabled={busy} className="btn-line !py-2 text-[13px]">Mark {label.toLowerCase()}</button>
                              ))}
                              <button type="button" onClick={() => setDeleting(r)} disabled={busy} className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-semibold text-red-600 transition hover:bg-red-500/10 disabled:opacity-40 sm:ml-auto">
                                <TrashIcon /> Delete report
                              </button>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {paged.total > paged.size && <div className="border-t border-line px-4 py-3 sm:px-6"><Pager {...paged} /></div>}
                </>
              )}
            </section>
          </>
        )}
      </div>

      {deleting && (
        <Dialog title="Delete this report?" description={`The report "${deleting.title}" will be deleted. This cannot be undone.`} onClose={close}>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button type="button" onClick={close} className="btn-line">Cancel</button>
            <button type="button" onClick={confirmDelete} disabled={busy} className="btn border-red-600 bg-red-600 text-white hover:bg-red-700">{busy ? 'Deleting…' : 'Delete'}</button>
          </div>
        </Dialog>
      )}
    </>
  );
}
