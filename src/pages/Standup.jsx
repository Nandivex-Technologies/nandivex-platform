import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Avatar from '../components/Avatar.jsx';
import DatePicker from '../components/DatePicker.jsx';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import Pager, { usePaged } from '../components/Pager.jsx';
import { Thumb } from '../components/IssueImages.jsx';
import Modal from '../components/Modal.jsx';
import { isManager, isSuperAdmin, useSession } from '../lib/session.jsx';
import { getStandups } from '../lib/teamApi.js';

export const STATUSES = [['DONE', 'Done', 'bg-emerald-500/10 text-emerald-700'], ['IN_PROGRESS', 'In progress', 'bg-amber-500/10 text-amber-700'], ['BLOCKED', 'Blocked', 'bg-red-500/10 text-red-600']];
const card = 'rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6';
const SHOWN = 3;

/** The pictures attached to an update; one opens large. */
function Images({ images, compact = false }) {
  const [open, setOpen] = useState(null); // { url, name }
  const close = useCallback(() => setOpen(null), []);
  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Images{compact && images.length > 3 ? ` (${images.length})` : ''}</p>
      <ul className={`mt-2 grid gap-2 ${compact ? 'grid-cols-3' : 'grid-cols-2 gap-3 sm:grid-cols-3'}`}>
        {(compact ? images.slice(0, 3) : images).map((img, i) => (
          <li key={img.id} className="relative min-w-0">
            <Thumb path={`/standups/images/${img.id}`} name={img.name} onOpen={(url) => setOpen({ url, name: img.name })} />
            {compact && i === 2 && images.length > 3 && <span className="pointer-events-none absolute inset-0 grid place-items-center rounded-xl bg-night/60 text-sm font-bold text-white">+{images.length - 3}</span>}
          </li>
        ))}
      </ul>
      {open && (
        <Modal title={open.name} wide onClose={close}>
          <div className="min-h-0 overflow-auto p-4"><img src={open.url} alt={open.name} className="mx-auto max-w-full" /></div>
        </Modal>
      )}
    </div>
  );
}

