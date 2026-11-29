import { useEffect, useState } from 'react';
import { useBlocker } from 'react-router-dom';
import Checkbox from '../Checkbox.jsx';
import TimePicker from '../TimePicker.jsx';
import { useToast } from '../Toast.jsx';
import { saveSettings } from '../../lib/updatesApi.js';
import Modal from './Modal.jsx';

/** Managers choose when people may submit their daily report (India time). */
export default function WindowSettings({ settings, onSaved }) {
  const toast = useToast();
  const [enabled, setEnabled] = useState(settings.enabled);
  const [opensAt, setOpensAt] = useState(settings.opensAt);
  const [closesAt, setClosesAt] = useState(settings.closesAt);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const dirty = enabled !== settings.enabled || opensAt !== settings.opensAt || closesAt !== settings.closesAt;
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
    try { const saved = await saveSettings({ enabled, opensAt, closesAt }); toast.success('Settings saved'); return saved; }
    catch (err) { setError(err.message); return null; } finally { setBusy(false); }
  }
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
    <form onSubmit={submit} className="rounded-2xl border border-line bg-surface p-6 shadow-card" noValidate>
      <h2 className="text-lg">Daily reports</h2>
      <p className="mt-1 text-[13px] text-muted">When employees can submit their daily report (India time).</p>
      <div className="mt-5 space-y-5">
        <Checkbox checked={enabled} onChange={(e) => setEnabled(e.target.checked)}>Only allow submissions between these times</Checkbox>
        <div className={`grid max-w-md gap-4 sm:grid-cols-2 ${enabled ? '' : 'pointer-events-none opacity-50'}`}>
          <div><label htmlFor="w-open" className="mb-2 block text-[13px] font-semibold">Opens at</label><TimePicker id="w-open" value={opensAt} onChange={setOpensAt} disabled={!enabled} /></div>
          <div><label htmlFor="w-close" className="mb-2 block text-[13px] font-semibold">Closes at</label><TimePicker id="w-close" value={closesAt} onChange={setClosesAt} disabled={!enabled} /></div>
        </div>
        <p className="text-[13px] text-muted">Reports can only be submitted, edited or deleted inside this window, and only for the same day. Anyone who misses it counts as missed.</p>
        {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
        <button type="submit" disabled={busy || !dirty} className="btn-solid !py-2.5 text-[13px] disabled:cursor-not-allowed disabled:opacity-50">{busy ? 'Saving…' : 'Save'}</button>
      </div>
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
