import { useCallback, useEffect, useState } from 'react';
import LoadingSkeleton from '../../components/LoadingSkeleton.jsx';
import { api } from '../../lib/api.js';
import { formatBytes } from '../../lib/storageApi.js';
import { fmtDateTime } from '../../lib/taskRules.js';

const EVERY_MS = 5000;
const KEEP = 60; // five minutes of readings
const OVERVIEW_EVERY_MS = 60_000;
const BACKUP_LATE_HOURS = 7; // one is due every 6 hours

const upFor = (s) => `${Math.floor(s / 86400)} d ${Math.floor(s / 3600) % 24} h ${Math.floor(s / 60) % 60} min`;
const tone = (pct) => (pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-emerald-500');

function Gauge({ label, percent, detail, history }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-5 shadow-card">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-base">{label}</h2>
        <p className="font-display text-3xl font-extrabold tabular-nums">{percent}%</p>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label={`${label} in use`}>
        <div className={`h-full rounded-full transition-[width] duration-500 ${tone(percent)}`} style={{ width: `${percent}%` }} />
      </div>
      <p className="mt-2 text-[13px] text-muted">{detail}</p>
      {history && (
        <div className="mt-4 flex h-12 items-end gap-px" aria-hidden="true">
          {Array.from({ length: KEEP - history.length }, (_, i) => <span key={`gap${i}`} className="flex-1" />)}
          {history.map((v, i) => <span key={i} className={`flex-1 rounded-t-sm ${tone(v)}`} style={{ height: `${Math.max(3, v)}%` }} />)}
        </div>
      )}
    </section>
  );
}

