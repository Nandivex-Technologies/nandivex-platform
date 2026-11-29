import { useEffect, useState } from 'react';
import { useBlocker } from 'react-router-dom';
import Switch from '../Switch.jsx';
import TimePicker from '../TimePicker.jsx';
import { useToast } from '../Toast.jsx';
import { saveSettings } from '../../lib/updatesApi.js';
import Modal from './Modal.jsx';

/** One settings row: a title (and hint) on the left, its control on the right. */
function Row({ title, hint, htmlFor, children }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-4 sm:px-5">
      <div className="min-w-0">
        <label htmlFor={htmlFor} className="block text-[14px] font-semibold">{title}</label>
        {hint && <p className="mt-0.5 text-[13px] leading-snug text-muted">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

/** Managers choose when people may submit their daily report (India time). */
export default function WindowSettings({ settings, onSaved }) {
  const toast = useToast();
  const [enabled, setEnabled] = useState(settings.enabled);
  const [opensAt, setOpensAt] = useState(settings.opensAt);
  const [closesAt, setClosesAt] = useState(settings.closesAt);
  const [teamVisible, setTeamVisible] = useState(settings.teamVisible);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const dirty = enabled !== settings.enabled || opensAt !== settings.opensAt || closesAt !== settings.closesAt || teamVisible !== settings.teamVisible;
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);

  // Closing or reloading the tab with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  /** Saves; returns the stored settings, or null when it failed. */
  async function save() {
    setBusy(true); setError('');
    try { const saved = await saveSettings({ enabled, opensAt, closesAt, teamVisible }); toast.success('Settings saved'); return saved; }
    catch (err) { setError(err.message); return null; } finally { setBusy(false); }
  }
  function discard() { setEnabled(settings.enabled); setOpensAt(settings.opensAt); setClosesAt(settings.closesAt); setTeamVisible(settings.teamVisible); setError(''); }
  async function submit(e) {
    e.preventDefault();
    if (!dirty) return;
    const saved = await save();
    if (saved) onSaved(saved);
  }
  async function saveAndLeave() {
    const saved = await save();
    if (!saved) { blocker.reset(); return; }
    blocker.proceed();
    onSaved(saved);
  }

  return (
    <>
    <form onSubmit={submit} noValidate className="space-y-3 pb-24">
      <h2 className="px-1 text-[12px] font-semibold uppercase tracking-wide text-muted">Daily reports</h2>
      <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <Row title="Submission window" hint={enabled ? 'Employees can only submit, edit or delete a report between the times below, and only for the same day.' : 'Off: employees can submit a report any time, for today or yesterday.'}>
          <Switch checked={enabled} onChange={setEnabled} label="Submission window" />
        </Row>
        {enabled && (
          <>
            <Row title="Opens at" htmlFor="w-open"><div className="w-36"><TimePicker id="w-open" value={opensAt} onChange={setOpensAt} /></div></Row>
            <Row title="Closes at" htmlFor="w-close"><div className="w-36"><TimePicker id="w-close" value={closesAt} onChange={setClosesAt} /></div></Row>
          </>
        )}
        <Row title="Team can see all reports" hint={teamVisible ? "Everyone can read the whole team's reports. Only managers can review them." : 'Employees only see their own reports. Managers always see all.'}>
          <Switch checked={teamVisible} onChange={setTeamVisible} label="Team can see all reports" />
        </Row>
      </div>
      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {dirty && (
        <div className="sticky bottom-4 z-10 flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-lift">
          <p className="whitespace-nowrap text-[13px] font-medium">Unsaved<span className="hidden sm:inline"> changes</span></p>
          <div className="flex gap-2">
            <button type="button" onClick={discard} disabled={busy} className="btn-line !px-4 !py-2 text-[13px]">Discard</button>
            <button type="submit" disabled={busy} className="btn-solid !py-2 text-[13px]">{busy ? 'Saving…' : 'Save'}</button>
          </div>
        </div>
      )}
    </form>
    {blocker.state === 'blocked' && (
      <Modal title="Unsaved changes" subtitle="You changed the submission window but did not save it." onClose={() => blocker.reset()}>
        <div className="flex flex-wrap justify-end gap-2 border-t border-line px-6 py-4">
          <button type="button" onClick={() => blocker.reset()} className="btn-line !py-2.5 text-[13px]">Keep editing</button>
          <button type="button" onClick={() => blocker.proceed()} className="rounded-full px-4 py-2.5 text-[13px] font-semibold text-red-600 transition hover:bg-red-500/10">Discard changes</button>
          <button type="button" onClick={saveAndLeave} disabled={busy} className="btn-solid !py-2.5 text-[13px]">{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </Modal>
    )}
    </>
  );
}
