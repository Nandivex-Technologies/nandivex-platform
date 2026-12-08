import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getPayments } from '../lib/paymentsApi.js';
import { getStandups, listIssues, listSuggestions } from '../lib/teamApi.js';
import { statusOf } from '../lib/taskRules.js';
import { StatsTiles, taskStats } from './tasks/PersonTasks.jsx';

/* Home page charts for managers, drawn with plain SVG and CSS so no chart library is needed.
   Every value is also written out, so nothing depends on colour alone. */

const TASK_PARTS = [['pending', 'Pending', '#3b82f6'], ['missed', 'Overdue', '#dc2626'], ['rejected', 'Sent back', '#f59e0b'], ['submitted', 'In review', '#8b5cf6'], ['approved', 'Approved', '#059669']];
// A time as its India date, so a month starts and ends where the team's does.
const istDate = (time) => new Date(time + 5.5 * 3600 * 1000);

function Card({ title, note, to, link = 'View all', children }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-5 shadow-card">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base">{title}</h2>
          {note && <p className="mt-0.5 text-[13px] text-muted">{note}</p>}
        </div>
        <Link to={to} className="flex-none text-[13px] font-semibold text-accent hover:text-accent-dark">{link}</Link>
      </div>
      {children}
    </section>
  );
}

const Empty = ({ children }) => <p className="py-8 text-center text-sm text-muted">{children}</p>;