/** The work done, what is next and what is in the way. `short` cuts it down to fit a card. */
function UpdateBody({ update, short }) {
  const heading = 'text-[11px] font-bold uppercase tracking-wide text-muted';
  const clamp = short ? 'truncate' : 'whitespace-pre-wrap break-words';
  const items = short ? update.items.slice(0, SHOWN) : update.items;
  return (
    <>
      {items.length > 0 && (
        <div>
          <p className={heading}>Work done</p>
          <ul className="mt-2 space-y-2">
            {items.map((item, i) => {
              const [, label, tone] = STATUSES.find(([key]) => key === item.status);
              return (
                <li key={i} className="flex items-start justify-between gap-3 text-[13.5px] leading-snug">
                  <span className={`min-w-0 ${short ? 'truncate' : 'break-words'}`}>{item.title}</span>
                  <span className={`flex-none rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${tone}`}>{label}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {update.plan && (
        <div>
          <p className={heading}>Next</p>
          <p className={`mt-1 text-[13.5px] leading-snug ${clamp}`}>{update.plan}</p>
        </div>
      )}
      {update.blockers && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/5 px-3 py-2">
          <p className="text-[11px] font-bold uppercase tracking-wide text-red-600">Blocked by</p>
          <p className={`mt-0.5 text-[13.5px] leading-snug ${clamp}`}>{update.blockers}</p>
        </div>
      )}
      {update.images.length > 0 && <Images images={update.images} compact={short} />}
    </>
  );
}

/* Cards in a grid are the same size and "View more" opens the whole update. `full` is for a card on its own: everything shows. */
function UpdateCard({ update, full = false }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const hidden = Math.max(0, update.items.length - SHOWN);
  const long = !full && (hidden > 0 || update.images.length > 0 || [update.plan, update.blockers, ...update.items.map((i) => i.title)].some((t) => t.length > 34 || t.includes('\n')));
  return (
    <article className={`flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card ${full ? '' : 'h-[23rem]'}`}>
      <header className="flex flex-none items-center gap-3 border-b border-line px-5 py-3.5">
        <span aria-hidden="true" className="grid h-10 w-10 flex-none place-items-center rounded-full bg-tint font-display text-base font-bold text-accent-dark">{update.name.trim()[0]?.toUpperCase()}</span>
        <div className="min-w-0">
          <h3 className="truncate text-[15px]">{update.name}</h3>
          <p className="truncate text-[12px] text-muted">{update.role}</p>
        </div>
      </header>
      <div className="min-h-0 flex-1 space-y-4 overflow-hidden px-5 py-4">
        <UpdateBody update={update} short={!full} />
      </div>
      {long && (
        <button type="button" onClick={() => setOpen(true)} className="flex-none px-5 pb-3.5 pt-1 text-left text-[13px] font-semibold text-accent hover:text-accent-dark">
          {hidden > 0 ? `View more (+${hidden})` : 'View more'}
        </button>
      )}
      {open && (
        <Modal title={update.name} subtitle={update.role} onClose={close}>
          <div className="min-h-0 space-y-5 overflow-y-auto px-6 py-5"><UpdateBody update={update} /></div>
        </Modal>
      )}
    </article>
  );
}

export default function Standup() {
  const { user } = useSession();
  const manager = isManager(user);
  const [date, setDate] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  // Managers keep their own update apart from the admin view of the team.
  const [scope, setScope] = useState('team'); // 'mine' | 'team'
  const writes = !isSuperAdmin(user);
  const own = manager && writes && scope === 'mine';
  const team = !!data && !own;
  // A day that is over can no longer be written: those without an update missed it.
  const past = data ? data.date < data.today : false;
  const updates = (own ? data?.updates.filter((u) => u.userId === user.id) : data?.updates) ?? [];

  const paged = usePaged(updates, 12, `${data?.date}-${scope}`);
  const load = useCallback(() => getStandups(date).then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message)), [date]);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl">Daily standup</h1>
          <p className="mt-1 text-sm text-muted">At the end of the day: what you did, what is next, and what is in the way.</p>
        </div>
        {data && writes && <Link to="/standup/write" className="btn-solid w-full justify-center sm:w-auto">{data.mine ? 'Edit my update' : 'Write my update'}</Link>}
      </div>
      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {!data && !error && <LoadingSkeleton />}
      {data && (
        <>
          {/* One panel for what to look at: whose, which day, who can see it, and who is yet to write. */}
          <section className="rounded-2xl border border-line bg-surface shadow-card">
            <div className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
              {manager && writes ? (
                <div className="flex w-full rounded-full bg-soft p-1 sm:w-72" role="group" aria-label="Which updates">
                  {[['mine', 'My standup'], ['team', 'Admin: team']].map(([key, label]) => (
                    <button key={key} type="button" aria-pressed={scope === key} onClick={() => setScope(key)}
                      className={`flex-1 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-semibold transition ${scope === key ? 'bg-accent text-white' : 'text-muted hover:text-accent'}`}>{label}</button>
                  ))}
                </div>
              ) : <h2 className="text-base">{team ? 'Team updates' : 'My update'}</h2>}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
                <DatePicker value={data.date} onChange={(v) => setDate(v)} max={data.today} className="w-full sm:w-48" />
              </div>
            </div>
            {team && (
              <div className="flex flex-col gap-3 border-t border-line px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
                <div className="flex flex-none items-center gap-2">
                  <span className="flex items-center gap-2 rounded-xl bg-emerald-500/10 px-3 py-1.5">
                    <span className="font-display text-xl font-extrabold leading-none tabular-nums text-emerald-600">{data.updates.length}</span>
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">Submitted</span>
                  </span>
                  {data.missing.length > 0 && (
                    <span className={`flex items-center gap-2 rounded-xl px-3 py-1.5 ${past ? 'bg-red-500/10' : 'bg-amber-500/10'}`}>
                      <span className={`font-display text-xl font-extrabold leading-none tabular-nums ${past ? 'text-red-600' : 'text-amber-600'}`}>{data.missing.length}</span>
                      <span className={`text-[11px] font-semibold uppercase tracking-wide ${past ? 'text-red-700' : 'text-amber-700'}`}>{past ? 'Missed' : 'Pending'}</span>
                    </span>
                  )}
                </div>
                {data.missing.length > 0 && (
                  <ul className="flex min-w-0 flex-wrap gap-2" aria-label={past ? 'Missed' : 'Not submitted'}>
                    {(data.missingPeople ?? data.missing.map((name) => ({ name }))).map((p, i) => (
                      <li key={`${p.id ?? p.name}-${i}`} title={p.name} className={`rounded-full p-0.5 ring-2 ${past ? 'ring-red-500/40' : 'ring-amber-500/40'}`}>
                        <Avatar user={p} path={`/employees/${p.id}/photo`} defer className={`grid h-9 w-9 place-items-center overflow-hidden rounded-full text-sm font-bold ${past ? 'bg-red-500/15 text-red-600' : 'bg-amber-500/20 text-amber-700'}`} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>
          {updates.length === 0
            ? <p className={`${card} text-center text-sm text-muted`}>No updates for this day.</p>
            : <>
                <div className={`grid gap-4 ${own ? '' : 'md:grid-cols-2 xl:grid-cols-3'}`}>{paged.rows.map((u) => <UpdateCard key={u.id} update={u} full={own} />)}</div>
                <Pager {...paged} />
              </>}
        </>
      )}
    </div>
  );
}
