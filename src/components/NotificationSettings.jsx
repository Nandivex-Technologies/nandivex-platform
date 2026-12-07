import { useEffect, useState } from 'react';
import { useBlocker } from 'react-router-dom';
import Checkbox from './Checkbox.jsx';
import { useToast } from './Toast.jsx';
import Modal from './Modal.jsx';
import { saveNotificationSettings } from '../lib/notificationsApi.js';

const GROUPS = [
  ['managers', 'Admin notifications', 'Sent to Founders, Co-Founders and Admins.'],
  ['employees', 'Employee notifications', 'Sent to the person each one is about.'],
];

const same = (a, b) => a.length === b.length && a.every((t) => b.includes(t));

/** Managers choose which events send a notification. `audience` is the group on screen; one save covers both. */
export default function NotificationSettings({ data, audience, onSaved }) {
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
      <form onSubmit={submit} noValidate className="space-y-4 pb-24">
        {GROUPS.map(([key, title, hint]) => (
          <section key={key} hidden={key !== audience} className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
            <header className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="text-base">{title}</h2>
              <p className="mt-1 text-[13px] text-muted">{hint}</p>
            </header>
            <div className="grid gap-3 p-4 sm:p-6 lg:grid-cols-2">
              {data.events.filter((e) => e.audience === key).map((e) => (
                <Checkbox key={e.type} checked={!muted.includes(e.type)} onChange={(ev) => toggle(e.type, ev.target.checked)} className="!flex w-full rounded-xl border border-line px-4 py-3.5 transition hover:bg-tint">
                  <span className="block text-[14px] font-semibold">{e.label}</span>
                  <span className="block text-[13px] leading-snug text-muted">{e.hint}</span>
                </Checkbox>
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
