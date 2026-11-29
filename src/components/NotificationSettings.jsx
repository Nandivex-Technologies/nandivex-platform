import { useEffect, useState } from 'react';
import { useBlocker } from 'react-router-dom';
import Switch from './Switch.jsx';
import { useToast } from './Toast.jsx';
import Modal from './updates/Modal.jsx';
import { saveNotificationSettings } from '../lib/updatesApi.js';

const GROUPS = [
  ['managers', 'Admin notifications', 'Sent to Founders, Co-Founders and Admins.'],
  ['employees', 'Employee notifications', 'Sent to the person each one is about.'],
];

const same = (a, b) => a.length === b.length && a.every((t) => b.includes(t));

/** Managers choose which events send a notification, for admins and for employees. */
export default function NotificationSettings({ data, onSaved }) {
  const toast = useToast();
  const [muted, setMuted] = useState(data.muted);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dirty = !same(muted, data.muted);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const toggle = (type, on) => setMuted((list) => (on ? list.filter((t) => t !== type) : [...list, type]));

  async function save() {
    setBusy(true); setError('');
    try { const saved = await saveNotificationSettings(muted); toast.success('Notification settings saved'); return saved; }
    catch (err) { setError(err.message); return null; } finally { setBusy(false); }
  }
  async function submit(e) { e.preventDefault(); if (!dirty) return; const saved = await save(); if (saved) onSaved(saved); }
  async function saveAndLeave() { const saved = await save(); if (!saved) { blocker.reset(); return; } blocker.proceed(); onSaved(saved); }

  return (
    <>
      <form onSubmit={submit} noValidate className="space-y-6 pb-24">
        {GROUPS.map(([audience, title, hint]) => (
          <section key={audience} className="space-y-3">
            <div className="px-1">
              <h2 className="text-[12px] font-semibold uppercase tracking-wide text-muted">{title}</h2>
              <p className="mt-0.5 text-[13px] text-muted">{hint}</p>
            </div>
            <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
              {data.events.filter((e) => e.audience === audience).map((e) => (
                <div key={e.type} className="flex items-center justify-between gap-4 px-4 py-4 sm:px-5">
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold">{e.label}</p>
                    <p className="mt-0.5 text-[13px] leading-snug text-muted">{e.hint}</p>
                  </div>
                  <Switch checked={!muted.includes(e.type)} onChange={(on) => toggle(e.type, on)} label={e.label} />
                </div>
              ))}
            </div>
          </section>
        ))}
        <p className="px-1 text-[13px] text-muted">Password and security notices always go out.</p>
        {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
        {dirty && (
          <div className="sticky bottom-4 z-10 flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-lift">
            <p className="whitespace-nowrap text-[13px] font-medium">Unsaved<span className="hidden sm:inline"> changes</span></p>
            <div className="flex gap-2">
              <button type="button" onClick={() => { setMuted(data.muted); setError(''); }} disabled={busy} className="btn-line !px-4 !py-2 text-[13px]">Discard</button>
              <button type="submit" disabled={busy} className="btn-solid !py-2 text-[13px]">{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </div>
        )}
      </form>
      {blocker.state === 'blocked' && (
        <Modal title="Unsaved changes" subtitle="You changed notification settings but did not save them." onClose={() => blocker.reset()}>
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
