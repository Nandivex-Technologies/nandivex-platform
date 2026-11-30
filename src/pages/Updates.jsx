import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import Avatar from '../components/Avatar.jsx';
import Select from '../components/Select.jsx';
import { useToast } from '../components/Toast.jsx';
import Modal from '../components/updates/Modal.jsx';
import { exportCsv, fmtTime, longDay, rangeOf, shift, shortDay, ymd } from '../components/updates/updateUtils.js';
import { isManager, useSession } from '../lib/session.jsx';
import { fetchReport, getSettings, listUpdates, remindMissing } from '../lib/updatesApi.js';

const UpdateDetail = lazy(() => import('../components/updates/UpdateDetail.jsx'));
const UpdateForm = lazy(() => import('../components/updates/UpdateForm.jsx'));

/* Daily updates: a work report. Everyone posts one per day (today or yesterday): work items with status
   what is next, and blockers. People see their own; Founders, Co-Founders and Admins see the
   team report, who has not posted, and review each update. */

const avatar = 'grid h-8 w-8 flex-none place-items-center overflow-hidden rounded-full bg-accent font-display text-[11px] font-bold text-white';
const RANGES = [['today', 'Today'], ['week', 'This week', 'Week'], ['7d', 'Last 7 days', '7 days'], ['30d', 'Last 30 days', '30 days']];
const FILTERS = [['all', 'All'], ['blocked', 'Blocked'], ['pending', 'Not reviewed']];

const PlusIcon = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;

function Segmented({ value, onChange, options, label }) {
  return (
    <div className="flex w-full max-w-full sm:w-fit [scrollbar-width:none] [&::-webkit-scrollbar]:hidden overflow-x-auto rounded-full border border-line bg-soft p-1" role="group" aria-label={label}>
      {options.map(([v, text, short]) => (
        <button key={v} type="button" onClick={() => onChange(v)} aria-pressed={value === v}
          className={`flex-1 whitespace-nowrap rounded-full px-2 py-1.5 text-[12px] sm:flex-none sm:px-3.5 sm:text-[13px] font-semibold transition ${value === v ? 'bg-accent text-white shadow-lift' : 'text-muted hover:text-ink'}`}>{short ? <><span className="sm:hidden">{short}</span><span className="hidden sm:inline">{text}</span></> : text}</button>
      ))}
    </div>
  );
}

