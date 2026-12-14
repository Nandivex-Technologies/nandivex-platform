import { useCallback, useEffect, useState } from 'react';
import LoadHistory from '../../components/LoadHistory.jsx';
import ServerUsage from '../../components/ServerUsage.jsx';
import { SiteCards } from '../../components/ServerVisuals.jsx';
import LoadingSkeleton from '../../components/LoadingSkeleton.jsx';
import { api } from '../../lib/api.js';
import { formatBytes } from '../../lib/storageApi.js';
import { fmtDateTime } from '../../lib/taskRules.js';

const EVERY_MS = 5000;
const OVERVIEW_EVERY_MS = 60_000;
const CONTAINERS_EVERY_MS = 15_000;

const upFor = (s) => `${Math.floor(s / 86400)} d ${Math.floor(s / 3600) % 24} h ${Math.floor(s / 60) % 60} min`;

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

  const readLive = useCallback(async () => setLive(await api('/control-center/live', { cache: 'no-store' })), []);
  const readOverview = useCallback(async () => setOver(await api('/control-center/overview', { cache: 'no-store' })), []);
  useEvery(readLive, EVERY_MS, setError);
  useEvery(readOverview, OVERVIEW_EVERY_MS, setError);
  const readContainers = useCallback(async () => setReport(await api('/control-center/containers', { cache: 'no-store' })), []);
  useEvery(readContainers, CONTAINERS_EVERY_MS, setError);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl">Control center</h1>
        <p className="mt-1 text-sm text-muted">How the portal and NandiRank are doing. The server is read every 5 seconds, everything else once a minute.</p>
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