function Figure({ term, value }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
      <dt className="text-[13px] text-muted">{term}</dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

/** Runs `read` now and again after each answer, and not while the tab is hidden. */
function useEvery(read, ms, setError) {
  useEffect(() => {
    let live = true;
    let timer = 0;
    async function turn() {
      if (!document.hidden) {
        try { await read(); if (live) setError(''); } catch (err) { if (live) setError(err.message); }
      }
      if (live) timer = setTimeout(turn, ms);
    }
    turn();
    return () => { live = false; clearTimeout(timer); };
  }, [read, ms, setError]);
}

const rupees = (paise) => `₹${(paise / 100).toLocaleString('en-IN')}`;
const card = 'rounded-2xl border border-line bg-surface shadow-card';

/** A green or red dot with the word beside it, so colour is not the only sign. */
function State({ ok, yes, no }) {
  return (
    <span className={`inline-flex items-center gap-2 text-[13px] font-semibold ${ok ? 'text-emerald-600' : 'text-red-600'}`}>
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${ok ? 'bg-emerald-500' : 'bg-red-500'}`} />{ok ? yes : no}
    </span>
  );
}

function Rows({ items }) {
  return (
    <ul className={`divide-y divide-line ${card}`}>
      {items.map((item) => (
        <li key={item.name} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <p className="text-[14px] font-semibold">{item.name}</p>
            <p className="break-words text-[12.5px] text-muted">{item.detail}</p>
          </div>
          <span className="shrink-0">{item.state}</span>
        </li>
      ))}
    </ul>
  );
}

const figures = (list) => (
  <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{list.map(([term, value]) => <Figure key={term} term={term} value={value} />)}</dl>
);
const note = (text) => <p className="rounded-xl border border-dashed border-line p-5 text-sm text-muted">{text}</p>;

function Section({ title, aside, children }) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

const late = (at) => !at || Date.now() - new Date(at).getTime() > BACKUP_LATE_HOURS * 3_600_000;

function NandiRank({ data }) {
  if (data.state === 'not-set-up') return note('NandiRank is not connected yet. Its key has to be set on the server, for both apps.');
  if (data.state === 'unreachable') return note('NandiRank did not answer. Its totals will show when it does.');
  const s = data.summary;
  return figures([
    ['Students', s.users.students], ['Trainers', s.users.examiners], ['Suspended accounts', s.users.suspended],
    ['Exams', s.exams.total], ['Live exams', s.exams.live], ['Enrolments', s.enrollments],
    ['Paid this month', `${rupees(s.month.amountPaise)} (${s.month.payments})`], ['Payout requests waiting', s.waiting.payoutRequests],
    ['Certificates to approve', s.waiting.certificates], ['Money records', s.ledgerBalanced ? 'Balanced' : 'Not balanced'],
    ['Database size', formatBytes(s.databaseBytes)],
  ]);
}

export default function ControlCenter() {
  const [live, setLive] = useState(null);
  const [over, setOver] = useState(null);
  const [history, setHistory] = useState({ cpu: [], memory: [] });
  const [error, setError] = useState('');

  const readLive = useCallback(async () => {
    const next = await api('/control-center/live', { cache: 'no-store' });
    const memory = Math.round((next.memory.used / next.memory.total) * 100);
    setLive(next);
    setHistory((h) => ({ cpu: [...h.cpu, next.cpu.percent].slice(-KEEP), memory: [...h.memory, memory].slice(-KEEP) }));
  }, []);
  const readOverview = useCallback(async () => setOver(await api('/control-center/overview', { cache: 'no-store' })), []);
  useEvery(readLive, EVERY_MS, setError);
  useEvery(readOverview, OVERVIEW_EVERY_MS, setError);

  const share = (part) => Math.round((part.used / part.total) * 100);
  const db = over?.database;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl">Control center</h1>
        <p className="mt-1 text-sm text-muted">How the portal and NandiRank are doing. The server is read every 5 seconds, everything else once a minute. Nothing here changes anything.</p>
      </div>
      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {!live && !over && !error && <LoadingSkeleton />}
      {over && (
        <Section title="Sites" aside={<p className="text-[12.5px] text-muted">Checked {fmtDateTime(over.checkedAt)}</p>}>
          <Rows items={over.sites.map((s) => ({
            name: s.name,
            detail: s.url.replace('https://', '') + (s.status ? `, answered in ${s.ms} ms` : ', no answer'),
            state: <State ok={s.up} yes="Up" no={s.status ? `Error ${s.status}` : 'Down'} />,
          }))} />
        </Section>
      )}
      {live && (
        <Section title="App server">
          <div className="grid gap-4 lg:grid-cols-3">
            <Gauge label="CPU" percent={live.cpu.percent} detail={`${live.cpu.cores} cores, load ${live.cpu.load.toFixed(2)}`} history={history.cpu} />
            <Gauge label="Memory" percent={share(live.memory)} detail={`${formatBytes(live.memory.used)} of ${formatBytes(live.memory.total)}`} history={history.memory} />
            <Gauge label="Disk" percent={share(live.disk)} detail={`${formatBytes(live.disk.used)} of ${formatBytes(live.disk.total)}`} />
          </div>
          {figures([['Server running for', upFor(live.uptimeSeconds)], ['Portal API restarted', `${upFor(live.apiSeconds)} ago`], ['Portal API memory', formatBytes(live.apiMemory)]])}
        </Section>
      )}
      {over && (
        <>
          <Section title="Portal data">
            {figures([
              ['Database size', db ? formatBytes(db.bytes) + (db.limit ? ` of ${formatBytes(db.limit)}` : '') : 'No reading'],
              ['Database connections', db ? db.connections : 'No reading'],
              ['Company files', over.companyFiles ? `${formatBytes(over.companyFiles.bytes)} of ${formatBytes(over.companyFiles.quota)}` : 'No reading'],
            ])}
          </Section>
          <Section title="Database backups">
            {over.backups
              ? <Rows items={over.backups.map((b) => ({
                  name: b.name,
                  detail: b.at ? `Last one ${fmtDateTime(b.at)}, ${formatBytes(b.bytes)}` : 'No backup found',
                  state: <State ok={!late(b.at)} yes="On time" no="Late" />,
                }))} />
              : note('The backups could not be read here.')}
          </Section>
          <Section title="NandiRank" aside={<a href="https://rank.nandivex.com/admin" target="_blank" rel="noreferrer" className="text-[13px] font-semibold text-accent hover:underline">Open NandiRank admin</a>}>
            <NandiRank data={over.nandirank} />
          </Section>
        </>
      )}
    </div>
  );
}