/** A ring split by share, with the total in the middle. */
function Donut({ title, parts, items, to, link }) {
  if (!items) return <Card title={title} to={to} link={link}><Empty>Loading…</Empty></Card>;
  const rows = parts.map(([key, label, color]) => ({ key, label, color, value: items.filter((s) => s === key).length }));
  const total = rows.reduce((n, r) => n + r.value, 0);
  let used = 0;
  return (
    <Card title={title} to={to} link={link}>
      {!total ? <Empty>Nothing yet.</Empty> : (
        <div className="flex flex-wrap items-center justify-center gap-6">
          <svg viewBox="0 0 42 42" className="sweep-in h-36 w-36 flex-none" role="img" aria-label={rows.map((r) => `${r.label} ${r.value}`).join(', ')}>
            {rows.filter((r) => r.value).map((r) => {
              const share = (r.value / total) * 100;
              const arc = <circle key={r.key} cx="21" cy="21" r="15.915" fill="none" stroke={r.color} strokeWidth="6" strokeDasharray={`${share} ${100 - share}`} strokeDashoffset={25 - used} data-tip={`${r.label}
${r.value} of ${total} (${Math.round(share)}%)`} />;
              used += share;
              return arc;
            })}
            <text x="21" y="21" textAnchor="middle" dominantBaseline="central" fill="currentColor" fontSize="8" fontWeight="800">{total}</text>
          </svg>
          <ul className="min-w-[10rem] flex-1 space-y-1.5">
            {rows.map((r) => (
              <li key={r.key} className="flex items-center gap-2 text-[13px]">
                <span aria-hidden="true" className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: r.color }} />
                <span className="min-w-0 flex-1 truncate text-muted">{r.label}</span>
                <span className="font-semibold tabular-nums">{r.value}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

const dayOf = (iso) => istDate(Date.parse(iso)).toISOString().slice(0, 10);

/** Tasks given and approved in each of the last four weeks, as pairs of bars with their numbers on top. */
function WeeklyTasks({ tasks }) {
  const card = { title: 'Tasks given and approved', to: '/tasks', link: 'All tasks' };
  if (!tasks) return <Card {...card}><Empty>Loading…</Empty></Card>;
  const daysAgo = (iso) => Math.round((Date.parse(dayOf(new Date().toISOString())) - Date.parse(dayOf(iso))) / 86400000);
  const weeks = ['3 weeks ago', '2 weeks ago', 'Last week', 'This week'].map((label, i) => {
    const inWeek = (iso) => !!iso && Math.floor(daysAgo(iso) / 7) === 3 - i;
    return {
      label,
      given: tasks.filter((t) => inWeek(t.assignedAt)).length,
      done: tasks.filter((t) => t.status === 'approved' && inWeek(t.completedAt)).length,
    };
  });
  const top = Math.max(...weeks.flatMap((w) => [w.given, w.done]), 1);
  const bar = (value, color) => (
    <span className="flex h-full w-7 flex-col items-center justify-end gap-1">
      <span className="text-[12px] font-semibold tabular-nums">{value}</span>
      <span className={`grow-y w-full rounded-t-md ${color}`} style={{ height: `${Math.max((value / top) * 80, 2)}%` }} />
    </span>
  );
  return (
    <Card {...card}>
      <div className="mb-3 flex gap-5 text-[13px] text-muted">
        <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-accent" />Given</span>
        <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-emerald-600" />Approved</span>
      </div>
      <ul className="flex gap-2">
        {weeks.map((w) => (
          <li key={w.label} className="min-w-0 flex-1" aria-label={`${w.label}: ${w.given} given, ${w.done} approved`}>
            <div className="flex h-36 items-end justify-center gap-1 border-b border-line">
              {bar(w.given, 'bg-accent')}
              {bar(w.done, 'bg-emerald-600')}
            </div>
            <p className="mt-2 text-center text-[11px] text-muted">{w.label}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** A half-circle meter: how many approved tasks were finished by their due date. */
function OnTimeGauge({ tasks }) {
  const card = { title: 'Finished on time', to: '/admin/reports', link: 'Reports' };
  if (!tasks) return <Card {...card}><Empty>Loading…</Empty></Card>;
  const done = tasks.filter((t) => t.status === 'approved' && t.dueDate && t.completedAt);
  const onTime = done.filter((t) => dayOf(t.completedAt) <= t.dueDate).length;
  const pct = done.length ? Math.round((onTime / done.length) * 100) : 0;
  const color = pct >= 80 ? '#059669' : pct >= 50 ? '#f59e0b' : '#dc2626';
  return (
    <Card {...card}>
      {!done.length ? <Empty>No approved tasks with a due date yet.</Empty> : (
        <>
          <svg viewBox="0 0 100 56" className="mx-auto w-full max-w-[16rem]" role="img" aria-label={`${pct}% finished on time`}>
            <path d="M10 50 A40 40 0 0 1 90 50" fill="none" className="stroke-line" strokeWidth="10" strokeLinecap="round" />
            {pct > 0 && <path d="M10 50 A40 40 0 0 1 90 50" fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" pathLength="100" strokeDasharray={`${pct} 100`} />}
            <text x="50" y="48" textAnchor="middle" fill="currentColor" fontSize="16" fontWeight="800">{pct}%</text>
          </svg>
          <p className="mt-2 text-center text-[13px] text-muted">{onTime} on time, {done.length - onTime} late</p>
        </>
      )}
    </Card>
  );
}

/** A progress ring, the two counts, and the faces of those yet to write. Stays small however large the team grows. */
function StandupMeter({ data }) {
  const card = { title: "Today's standup", to: '/standup', link: 'Open standup' };
  if (!data) return <Card {...card}><Empty>Loading…</Empty></Card>;
  const missing = data.missing ?? [];
  const written = (data.updates ?? []).length;
  const total = written + missing.length;
  const pct = total ? Math.round((written / total) * 100) : 0;
  const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('');
  return (
    <Card {...card}>
      {!total ? <Empty>No one to write yet.</Empty> : (
        <>
          <div className="flex flex-wrap items-center justify-center gap-5">
            <svg viewBox="0 0 42 42" className="sweep-in h-36 w-36 flex-none" role="img" aria-label={`${written} of ${total} written`}>
              <circle cx="21" cy="21" r="15.915" fill="none" className="stroke-line" strokeWidth="4" />
              {pct > 0 && <circle cx="21" cy="21" r="15.915" fill="none" stroke="#059669" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${pct} ${100 - pct}`} strokeDashoffset="25" />}
              <text x="21" y="20" textAnchor="middle" fill="currentColor" fontSize="8" fontWeight="800">{pct}%</text>
              <text x="21" y="27" textAnchor="middle" fill="currentColor" fontSize="3.6" opacity="0.6">written</text>
            </svg>
            <div className="grid min-w-[8rem] flex-1 gap-2">
              <div className="rounded-xl bg-emerald-500/10 px-4 py-2"><p className="font-display text-2xl font-extrabold text-emerald-600">{written}</p><p className="text-[12px] text-muted">Written</p></div>
              <div className="rounded-xl bg-amber-500/10 px-4 py-2"><p className="font-display text-2xl font-extrabold text-amber-600">{missing.length}</p><p className="text-[12px] text-muted">Pending</p></div>
            </div>
          </div>
          {missing.length > 0 ? (
            <div className="mt-5 border-t border-line pt-4">
              <p className="mb-2 text-[12px] text-muted">Yet to write</p>
              <ul className="flex pl-2" aria-label="Not written yet">
                {missing.slice(0, 7).map((name, i) => (
                  <li key={`${name}-${i}`} title={name} aria-label={name} className="-ml-2 grid h-9 w-9 place-items-center rounded-full bg-accent text-[12px] font-bold text-white ring-2 ring-surface">{initials(name)}</li>
                ))}
                {missing.length > 7 && <li className="-ml-2 grid h-9 w-9 place-items-center rounded-full bg-soft text-[12px] font-bold text-muted ring-2 ring-surface">+{missing.length - 7}</li>}
              </ul>
            </div>
          ) : <p className="mt-5 text-center text-sm font-semibold text-emerald-600">Everyone has written today.</p>}
        </>
      )}
    </Card>
  );
}

/** Where the unfinished issues are: the totals, one strip showing each area's share, and the busiest areas.
    Everything past the top four is added up as one, so a hundred areas take no more room than five. */
const AREA_COLORS = ['#7c3aed', '#2563eb', '#0d9488', '#d97706', '#94a3b8'];

function IssuesByArea({ issues }) {
  const card = { title: 'Open issues by area', to: '/issues', link: 'All issues' };
  if (!issues) return <Card {...card}><Empty>Loading…</Empty></Card>;
  const live = issues.filter((i) => i.status !== 'closed');
  const counts = new Map();
  for (const i of live) counts.set(i.area, (counts.get(i.area) ?? 0) + 1);
  const all = [...counts].sort((a, b) => b[1] - a[1]);
  const rows = all.slice(0, 4);
  const rest = all.slice(4);
  if (rest.length) rows.push([`${rest.length} other ${rest.length === 1 ? 'area' : 'areas'}`, rest.reduce((n, [, v]) => n + v, 0)]);
  const open = live.filter((i) => i.status === 'open').length;
  return (
    <Card {...card}>
      {!live.length ? <Empty>No open issues.</Empty> : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-gradient-to-br from-red-500/15 to-red-500/5 px-4 py-3"><p className="font-display text-3xl font-extrabold text-red-600">{open}</p><p className="text-[12px] text-muted">Open</p></div>
            <div className="rounded-xl bg-gradient-to-br from-amber-500/20 to-amber-500/5 px-4 py-3"><p className="font-display text-3xl font-extrabold text-amber-600">{live.length - open}</p><p className="text-[12px] text-muted">Waiting for approval</p></div>
          </div>
          <div className="grow-x mt-4 flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
            {rows.map(([area, value], i) => <span key={area} data-tip={`${area}
${value} of ${live.length} issues`} style={{ flexGrow: value, background: AREA_COLORS[i] }} />)}
          </div>
          <ul className="mt-3 divide-y divide-line">
            {rows.map(([area, value], i) => (
              <li key={area} className="flex items-center gap-2.5 py-2 text-[13px]">
                <span aria-hidden="true" className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: AREA_COLORS[i] }} />
                <span className="min-w-0 flex-1 truncate">{area}</span>
                <span className="font-semibold tabular-nums">{value}</span>
                <span className="w-10 text-right text-[12px] tabular-nums text-muted">{Math.round((value / live.length) * 100)}%</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

/** Money received in each of the last six months. */
function SalesChart({ payments }) {
  if (!payments) return <Card title="Sales, last 6 months" to="/admin/payments" link="All payments"><Empty>Loading…</Empty></Card>;
  const now = istDate(Date.now());
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1));
    return { key: d.toISOString().slice(0, 7), label: d.toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' }), value: 0 };
  });
  for (const p of payments) {
    const month = p.paid && months.find((m) => m.key === istDate(Date.parse(p.createdAt)).toISOString().slice(0, 7));
    if (month) month.value += p.amount;
  }
  const money = (n) => `₹${n.toLocaleString('en-IN')}`;
  const total = months.reduce((n, m) => n + m.value, 0);
  const current = months[5].value;
  const previous = months[4].value;
  const change = previous ? Math.round(((current - previous) / previous) * 100) : null;
  // A round number above the best month, so the grid lines read cleanly.
  const best = Math.max(...months.map((m) => m.value), 1);
  const step = 10 ** Math.floor(Math.log10(best));
  const top = Math.ceil(best / step) * step;
  return (
    <Card title="Sales, last 6 months" to="/admin/payments" link="All payments">
      <div className="mb-4 flex flex-wrap items-end gap-x-8 gap-y-2">
        <div>
          <p className="text-[12px] text-muted">This month</p>
          <p className="font-display text-2xl font-extrabold">
            {money(current)}
            {change !== null && <span className={`ml-2 align-middle text-[12px] font-semibold ${change < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{change < 0 ? '▼' : '▲'} {Math.abs(change)}% vs last month</span>}
          </p>
        </div>
        <div>
          <p className="text-[12px] text-muted">6 months</p>
          <p className="font-display text-2xl font-extrabold">{money(total)}</p>
        </div>
      </div>
      {total > 0 && (
        <ul className="mb-5 flex flex-wrap gap-x-5 gap-y-1 text-[13px]" aria-label="6 month sales by product">
          {[...new Set(payments.map((p) => p.product))].map((product) => {
            const value = payments.filter((p) => p.paid && p.product === product && months.some((m) => m.key === istDate(Date.parse(p.createdAt)).toISOString().slice(0, 7))).reduce((n, p) => n + p.amount, 0);
            return <li key={product}><span className="text-muted">{product}</span> <span className="font-semibold tabular-nums">{money(value)} ({Math.round((value / total) * 100)}%)</span></li>;
          })}
        </ul>
      )}
      {!total ? <Empty>No sales yet.</Empty> : (
        <>
          <div className="relative h-36">
            {[1, 0.5, 0].map((at) => (
              <div key={at} aria-hidden="true" className="absolute inset-x-0 flex items-center gap-2" style={{ bottom: `${at * 100}%`, transform: 'translateY(50%)' }}>
                <span className="w-12 flex-none text-right text-[10px] tabular-nums text-muted">{money(Math.round(top * at))}</span>
                <span className="flex-1 border-t border-dashed border-line" />
              </div>
            ))}
            <ul className="absolute inset-y-0 left-14 right-0 flex items-end gap-2 sm:gap-4">
              {months.map((m, i) => (
                <li key={m.key} className="group relative flex h-full flex-1 items-end justify-center" data-tip={`${m.label}
${money(m.value)}`}>
                  <span className={`grow-y relative w-full max-w-[44px] rounded-t-lg transition ${i === 5 ? 'bg-accent' : 'bg-accent/40 group-hover:bg-accent/70'}`} style={{ height: `${(m.value / top) * 100}%` }}>
                    {m.value > 0 && <span className="absolute -top-4 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] font-semibold tabular-nums">{money(m.value)}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div aria-hidden="true" className="ml-14 mt-2 flex gap-2 sm:gap-4">
            {months.map((m) => <span key={m.key} className="flex-1 text-center text-[12px] text-muted">{m.label}</span>)}
          </div>
        </>
      )}
    </Card>
  );
}

/** Issues this person raised and fixed. A fix counts once the one who raised the issue approves it. */
function MyIssues({ issues, userId }) {
  const card = { title: 'My issue contributions', to: '/issues', link: 'All issues' };
  if (!issues) return <Card {...card}><Empty>Loading…</Empty></Card>;
  const raised = issues.filter((i) => i.reporterId === userId);
  const fixed = issues.filter((i) => i.fixerId === userId && i.status === 'closed');
  const waiting = issues.filter((i) => i.fixerId === userId && i.status === 'review').length;
  const now = istDate(Date.now());
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1));
    const key = d.toISOString().slice(0, 7);
    const inMonth = (iso) => !!iso && dayOf(iso).startsWith(key);
    return {
      key,
      label: d.toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' }),
      raised: raised.filter((x) => inMonth(x.createdAt)).length,
      fixed: fixed.filter((x) => inMonth(x.closedAt)).length,
    };
  });
  const top = Math.max(...months.flatMap((m) => [m.raised, m.fixed]), 1);
  const tile = (value, label, bg, text) => (
    <div className={`rounded-xl px-3 py-3 ${bg}`}><p className={`font-display text-3xl font-extrabold ${text}`}>{value}</p><p className="text-[12px] text-muted">{label}</p></div>
  );
  return (
    <Card {...card}>
      <div className="grid grid-cols-3 gap-2">
        {tile(fixed.length, 'Fixed', 'bg-emerald-500/10', 'text-emerald-600')}
        {tile(raised.length, 'Raised', 'bg-accent/10', 'text-accent')}
        {tile(waiting, 'In approval', 'bg-amber-500/10', 'text-amber-600')}
      </div>
      <ul className="mt-4 flex gap-2">
        {months.map((m) => (
          <li key={m.key} className="min-w-0 flex-1" aria-label={`${m.label}: ${m.fixed} fixed, ${m.raised} raised`} data-tip={`${m.label}\n${m.fixed} fixed, ${m.raised} raised`}>
            <div className="flex h-20 items-end justify-center gap-0.5 border-b border-line">
              <span className="grow-y w-2.5 rounded-t bg-emerald-600" style={{ height: `${(m.fixed / top) * 100}%` }} />
              <span className="grow-y w-2.5 rounded-t bg-accent" style={{ height: `${(m.raised / top) * 100}%` }} />
            </div>
            <p className="mt-1.5 text-center text-[11px] text-muted">{m.label}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Ideas this person shared and how many were accepted. Rejected ones are not counted anywhere. */
function MyIdeas({ ideas, userId }) {
  const card = { title: 'My idea contributions', to: '/suggestions', link: 'All ideas' };
  if (!ideas) return <Card {...card}><Empty>Loading…</Empty></Card>;
  const shared = ideas.filter((i) => i.authorId === userId);
  const accepted = shared.filter((i) => i.status === 'accepted');
  const now = istDate(Date.now());
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1));
    const key = d.toISOString().slice(0, 7);
    const inMonth = (iso) => !!iso && dayOf(iso).startsWith(key);
    return {
      key,
      label: d.toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' }),
      shared: shared.filter((x) => inMonth(x.createdAt)).length,
      accepted: accepted.filter((x) => inMonth(x.decidedAt)).length,
    };
  });
  const top = Math.max(...months.flatMap((m) => [m.shared, m.accepted]), 1);
  const tile = (value, label, bg, text) => (
    <div className={`rounded-xl px-3 py-3 ${bg}`}><p className={`font-display text-3xl font-extrabold ${text}`}>{value}</p><p className="text-[12px] text-muted">{label}</p></div>
  );
  return (
    <Card {...card}>
      <div className="grid grid-cols-3 gap-2">
        {tile(accepted.length, 'Accepted', 'bg-emerald-500/10', 'text-emerald-600')}
        {tile(shared.length, 'Shared', 'bg-accent/10', 'text-accent')}
        {tile(shared.length - accepted.length, 'Waiting', 'bg-amber-500/10', 'text-amber-600')}
      </div>
      <ul className="mt-4 flex gap-2">
        {months.map((m) => (
          <li key={m.key} className="min-w-0 flex-1" aria-label={`${m.label}: ${m.accepted} accepted, ${m.shared} shared`} data-tip={`${m.label}\n${m.accepted} accepted, ${m.shared} shared`}>
            <div className="flex h-20 items-end justify-center gap-0.5 border-b border-line">
              <span className="grow-y w-2.5 rounded-t bg-emerald-600" style={{ height: `${(m.accepted / top) * 100}%` }} />
              <span className="grow-y w-2.5 rounded-t bg-accent" style={{ height: `${(m.shared / top) * 100}%` }} />
            </div>
            <p className="mt-1.5 text-center text-[11px] text-muted">{m.label}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Which of the last 14 days this person wrote a standup. */
function MyStandups({ data }) {
  const card = { title: 'My standups', note: 'Last 14 days', to: '/standup', link: 'Open standup' };
  if (!data?.today) return <Card {...card}><Empty>{data ? 'Could not load.' : 'Loading…'}</Empty></Card>;
  const written = new Set(data.myDays ?? []);
  const days = Array.from({ length: 14 }, (_, i) => new Date(Date.parse(data.today) - (13 - i) * 86400000));
  return (
    <Card {...card}>
      <p className="font-display text-3xl font-extrabold text-emerald-600">{written.size}<span className="ml-2 text-sm font-semibold text-muted">{written.size === 1 ? 'day' : 'days'} written</span></p>
      <ul className="mt-4 grid grid-cols-7 gap-2">
        {days.map((d) => {
          const done = written.has(d.toISOString().slice(0, 10));
          const label = `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })}: ${done ? 'written' : 'not written'}`;
          return <li key={d.getTime()} aria-label={label} data-tip={label} className={`grid h-9 place-items-center rounded-lg text-[12px] font-semibold ${done ? 'bg-emerald-600 text-white' : 'bg-soft text-muted'}`}>{d.getUTCDate()}</li>;
        })}
      </ul>
    </Card>
  );
}

/** Work marked done in the standups of the last 14 days, a bar for each day. */
function MyWork({ data }) {
  const card = { title: 'Work completed', note: 'From standups, last 14 days', to: '/standup', link: 'Open standup' };
  if (!data?.myWork) return <Card {...card}><Empty>{data ? 'Could not load.' : 'Loading…'}</Empty></Card>;
  const done = new Map(data.myWork.map((d) => [d.date, d.done]));
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(Date.parse(data.today) - (13 - i) * 86400000);
    return { day: d.getUTCDate(), label: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }), value: done.get(d.toISOString().slice(0, 10)) ?? 0 };
  });
  const total = days.reduce((n, d) => n + d.value, 0);
  const top = Math.max(...days.map((d) => d.value), 1);
  return (
    <Card {...card}>
      <p className="font-display text-3xl font-extrabold text-emerald-600">{total}<span className="ml-2 text-sm font-semibold text-muted">{total === 1 ? 'piece' : 'pieces'} of work done</span></p>
      <ul className="mt-4 flex gap-1">
        {days.map((d) => (
          <li key={d.label} className="min-w-0 flex-1" aria-label={`${d.label}: ${d.value} done`} data-tip={`${d.label}\n${d.value} done`}>
            <div className="flex h-24 flex-col items-center justify-end gap-1 border-b border-line">
              {d.value > 0 && <span className="text-[11px] font-semibold tabular-nums">{d.value}</span>}
              <span className="grow-y w-full max-w-[28px] rounded-t-md bg-emerald-600" style={{ height: `${(d.value / top) * 75}%` }} />
            </div>
            <p className="mt-1.5 text-center text-[11px] text-muted">{d.day}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** A person's own work on the home page. Task cards only for those who can be given tasks. */
export function MyCharts({ userId, tasks, withTasks }) {
  const [issues, setIssues] = useState(null);
  const [standup, setStandup] = useState(null);
  const [ideas, setIdeas] = useState(null);
  useEffect(() => {
    listIssues().then((d) => setIssues(d.issues)).catch(() => setIssues([]));
    getStandups().then(setStandup).catch(() => setStandup({}));
    listSuggestions().then((d) => setIdeas(d.suggestions)).catch(() => setIdeas([]));
  }, []);
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2 lg:[&>*:last-child:nth-child(odd)]:col-span-2">
        <MyIssues issues={issues} userId={userId} />
        <MyIdeas ideas={ideas} userId={userId} />
        <MyStandups data={standup} />
        <MyWork data={standup} />
      </div>
      {withTasks && tasks && <Card title="My tasks" to="/tasks" link="Open my tasks"><StatsTiles stats={taskStats(tasks)} /></Card>}
    </div>
  );
}

export default function HomeCharts({ tasks }) {
  const [issues, setIssues] = useState(null);
  const [payments, setPayments] = useState(null);
  const [standup, setStandup] = useState(null);
  useEffect(() => {
    listIssues().then((d) => setIssues(d.issues)).catch(() => setIssues([]));
    getStandups().then(setStandup).catch(() => setStandup({}));
    getPayments().then(setPayments).catch(() => setPayments([]));
  }, []);
  const live = tasks && tasks.filter((t) => !t.scheduledAt);
  return (
    <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
      <Donut title="Tasks by status" to="/tasks" link="All tasks" parts={TASK_PARTS} items={live && live.map(statusOf)} />
      <WeeklyTasks tasks={live} />
      <OnTimeGauge tasks={live} />
      <StandupMeter data={standup} />
      <IssuesByArea issues={issues} />
      <SalesChart payments={payments} />
    </div>
  );
}