function Stat({ label, value, tone = '', onClick, active }) {
  const body = (
    <>
      <p className="text-[12px] font-semibold text-muted">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${tone}`}>{value}</p>
    </>
  );
  const cls = `rounded-2xl border bg-surface p-4 text-left shadow-card ${active ? 'border-accent' : 'border-line'}`;
  return onClick
    ? <button type="button" onClick={onClick} aria-pressed={active} className={`${cls} transition hover:-translate-y-0.5 hover:border-accent/50`}>{body}</button>
    : <div className={cls}>{body}</div>;
}

function Person({ person }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar user={person} path={`/employees/${person.id}/photo`} defer className={avatar} />
      <div className="min-w-0">
        <p className="truncate text-[13px] font-semibold leading-tight">{person.name}</p>
        <p className="truncate text-[11px] text-muted">{person.role}</p>
      </div>
    </div>
  );
}

const th = 'px-4 py-2.5 font-semibold';

/** One row per update. Clicking a row opens it in full. */
function UpdatesTable({ rows, showPerson, onOpen }) {
  return (
    <>
    <ul className="space-y-3 sm:hidden">
      {rows.map((u) => {
        const first = u.items[0] || { title: 'No work items' };
        const done = u.items.filter((i) => i.status === 'DONE').length;
        const all = u.items.length > 0 && done === u.items.length;
        return (
          <li key={u.id}>
            <button type="button" onClick={() => onOpen(u.id)} className="block w-full rounded-2xl border border-line bg-surface p-4 text-left shadow-card transition active:scale-[0.99]">
              <div className="flex items-start justify-between gap-3">
                {showPerson ? <Person person={u.person} /> : <span className="text-[14px] font-semibold">{longDay(u.date)}</span>}
                {showPerson && <span className="flex-none rounded-full bg-soft px-2.5 py-1 text-[11px] font-semibold text-muted">{shortDay(u.date)}</span>}
              </div>
              <p className="mt-3 line-clamp-2 break-words text-[14px] font-medium leading-snug">{first.title}</p>
              {u.items.length > 1 && <p className="mt-1 text-[12px] text-muted">+{u.items.length - 1} more item{u.items.length === 2 ? '' : 's'}</p>}
              <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-line pt-3.5 text-[11px] font-bold">
                {u.blocked
                  ? <span className="rounded-full bg-red-500/10 px-2.5 py-1 text-red-600">Blocked</span>
                  : <span className={`rounded-full px-2.5 py-1 ${all ? 'bg-emerald-500/10 text-emerald-700' : 'bg-soft text-muted'}`}>{all ? 'All done' : `${done} of ${u.items.length} done`}</span>}
                <span className={`ml-auto rounded-full px-2.5 py-1 ${u.review ? 'bg-emerald-500/10 text-emerald-700' : 'bg-amber-500/10 text-amber-700'}`}>{u.review ? 'Reviewed' : 'Pending review'}</span>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
    <div className="hidden overflow-x-auto rounded-2xl border border-line bg-surface shadow-card sm:block">
      <table className="w-full min-w-[40rem] text-left text-[13px]">
        <thead className="bg-soft text-[11px] uppercase tracking-wide text-muted">
          <tr>
            <th className={th}>Date</th>
            {showPerson && <th className={th}>Person</th>}
            <th className={th}>Work</th>
            <th className={th}>Status</th>
            <th className={th}>Review</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((u) => {
            const first = u.items[0] || { title: 'No work items' };
            const done = u.items.filter((i) => i.status === 'DONE').length;
            return (
              <tr key={u.id} tabIndex={0} onClick={() => onOpen(u.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(u.id); } }}
                className="cursor-pointer align-middle transition hover:bg-tint/50 focus:bg-tint/50 focus:outline-none">
                <td className="whitespace-nowrap px-4 py-3 text-muted">{shortDay(u.date)}</td>
                {showPerson && <td className="px-4 py-3"><Person person={u.person} /></td>}
                <td className="max-w-xs px-4 py-3">
                  <p className="truncate">{first.title}</p>
                  {u.items.length > 1 && <p className="text-[11px] text-muted">+{u.items.length - 1} more item{u.items.length === 2 ? '' : 's'}</p>}
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  {u.blocked
                    ? <span className="rounded-full bg-red-500/10 px-2.5 py-0.5 text-[11px] font-bold text-red-600">Blocked</span>
                    : <span className="text-muted">{done} of {u.items.length} done</span>}
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  {u.review
                    ? <span className="text-emerald-700" title={`Reviewed by ${u.review.by.name}`}>Reviewed</span>
                    : <span className="text-muted">Pending</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    </>
  );
}

/** Per person totals for the period. */
function Summary({ report, onPerson }) {
  return (
    <div className="space-y-6">
      <ul className="space-y-3 sm:hidden">
        {report.people.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => onPerson(p.id)} className="block w-full rounded-2xl border border-line bg-surface p-4 text-left shadow-card transition active:scale-[0.99]">
              <div className="flex items-start justify-between gap-3">
                <Person person={p} />
                {p.postedToday ? <span className="flex-none rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-700">Posted today</span> : p.pendingToday ? <span className="flex-none rounded-full bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-700">Not yet today</span> : null}
              </div>
              <div className="mt-3.5 grid grid-cols-2 gap-3 border-t border-line pt-3.5">
                <div><p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Posted</p><p className="mt-0.5 text-lg font-semibold tabular-nums">{p.submitted}</p></div>
                <div><p className="text-[11px] font-semibold uppercase tracking-wide text-muted">No report</p><p className={`mt-0.5 text-lg font-semibold tabular-nums ${p.missing.length ? 'text-amber-700' : ''}`}>{p.missing.length}</p></div>
              </div>
            </button>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto rounded-2xl border border-line bg-surface shadow-card sm:block">
        <table className="w-full min-w-[40rem] text-left text-[13px]">
          <thead className="bg-soft text-[11px] uppercase tracking-wide text-muted">
            <tr>
              <th className={th}>Person</th>
              <th className={`${th} text-right`}>Days posted</th>
              <th className={`${th} text-right`}>Days without report</th>
              <th className={th}>Today</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {report.people.map((p) => (
              <tr key={p.id} tabIndex={0} onClick={() => onPerson(p.id)} onKeyDown={(e) => { if (e.key === 'Enter') onPerson(p.id); }} className="cursor-pointer transition hover:bg-tint/50 focus:bg-tint/50 focus:outline-none">
                <td className="px-4 py-3"><Person person={p} /></td>
                <td className="px-4 py-3 text-right tabular-nums">{p.submitted}</td>
                <td className={`px-4 py-3 text-right tabular-nums ${p.missing.length ? 'font-semibold text-amber-700' : 'text-muted'}`} title={p.missing.map(shortDay).join(', ')}>{p.missing.length}</td>
                <td className="px-4 py-3">{p.postedToday ? <span className="text-emerald-700">Posted</span> : p.pendingToday ? <span className="text-amber-700">Not yet</span> : <span className="text-muted">-</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

    </div>
  );
}

export default function Updates() {
  const { user } = useSession();
  const toast = useToast();
  const manager = isManager(user);
  const [tabPick, setTab] = useState(manager ? 'team' : 'mine');
  const [view, setView] = useState('updates');
  const [range, setRange] = useState('week');
  const [person, setPerson] = useState('');
  const [filter, setFilter] = useState('all');
  const [team, setTeam] = useState(null);
  const [report, setReport] = useState(null);
  const [mine, setMine] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const [writing, setWriting] = useState(false);
  const [editing, setEditing] = useState(null);
  const [reminding, setReminding] = useState(false);
  const [settings, setSettings] = useState(null);
  const teamOpen = manager || !!settings?.teamVisible;
  const tab = teamOpen ? tabPick : 'mine';
  const today = ymd(new Date());
  const weekend = [0, 6].includes(new Date().getDay());

  const loadMine = useCallback(() => {
    listUpdates({ from: shift(-29), to: ymd(new Date()), userId: user.id }).then((r) => { setMine(r); setError(''); }).catch((err) => setError(err.message));
  }, [user.id]);
  const teamVisible = !!settings?.teamVisible;
  const loadTeam = useCallback(() => {
    const r = rangeOf(range);
    if (manager) {
      Promise.all([listUpdates(r), fetchReport({ ...r, today: ymd(new Date()) })])
        .then(([list, rep]) => { setTeam(list); setReport(rep); setError(''); })
        .catch((err) => setError(err.message));
    } else if (teamVisible) {
      listUpdates(r).then((list) => { setTeam(list); setError(''); }).catch((err) => setError(err.message));
    }
  }, [manager, teamVisible, range]);
  const loadSettings = useCallback(() => { getSettings().then(setSettings).catch(() => {}); }, []);
  useEffect(() => { loadSettings(); const t = setInterval(loadSettings, 60000); return () => clearInterval(t); }, [loadSettings]);
  useEffect(() => { loadMine(); }, [loadMine]);
  useEffect(() => { setTeam(null); setReport(null); loadTeam(); }, [loadTeam]);
  const refresh = () => { loadMine(); loadTeam(); };

  const mineByDay = useMemo(() => new Map((mine || []).map((u) => [u.date, u])), [mine]);
  const windowed = settings?.enabled;
  const isOpen = !settings || settings.state === 'open' || settings.state === 'off';
  const windowText = windowed ? `${fmtTime(settings.opensAt)} – ${fmtTime(settings.closesAt)}` : '';
  const canAdd = windowed ? !mineByDay.has(today) : !mineByDay.has(shift(0)) || !mineByDay.has(shift(-1));
  const needsToday = mine && !weekend && !mineByDay.has(today);

  const teamRows = useMemo(() => (team || []).filter((u) => (!person || u.person.id === person)
    && (filter === 'all' || (filter === 'blocked' ? u.blocked : !u.review && u.person.id !== user.id))), [team, person, filter, user.id]);
  const rows = tab === 'team' ? teamRows : mine;
  const people = useMemo(() => {
    if (report) return report.people.map((p) => ({ value: p.id, label: p.name }));
    const seen = new Map((team || []).map((u) => [u.person.id, u.person.name]));
    return [...seen].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [report, team]);

  const all = [...(team || []), ...(mine || [])];
  const openUpdate = open ? all.find((u) => u.id === open) : null;
  const patch = (u) => {
    setTeam((list) => list && list.map((x) => (x.id === u.id ? u : x)));
    setMine((list) => list && list.map((x) => (x.id === u.id ? u : x)));
    loadTeam();
  };
  const closeForm = () => { setWriting(false); setEditing(null); };
  const saved = () => { closeForm(); refresh(); };

  async function remind() {
    setReminding(true);
    try { const { sent } = await remindMissing(today); toast.success(sent ? `Reminder sent to ${sent} ${sent === 1 ? 'person' : 'people'}` : 'Nobody to remind'); }
    catch (err) { toast.error(err.message); } finally { setReminding(false); }
  }

  const t = report?.totals;
  const pending = (report?.people || []).filter((p) => p.pendingToday);
  const showSummary = tab === 'team' && view === 'summary';

  return (
    <>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl">Reports</h1>
            <p className="mt-1 text-sm text-muted">{tab === 'team' ? (manager ? 'Daily reports across the team.' : 'What everyone on the team worked on.') : 'Your daily reports.'}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {teamOpen && <div className="w-full sm:w-auto"><Segmented label="Show" value={tab} onChange={(v) => { setTab(v); setOpen(null); }} options={[['team', manager ? 'Team report' : 'Team reports'], ['mine', 'My reports']]} /></div>}
            {rows && rows.length > 0 && !showSummary && <button type="button" onClick={() => exportCsv(rows, `daily-updates-${today}`)} className="btn-line flex-1 whitespace-nowrap !py-2.5 text-[13px] sm:flex-none">Export CSV</button>}
            {canAdd && <button type="button" onClick={() => setWriting(true)} disabled={!isOpen} title={isOpen ? undefined : `Reports open ${windowText} (IST)`} className="btn-solid disabled:cursor-not-allowed disabled:opacity-50 flex-1 whitespace-nowrap !py-2.5 text-[13px] sm:flex-none"><PlusIcon /> Submit report</button>}
          </div>
        </div>

        {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}

        {needsToday && !writing && (
          <div className="flex flex-col gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/5 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[14px]"><span className="font-semibold">Today's report is not submitted yet.</span> <span className="text-muted">{windowed ? (settings.state === 'before' ? `Submissions open at ${fmtTime(settings.opensAt)} IST.` : settings.state === 'after' ? `The window closed at ${fmtTime(settings.closesAt)} IST.` : `Submit before ${fmtTime(settings.closesAt)} IST.`) : 'Add what you worked on.'}</span></p>
            {isOpen && <button type="button" onClick={() => setWriting(true)} className="btn-solid flex-none !py-2 text-[13px]">Submit today's report</button>}
          </div>
        )}

        {tab === 'team' && (
          <>
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <Segmented label="Period" value={range} onChange={setRange} options={RANGES} />
              {manager && <Segmented label="Page" value={view} onChange={setView} options={[['updates', 'Updates'], ['summary', 'Summary']]} />}
              {view === 'updates' && people.length > 1 && (
                <div className="w-full sm:w-56"><Select compact value={person} onChange={setPerson} aria-label="Filter by person" placeholder="All people" clearLabel="All people" options={people} /></div>
              )}
            </div>

            {t && (
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Posted today" value={weekend ? t.postedToday : `${t.postedToday} of ${t.people}`} />
                <Stat label="Updates in period" value={team ? team.length : 0} />
                <Stat label="Blocked" value={t.blocked} tone={t.blocked ? 'text-red-600' : ''} onClick={() => { setView('updates'); setFilter(filter === 'blocked' ? 'all' : 'blocked'); }} active={filter === 'blocked' && view === 'updates'} />
                <Stat label="Awaiting review" value={t.awaitingReview} onClick={() => { setView('updates'); setFilter(filter === 'pending' ? 'all' : 'pending'); }} active={filter === 'pending' && view === 'updates'} />
              </div>
            )}

            {pending.length > 0 && (
              <div className="flex flex-col gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/5 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="min-w-0 text-[14px]"><span className="font-semibold">Not posted today:</span> <span className="text-muted">{pending.slice(0, 6).map((p) => p.name).join(', ')}{pending.length > 6 ? ` and ${pending.length - 6} more` : ''}</span></p>
                <button type="button" onClick={remind} disabled={reminding} className="btn-line flex-none !py-2 text-[13px]">{reminding ? 'Sending…' : 'Send reminder'}</button>
              </div>
            )}

            {manager && view === 'updates' && (
              <Segmented label="Filter" value={filter} onChange={setFilter} options={FILTERS} />
            )}
          </>
        )}

        {showSummary
          ? (report ? <Summary report={report} onPerson={(id) => { setPerson(id); setView('updates'); }} /> : !error && <LoadingSkeleton variant="cards" />)
          : (
            <>
              {!rows && !error && <LoadingSkeleton />}
              {rows && rows.length === 0 && (
                <div className="rounded-2xl border border-line bg-surface p-10 text-center shadow-card">
                  <p className="font-display text-lg font-bold">No updates found</p>
                  <p className="mt-1 text-sm text-muted">{tab === 'mine' ? 'You have not posted anything yet.' : 'Nothing matches this period and filter.'}</p>
                </div>
              )}
              {rows && rows.length > 0 && <UpdatesTable rows={rows} showPerson={tab === 'team'} onOpen={setOpen} />}
            </>
          )}
      </div>

      {openUpdate && (
        <Suspense fallback={<Modal title="Report" onClose={() => setOpen(null)}><LoadingSkeleton variant="detail" count={2} label="Loading report…" className="px-6 py-4" /></Modal>}>
          <UpdateDetail key={openUpdate.id} update={openUpdate} me={user} onPatch={patch} canEdit={isOpen} onClose={() => setOpen(null)} onEdit={() => { setEditing(openUpdate); setOpen(null); }} />
        </Suspense>
      )}

      {(writing || editing) && (
        <Modal title={editing ? 'Edit your update' : 'New update'} subtitle={editing ? 'You can change this until the day ends.' : 'List the work you did, with its status.'} onClose={closeForm}>
          <Suspense fallback={<LoadingSkeleton variant="form" count={2} label="Loading form…" className="px-6 py-4" />}>
            <UpdateForm todayOnly={!!windowed} existing={mineByDay} editing={editing} onSaved={saved} onDeleted={saved} onCancel={closeForm} />
          </Suspense>
        </Modal>
      )}
    </>
  );
}
