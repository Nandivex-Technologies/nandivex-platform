import { useCallback, useEffect, useState } from 'react';
import LoadHistory from '../../components/LoadHistory.jsx';
import ServerUsage from '../../components/ServerUsage.jsx';
import { SiteCards } from '../../components/ServerVisuals.jsx';
import LoadingSkeleton from '../../components/LoadingSkeleton.jsx';
import Select from '../../components/Select.jsx';
import { api } from '../../lib/api.js';
import { formatBytes } from '../../lib/storageApi.js';
import { fmtDateTime } from '../../lib/taskRules.js';

// How often the server is read, in seconds; the choice stays on this device.
const RATES = [1, 5, 10];
const RATE_KEY = 'nvx_control_every';
const savedRate = () => {
  try { const n = Number(localStorage.getItem(RATE_KEY)); return RATES.includes(n) ? n : RATES[0]; } catch { return RATES[0]; }
};
const OVERVIEW_EVERY_MS = 60_000;
// The server measures its containers every 15 seconds; reading more often than this only picks a new one up sooner.
const CONTAINERS_EVERY_MS = 5000;

const upFor = (s) => `${Math.floor(s / 86400)} d ${Math.floor(s / 3600) % 24} h ${Math.floor(s / 60) % 60} min`;

/** Runs `read` now and then every `ms`, never two at once, and not while the tab is hidden. */
function useEvery(read, ms, setError) {
  useEffect(() => {
    let live = true;
    let timer = 0;
    async function turn() {
      const started = Date.now();
      if (!document.hidden) {
        try { await read(); if (live) setError(''); } catch (err) { if (live) setError(err.message); }
      }
      // The time the answer took counts towards the wait, so "every second" is every second.
      if (live) timer = setTimeout(turn, Math.max(100, ms - (Date.now() - started)));
    }
    turn();
    return () => { live = false; clearTimeout(timer); };
  }, [read, ms, setError]);
}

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

export default function ControlCenter() {
  const [live, setLive] = useState(null);
  const [over, setOver] = useState(null);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [every, setEvery] = useState(savedRate);
  const changeEvery = (value) => {
    setEvery(Number(value));
    try { localStorage.setItem(RATE_KEY, value); } catch { /* private browsing: kept until the page closes */ }
  };

  const readLive = useCallback(async () => setLive(await api('/control-center/live', { cache: 'no-store' })), []);
  const readOverview = useCallback(async () => setOver(await api('/control-center/overview', { cache: 'no-store' })), []);
  useEvery(readLive, every * 1000, setError);
  useEvery(readOverview, OVERVIEW_EVERY_MS, setError);
  const readContainers = useCallback(async () => setReport(await api('/control-center/containers', { cache: 'no-store' })), []);
  useEvery(readContainers, CONTAINERS_EVERY_MS, setError);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="text-2xl">Control center</h1>
          <p className="mt-1 text-sm text-muted">How the portal and NandiRank are doing. The server measures its containers every 15 seconds; sites and storage are read once a minute.</p>
        </div>
        <div className="flex items-center gap-2 text-[13px] text-muted">
          <span>Update every</span>
          <Select compact aria-label="Update every" className="w-32" value={String(every)} onChange={changeEvery}
            options={RATES.map((n) => ({ value: String(n), label: n === 1 ? '1 second' : `${n} seconds` }))} />
        </div>
      </div>
      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {!live && !over && !error && <LoadingSkeleton />}
      {over && (
        <Section title="Sites" aside={<p className="text-[12.5px] text-muted">Checked {fmtDateTime(over.checkedAt)}</p>}>
          <SiteCards sites={over.sites} />
        </Section>
      )}
      {live && report && (
        <Section title="Server and storage">
          <ServerUsage live={live} report={report.report} restart={report.restart} s3={over?.s3} databases={over?.databases} uptime={upFor(live.uptimeSeconds)} />
        </Section>
      )}
      {live && <LoadHistory />}
    </div>
  );
}
