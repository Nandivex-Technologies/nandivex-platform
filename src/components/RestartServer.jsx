import { useState } from 'react';
import Modal from './Modal.jsx';
import { api } from '../lib/api.js';

/** The round button on the server's front. `problem` says why it cannot be used now; it restarts only after RESTART is
 *  typed. Its messages hang below whatever box it is placed in. */
export default function RestartServer({ problem }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState(false);
  const [error, setError] = useState('');
  const [why, setWhy] = useState(false);
  const close = () => { setOpen(false); setTyped(''); setError(''); };

  async function restart(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/control-center/restart', { method: 'POST', body: { confirm: typed } });
      setAsked(true);
      close();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  const ring = asked ? '#d97706' : problem ? '#94a3b8' : '#dc2626';
  return (
    <div className="flex flex-col items-center gap-1">
      <button type="button" aria-label="Restart server" aria-disabled={!!problem || asked} data-tip={problem || 'Restart server'}
        onClick={() => (problem ? setWhy(!why) : !asked && setOpen(true))}
        className={`grid h-10 w-10 sm:h-12 sm:w-12 place-items-center rounded-full p-[3px] shadow-md transition active:translate-y-px active:shadow-sm ${problem || asked ? 'cursor-not-allowed' : 'hover:brightness-105'}`}
        style={{ background: 'linear-gradient(145deg,#f8fafc,#94a3b8)' }}>
        <span className="grid h-full w-full place-items-center rounded-full border-2 bg-white shadow-inner" style={{ borderColor: ring, color: ring }}>
          <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"
            className={asked ? 'animate-spin' : undefined}>
            <path d="M20 12a8 8 0 11-2.34-5.66" />
            <path d="M20 3v4.5h-4.5" />
          </svg>
        </span>
      </button>
      <span className="text-[9px] font-bold uppercase text-slate-500 sm:text-[10px] sm:tracking-wider">{asked ? 'Restarting' : 'Restart'}</span>
      {why && problem && <p role="status" className="absolute right-0 top-full z-10 mt-1 w-56 rounded-lg border border-line bg-surface p-2 text-center text-[11.5px] leading-tight text-slate-500 shadow-card">{problem}</p>}
      {asked && <p role="status" className="absolute right-0 top-full z-10 mt-1 w-56 rounded-lg border border-line bg-surface p-2 text-center text-[11.5px] leading-tight text-amber-600 shadow-card">Reload this page in a few minutes.</p>}
      {open && (
        <Modal title="Restart the server?" onClose={close}>
          <form onSubmit={restart} className="space-y-4 px-6 py-5 text-sm text-ink">
            <p>Everything on it goes away for a minute or two: the portal, the website, NandiRank and live meetings. <strong>Any exam or meeting running now is cut off.</strong></p>
            <label className="block text-[13px] font-semibold">Type RESTART to confirm
              <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" className="mt-1 block w-full rounded-xl border border-line bg-surface px-3 py-2 font-normal" />
            </label>
            {error && <p role="alert" className="text-[13px] text-red-600">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={close} className="rounded-full border border-line px-4 py-2 text-[13px] font-semibold text-muted">Cancel</button>
              <button type="submit" disabled={typed !== 'RESTART' || busy} className="rounded-full bg-red-600 px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-40">{busy ? 'Asking…' : 'Restart now'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
