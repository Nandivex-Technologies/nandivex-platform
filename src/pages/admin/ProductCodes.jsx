import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import LoadingSkeleton from '../../components/LoadingSkeleton.jsx';
import Pager, { usePaged } from '../../components/Pager.jsx';
import Dialog from '../../components/admin/Dialog.jsx';
import DatePicker from '../../components/DatePicker.jsx';
import { useToast } from '../../components/Toast.jsx';
import { productCodesApi } from '../../lib/productCodesApi.js';

const icon = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
const TrashIcon = () => <svg {...icon}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>;
const CopyIcon = () => <svg {...icon}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></svg>;

const when = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '-');

const dateOf = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const timeOf = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
/** Date on one line, time under it; neither wraps. */
const Stamp = ({ iso }) => (iso ? <><span className="block whitespace-nowrap">{dateOf(iso)}</span><span className="block whitespace-nowrap text-xs text-muted">{timeOf(iso)}</span></> : <span className="text-muted">-</span>);
/** State of a code: green in use, amber unused, red when revoked or the paid period has ended. */
const tone = (c, left) => {
  if (c.revokedAt) return { dot: 'bg-red-500', badge: 'bg-red-500/10 text-red-700', label: 'Revoked' };
  if (left !== null && left < 0) return { dot: 'bg-red-500', badge: 'bg-red-500/10 text-red-700', label: 'Expired' };
  if (c.used) return { dot: 'bg-emerald-500', badge: 'bg-emerald-500/10 text-emerald-700', label: 'In use' };
  return { dot: 'bg-amber-500', badge: 'bg-amber-400/20 text-amber-800', label: 'Unused' };
};
const card = 'rounded-2xl border border-line bg-surface shadow-card';
const initials = (name) => (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

/** What changed in one version, and its APK. */
function ReleaseCard({ release, badge, className = '', children }) {
  return (
    <li className={`${card} flex flex-col p-4 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-display text-xl font-extrabold tabular-nums">v{release.version}</span>
        {badge}
      </div>
      {release.date && <p className="text-[12px] text-muted">{dateOf(`${release.date}T12:00:00+05:30`)}</p>}
      <ul className="mb-4 mt-3 flex-1 space-y-1.5 border-t border-line pt-3">
        {release.notes.map((note) => (
          <li key={note} className="flex gap-2 text-[13px] leading-snug">
            <span aria-hidden="true" className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
            {note}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <a href={release.apkUrl} download className="btn-line !px-4 !py-2 text-[13px]">Download APK</a>
        {children}
      </div>
    </li>
  );
}

/** The build waiting to be tested, if any, then the last three released versions. */
function Releases({ board, failed, onRelease, onDiscard }) {
  if (failed) return <p className={`${card} p-4 text-sm text-muted`}>{failed}</p>;
  if (!board) return <LoadingSkeleton />;
  const { releases, testing } = board;
  if (!testing && releases.length === 0) return <p className={`${card} p-4 text-sm text-muted`}>No release is published yet.</p>;
  return (
    <div className="space-y-4">
      {testing && (
        <section className="space-y-2">
          <h2 className="text-lg">Waiting for your test</h2>
          <p className="text-[13px] text-muted">No user gets this version yet. Download it, install it on your phone and check it, then release it.</p>
          <ol>
            <ReleaseCard release={testing} className="!border-amber-400 !bg-amber-50"
              badge={<span className="rounded-full bg-amber-400/30 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">Testing</span>}>
              <button type="button" onClick={() => onRelease(testing.version)} className="btn-solid !px-4 !py-2 text-[13px]">Release to all users</button>
              <button type="button" onClick={() => onDiscard(testing.version)} className="btn-line !px-4 !py-2 text-[13px] !text-red-600">Delete</button>
            </ReleaseCard>
          </ol>
        </section>
      )}
      <section className="space-y-2">
        <h2 className="text-lg">Released</h2>
        <ol className="grid gap-3 md:grid-cols-3">
          {releases.map((r, n) => (
            <ReleaseCard key={r.version} release={r} className={n === 0 ? '!border-accent/50 ring-1 ring-accent/20' : ''}
              badge={n === 0 && <span className="rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-bold text-white">Live</span>} />
          ))}
        </ol>
      </section>
    </div>
  );
}

const COUNTRIES = ['IN +91', 'US +1', 'CA +1', 'GB +44', 'AE +971', 'SA +966', 'SG +65', 'AU +61', 'DE +49', 'FR +33', 'NP +977', 'BD +880', 'LK +94', 'PK +92', 'MY +60', 'JP +81', 'CN +86', 'RU +7', 'ZA +27', 'NG +234', 'BR +55'];

/** Country code dropdown: a styled list instead of the browser's own popup, like the website's forms. */
function DialSelect({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef(null);
  useEffect(() => {
    const onDown = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);
  const choose = (o) => { onChange(o); setOpen(false); };
  function onKey(e) {
    if (e.key === 'Escape') { setOpen(false); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) { setActive(COUNTRIES.indexOf(value)); setOpen(true); return; }
      setActive((i) => (e.key === 'ArrowDown' ? Math.min(i + 1, COUNTRIES.length - 1) : Math.max(i - 1, 0)));
    } else if ((e.key === 'Enter' || e.key === ' ') && open) {
      e.preventDefault();
      choose(COUNTRIES[active]);
    }
  }
  return (
    <div ref={box} className="relative w-[7.5rem] shrink-0">
      <button type="button" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-label="Country code" onClick={() => { setActive(COUNTRIES.indexOf(value)); setOpen((o) => !o); }} onKeyDown={onKey} className={`flex w-full items-center justify-between gap-2 rounded-xl border bg-surface px-3 py-2.5 text-left text-sm ${open ? 'border-accent ring-4 ring-accent/15' : 'border-line'}`}>
        <span className="truncate">{value}</span>
        <svg aria-hidden="true" viewBox="0 0 20 20" className={`h-4 w-4 flex-none text-muted transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 8 5 5 5-5" /></svg>
      </button>
      {open && (
        <ul role="listbox" className="absolute left-0 z-30 mt-2 max-h-64 w-40 overflow-auto rounded-2xl border border-line bg-surface p-1.5 shadow-lg">
          {COUNTRIES.map((o, i) => (
            <li key={o} role="option" aria-selected={o === value} onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); choose(o); }} className={`flex cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-sm ${i === active ? 'bg-accent/10' : ''} ${o === value ? 'font-semibold' : ''}`}>
              {o}
              {o === value && <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4 flex-none text-accent" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
const daysLeft = (iso) => (iso ? Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000) : null);

/** Today in India as YYYY-MM-DD, the earliest last day an offer can have. */
const today = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);

const Fact = ({ label, children }) => (
  <div className="min-w-0">
    <dt className="text-[11.5px] text-muted">{label}</dt>
    <dd className="break-words font-semibold">{children}</dd>
  </div>
);

/** Activation codes, price and offers of one app sold with codes. One code works on one phone. */
export default function ProductCodes({ product, name }) {
  const toast = useToast();
  const codesApi = useMemo(() => productCodesApi(product), [product]);
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [section, setSection] = useState('users');
  const [dial, setDial] = useState('IN +91');
  const [person, setPerson] = useState({ name: '', email: '', phone: '', validDays: '' });
  const setField = (key) => (e) => setPerson((p) => ({ ...p, [key]: e.target.value }));
  const [fresh, setFresh] = useState([]);
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);

  const [price, setPrice] = useState('');
  const [days, setDays] = useState('');
  const [offerPrice, setOfferPrice] = useState('');
  const [offerEnds, setOfferEnds] = useState('');
  const [livePrice, setLivePrice] = useState(null);
  const [board, setBoard] = useState(null);
  const [releasesError, setReleasesError] = useState('');
  const [releasing, setReleasing] = useState('');
  const loadReleases = useCallback(() => codesApi.releases().then(setBoard).catch((err) => setReleasesError(err.message)), [codesApi]);
  useEffect(() => { loadReleases(); }, [loadReleases]);
  const closeRelease = useCallback(() => setReleasing(''), []);
  // Deleting a build asks twice: a yes, then the version number typed by hand.
  const [discarding, setDiscarding] = useState(null);
  const closeDiscard = useCallback(() => setDiscarding(null), []);
  async function confirmDiscard(e) {
    e.preventDefault();
    if (discarding.typed.trim() !== discarding.version) return;
    setBusy(true);
    try {
      await codesApi.discard(discarding.version);
      toast.success(`Version ${discarding.version} is deleted`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDiscarding(null);
      await loadReleases();
      setBusy(false);
    }
  }
  async function confirmRelease() {
    setBusy(true);
    try {
      await codesApi.publish(releasing);
      toast.success(`Version ${releasing} is released`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setReleasing('');
      await loadReleases();
      setBusy(false);
    }
  }

  const showSettings = useCallback((s) => {
    setPrice(String(s.price));
    setDays(String(s.validDays));
    setOfferPrice(s.offerPrice == null ? '' : String(s.offerPrice));
    setOfferEnds(s.offerEndsOn || '');
    setLivePrice(s.livePrice);
  }, []);

  const load = useCallback(() => codesApi.list().then(setList).catch((err) => setError(err.message)), [codesApi]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    codesApi.settings().then(showSettings).catch(() => {});
  }, [codesApi, showSettings]);

  async function saveSettings(e) {
    e.preventDefault();
    if (Boolean(offerPrice) !== Boolean(offerEnds)) { toast.error('An offer needs both its price and its last day.'); return; }
    setBusy(true);
    try {
      showSettings(await codesApi.saveSettings({ price: Number(price), validDays: Number(days), offerPrice, offerEndsOn: offerEnds }));
      toast.success('Saved. New purchases use this price.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  const codes = list || [];
  const shown = codes;
  const paged = usePaged(shown, 12, section);
  const sections = [['users', 'Users'], ['releases', 'Versions'], ['create', 'Create code'], ['settings', 'Settings']];
  const live = codes.filter((c) => !c.revokedAt && !(daysLeft(c.validUntil) < 0));
  const stats = [
    ['Users', codes.length],
    ['In use', live.filter((c) => c.used).length],
    ['Not activated', live.filter((c) => !c.used).length],
    ['Ending within 7 days', live.filter((c) => c.validUntil && daysLeft(c.validUntil) <= 7).length],
  ];

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Copied');
    } catch {
      toast.error('Could not copy. Select the code and copy it.');
    }
  }

  async function create(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const { codes: made, emailSent } = await codesApi.create(1, '', { ...person, phone: `${dial.split(' ')[1]} ${person.phone.trim()}`, validDays: Number(person.validDays), plan: 'free' });
      setFresh(made);
      setPerson({ name: '', email: '', phone: '', validDays: '' });
      if (emailSent === false) toast.error(`Code created, but the email to ${person.email} could not be sent. Copy the code and send it yourself.`);
      else toast.success(emailSent ? `Code created and emailed to ${person.email}` : 'Code created');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmRemove() {
    setBusy(true);
    try {
      if (removing.mode === 'delete') await codesApi.remove(removing.code);
      else if (removing.mode === 'unrevoke') await codesApi.unrevoke(removing.code);
      else await codesApi.revoke(removing.code);
      toast.success(removing.mode === 'delete' ? 'Code deleted' : removing.mode === 'unrevoke' ? 'Code unrevoked' : 'Code revoked');
      await load();
      setRemoving(null);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }
  const close = useCallback(() => setRemoving(null), []);

  return (
    <>
      <div className="space-y-6">
        <header className={`${card} overflow-hidden`}>
          <div className="flex flex-wrap items-center gap-4 bg-gradient-to-r from-tint to-surface p-5">
            <img src={`/brand/products/${product}.png`} alt="" className="h-14 w-14 shrink-0 rounded-2xl object-contain" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl">{name}</h1>
                {board?.releases[0] && <span className="rounded-full border border-accent/30 bg-surface px-2.5 py-0.5 text-[12px] font-bold tabular-nums text-accent">v{board.releases[0].version}</span>}
                {board?.testing && <button type="button" onClick={() => setSection('releases')} className="rounded-full bg-amber-400/30 px-2.5 py-0.5 text-[12px] font-bold text-amber-800 hover:underline">v{board.testing.version} waiting for test</button>}
              </div>
              <p className="mt-0.5 text-sm text-muted">Voice assistant app. Each activation code works on one phone.</p>
            </div>
          </div>
          <dl className="grid grid-cols-2 divide-line border-t border-line sm:grid-cols-4 sm:divide-x">
            {stats.map(([label, value]) => (
              <div key={label} className="px-5 py-3">
                <dt className="text-[12px] text-muted">{label}</dt>
                <dd className="font-display text-2xl font-extrabold tabular-nums">{list ? value : '-'}</dd>
              </div>
            ))}
          </dl>
        </header>

        <div className="inline-flex max-w-full flex-wrap gap-1 rounded-2xl border border-line bg-surface p-1" role="tablist" aria-label={`${name} sections`}>
          {sections.map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={section === key} onClick={() => setSection(key)}
              className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${section === key ? 'bg-accent text-white shadow-lift' : 'text-muted hover:bg-tint hover:text-accent'}`}>
              {label}
            </button>
          ))}
        </div>

        {section === 'releases' && <Releases board={board} failed={releasesError} onRelease={setReleasing} onDiscard={(version) => setDiscarding({ version, step: 1, typed: '' })} />}

        {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}

        {!error && section === 'settings' && price !== '' && (
          <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
            <header className="border-b border-line px-6 py-5 sm:px-8">
              <h2 className="font-display text-lg font-bold">Pricing</h2>
              <p className="mt-1 text-sm text-muted">What a customer pays on nandivex.com, and how long one payment keeps the app active.</p>
            </header>
            <form onSubmit={saveSettings}>
              <div className="grid grid-cols-1 gap-6 px-6 py-6 sm:grid-cols-2 sm:px-8 xl:grid-cols-4">
                <label className="block">
                  <span className="text-[13px] font-semibold">Regular price</span>
                  <div className="mt-1.5 flex items-center rounded-xl border border-line bg-surface focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/15">
                    <span className="pl-3.5 text-sm text-muted">₹</span>
                    <input required type="number" min="1" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} className="w-full bg-transparent px-2 py-2.5 text-sm outline-none" />
                  </div>
                  <span className="mt-1.5 block text-xs text-muted">Charged once per purchase or renewal when no offer is running.</span>
                </label>
                <label className="block">
                  <span className="text-[13px] font-semibold">Access period</span>
                  <div className="mt-1.5 flex items-center rounded-xl border border-line bg-surface focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/15">
                    <input required type="number" min="1" max="3650" value={days} onChange={(e) => setDays(e.target.value)} className="w-full bg-transparent px-3.5 py-2.5 text-sm outline-none" />
                    <span className="pr-3.5 text-sm text-muted">days</span>
                  </div>
                  <span className="mt-1.5 block text-xs text-muted">Renewing with the same code adds these days again.</span>
                </label>
                <label className="block">
                  <span className="text-[13px] font-semibold">Offer price <span className="font-normal text-muted">(optional)</span></span>
                  <div className="mt-1.5 flex items-center rounded-xl border border-line bg-surface focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/15">
                    <span className="pl-3.5 text-sm text-muted">₹</span>
                    <input required={Boolean(offerEnds)} type="number" min="1" step="0.01" placeholder="No offer" value={offerPrice} onChange={(e) => setOfferPrice(e.target.value)} className="w-full bg-transparent px-2 py-2.5 text-sm outline-none" />
                  </div>
                  <span className="mt-1.5 block text-xs text-muted">Lower than the regular price. Clear both offer boxes to end an offer.</span>
                </label>
                <div className="block">
                  <label htmlFor="offer-ends" className="text-[13px] font-semibold">Offer valid till</label>
                  <DatePicker id="offer-ends" className="mt-1.5" value={offerEnds} onChange={setOfferEnds} min={offerPrice ? today() : undefined} placeholder="No offer" />
                  <span className="mt-1.5 block text-xs text-muted">The last day of the offer. The regular price returns the next day.</span>
                </div>
              </div>
              <div className="mx-6 mb-6 rounded-xl bg-soft/60 px-4 py-3 text-sm sm:mx-8">
                {Number(price) > 0 && Number(days) > 0
                  ? <>
                      {Number(offerPrice) > 0 && offerEnds >= today()
                        ? <>Till <b>{dateOf(`${offerEnds}T12:00:00+05:30`)}</b> customers pay <b>₹{Number(offerPrice)}</b> for <b>{Number(days)} days</b>, shown against <s>₹{Number(price)}</s>. After that, ₹{Number(price)}.</>
                        : <>Customers pay <b>₹{Number(price)}</b> for <b>{Number(days)} days</b> <span className="text-muted">(about ₹{(Number(price) / Number(days)).toFixed(2)} per day)</span>.</>}
                      {livePrice !== null && <span className="mt-1 block text-xs text-muted">Saved price right now: ₹{livePrice}</span>}
                    </>
                  : <span className="text-muted">Enter a price and a period to see the summary.</span>}
              </div>
              <footer className="flex flex-col-reverse items-start justify-between gap-3 border-t border-line bg-soft/30 px-6 py-4 sm:flex-row sm:items-center sm:px-8">
                <p className="text-xs text-muted">Changes apply to the next purchase. Existing codes keep their current expiry.</p>
                <button type="submit" disabled={busy} className="btn">{busy ? 'Saving…' : 'Save changes'}</button>
              </footer>
            </form>
          </section>
        )}

        {!error && section === 'create' && (
          <section className="rounded-2xl border border-line bg-surface p-6 shadow-card sm:p-8">
            <h2 className="font-display text-lg font-bold">Make a free access code</h2>
            <form onSubmit={create} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="block text-[13px] font-semibold">
                Name <span className="text-red-600"> *</span>
                <input required type="text" maxLength={60} placeholder="Enter full name" value={person.name} onChange={setField('name')} autoComplete="off" className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm" />
              </label>
              <label className="block text-[13px] font-semibold">
                Email <span className="text-red-600"> *</span>
                <input required type="email" maxLength={120} placeholder="name@example.com" value={person.email} onChange={setField('email')} autoComplete="off" className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm" />
              </label>
              <label className="block text-[13px] font-semibold">
                Phone <span className="text-red-600"> *</span>
                <div className="mt-1 flex gap-2">
                  <DialSelect value={dial} onChange={setDial} />
                  <input required type="tel" inputMode="numeric" pattern="[0-9]{6,14}" maxLength={14} placeholder="Phone number" value={person.phone} onChange={(e) => setPerson((p) => ({ ...p, phone: e.target.value.replace(/\D/g, '') }))} autoComplete="off" className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-2.5 text-sm" />
                </div>
              </label>
              <label className="block text-[13px] font-semibold">
                Valid for (days) <span className="text-red-600"> *</span>
                <input required type="number" min="1" max="3650" placeholder="e.g. 30" value={person.validDays} onChange={setField('validDays')} autoComplete="off" className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm" />
              </label>
              </div>
              <button type="submit" disabled={busy} className="btn">{busy ? 'Working…' : 'Create'}</button>
            </form>
            {fresh.length > 0 && (
              <ul className="mt-5 space-y-2 rounded-xl bg-soft/60 p-4" aria-label="New codes">
                {fresh.map((c) => (
                  <li key={c.code} className="flex items-center justify-between gap-3">
                    <span className="font-mono text-base font-semibold tracking-wide">{c.display}</span>
                    <button type="button" onClick={() => copy(c.display)} className="btn-line !py-1.5 text-[13px]"><CopyIcon /> Copy</button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {!list && !error && section === 'users' && <LoadingSkeleton />}

        {list && section === 'users' && (
          <section className={shown.length === 0 ? "overflow-hidden rounded-2xl border border-line bg-surface shadow-card" : ""}>
            {shown.length === 0 ? (
              <div className="p-10 text-center">
                <p className="font-display text-lg font-bold">No codes yet</p>
                <p className="mt-1 text-sm text-muted">Open Create code and send the code to the person.</p>
              </div>
            ) : (
              <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {paged.rows.map((c) => {
                  const left = daysLeft(c.validUntil);
                  const t = tone(c, left);
                  return (
                    <article key={c.code} className={`${card} flex flex-col p-4`}>
                      <div className="flex items-start gap-3">
                        <span aria-hidden="true" className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full bg-tint font-display text-sm font-extrabold text-accent">
                          {initials(c.name)}
                          <span className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-surface ${t.dot}`} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <h3 className="break-words font-display text-base font-bold">{c.name || <span className="font-normal text-muted">No name</span>}</h3>
                          {c.email ? <a href={`mailto:${c.email}`} className="block break-all text-[12.5px] text-muted hover:text-accent hover:underline">{c.email}</a> : <span className="block text-[12.5px] text-muted">No email</span>}
                          <p className="text-[12.5px] text-muted">{c.phone || 'No mobile'}</p>
                        </div>
                        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-bold ${t.badge}`}>{t.label}</span>
                      </div>
                      <button type="button" onClick={() => copy(c.display)} title="Click to copy" className="mt-3 flex w-full items-center justify-between gap-2 rounded-xl border border-dashed border-line bg-soft px-3 py-2 font-mono text-[13px] font-semibold tracking-wide transition hover:border-accent">
                        {c.display}<span className="text-muted"><CopyIcon /></span>
                      </button>
                      <dl className="mt-3 grid flex-1 grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
                        <Fact label="Time left">
                          {left === null ? 'No expiry' : left < 0 ? <span className="text-red-600">Expired</span> : <span className={left <= 3 ? 'text-amber-600' : ''}>{left} {left === 1 ? 'day' : 'days'}</span>}
                          {c.validUntil && <span className="block text-[11.5px] font-normal text-muted">until {dateOf(c.validUntil)}</span>}
                        </Fact>
                        <Fact label="Payment">
                          {c.payments > 0 ? `₹${c.paid}` : <span className="text-emerald-700">{c.trial ? 'Free trial' : 'Free access'}</span>}
                          {c.payments > 1 && <span className="block text-[11.5px] font-normal text-muted">{c.payments} payments</span>}
                        </Fact>
                        <Fact label="Phone">{c.revokedAt ? 'Removed' : c.used ? (c.model || 'Phone') : 'Not activated'}</Fact>
                        <Fact label="Last opened">{c.used && c.lastSeen ? <Stamp iso={c.lastSeen} /> : 'Never'}</Fact>
                        <Fact label="Created"><Stamp iso={c.purchasedAt} /></Fact>
                      </dl>
                      <div className="mt-2 flex justify-end border-t border-line/70 pt-3">
                        <button type="button" onClick={() => setRemoving({ ...c, mode: 'delete' })} disabled={busy} className="mr-1 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold text-muted transition hover:bg-red-500/10 hover:text-red-600 disabled:opacity-40">
                          <TrashIcon /> Delete
                        </button>
                        {c.revokedAt ? (
                          <button type="button" onClick={() => setRemoving({ ...c, mode: 'unrevoke' })} disabled={busy} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold text-emerald-700 transition hover:bg-emerald-500/10 disabled:opacity-40">
                            Restore code
                          </button>
                        ) : (
                          <button type="button" onClick={() => setRemoving({ ...c, mode: 'revoke' })} disabled={busy} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold text-red-600 transition hover:bg-red-500/10 disabled:opacity-40">
                            <TrashIcon /> Revoke
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
              <div className="mt-4"><Pager {...paged} /></div>
              </>
            )}
          </section>
        )}
      </div>

      {releasing && (
        <Dialog
          title={`Release version ${releasing}?`}
          description={`Every ${name} phone is offered this update, and the website starts giving it for download. This cannot be taken back: a problem found later needs a new version.`}
          onClose={closeRelease}
        >
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button type="button" onClick={closeRelease} className="btn-line">Cancel</button>
            <button type="button" onClick={confirmRelease} disabled={busy} className="btn-solid">{busy ? 'Releasing…' : 'Release'}</button>
          </div>
        </Dialog>
      )}

      {discarding?.step === 1 && (
        <Dialog
          title={`Delete version ${discarding.version}?`}
          description="Its APK is removed for good. No user has this version, and the released versions stay as they are."
          onClose={closeDiscard}
        >
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button type="button" onClick={closeDiscard} className="btn-line">Cancel</button>
            <button type="button" onClick={() => setDiscarding((d) => ({ ...d, step: 2 }))} className="btn-solid">Continue</button>
          </div>
        </Dialog>
      )}

      {discarding?.step === 2 && (
        <Dialog
          title="Confirm the delete"
          description={`Type ${discarding.version} to delete it. This cannot be undone.`}
          onClose={closeDiscard}
        >
          <form onSubmit={confirmDiscard} className="space-y-4">
            <input autoFocus aria-label="Version number" value={discarding.typed} onChange={(e) => setDiscarding((d) => ({ ...d, typed: e.target.value }))}
              placeholder={discarding.version} className="w-full rounded-xl border border-line bg-surface px-4 py-3 text-sm tabular-nums outline-none focus:border-accent" />
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button type="button" onClick={closeDiscard} className="btn-line">Cancel</button>
              <button type="submit" disabled={busy || discarding.typed.trim() !== discarding.version} className="btn-solid !bg-red-600 disabled:opacity-50">{busy ? 'Deleting…' : 'Delete for good'}</button>
            </div>
          </form>
        </Dialog>
      )}

      {removing && (
        <Dialog
          title={removing.mode === 'delete' ? 'Delete this code?' : removing.mode === 'unrevoke' ? 'Restore access code?' : 'Revoke this code?'}
          description={removing.mode === 'unrevoke'
            ? `${removing.display} works again. The plan is not changed, it still ends on ${dateOf(removing.validUntil)}. The person enters the same code on their phone again.`
            : removing.mode === 'delete'
            ? `${removing.display} and ${removing.name || 'the person'}'s details are removed from this list for good${removing.used ? ', and the phone using it stops working' : ''}. This cannot be undone. To only end access, use Revoke instead.`
            : removing.used
            ? `${removing.display} is in use on ${removing.model || 'a phone'}. Access ends and that phone stops working within minutes. The person's details stay in this list.`
            : `${removing.display} stops working. The person's details stay in this list.`}
          onClose={close}
        >
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button type="button" onClick={close} className="btn-line">Cancel</button>
            <button type="button" onClick={confirmRemove} disabled={busy} className={`btn text-white ${removing.mode === 'unrevoke' ? 'border-emerald-600 bg-emerald-600 hover:bg-emerald-700' : 'border-red-600 bg-red-600 hover:bg-red-700'}`}>{busy ? 'Working…' : removing.mode === 'delete' ? 'Delete forever' : removing.mode === 'unrevoke' ? 'Restore code' : 'Revoke'}</button>
          </div>
        </Dialog>
      )}
    </>
  );
}
