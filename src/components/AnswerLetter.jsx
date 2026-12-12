import { useState } from 'react';
import Checkbox from './Checkbox.jsx';
import { answerMine } from '../lib/documentsApi.js';

/** Accept or decline a letter from inside the portal. Declining asks once more, with what it will do. */
export default function AnswerLetter({ doc, declineWarning = 'Decline this letter?', onDone }) {
  const [name, setName] = useState('');
  const [reason, setReason] = useState('');
  const [declining, setDeclining] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ready = name.trim().length >= 2 && !busy;

  async function send(decision) {
    setBusy(true);
    setError('');
    try {
      onDone(await answerMine(doc.id, { decision, name, reason, agreed }), decision);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {doc.terms && !declining && (
        <>
          <div>
            <span className="mb-1.5 block text-sm font-semibold">Terms and conditions</span>
            <div tabIndex={0} className="max-h-56 overflow-y-auto whitespace-pre-line rounded-xl border border-line p-4 text-[13px] leading-relaxed">{doc.terms}</div>
          </div>
          <Checkbox checked={agreed} onChange={(e) => setAgreed(e.target.checked)}>I have read and agree to the terms and conditions above.</Checkbox>
        </>
      )}
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold">Type your full name to answer</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" className="field" />
      </label>
      {declining && (
        <>
          <p className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{declineWarning}</p>
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold">Reason (optional)</span>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={500} className="field resize-y" />
          </label>
        </>
      )}
      {error && <p role="alert" className="text-[13px] text-red-600">{error}</p>}
      <div className="flex flex-wrap justify-end gap-3">
        {declining ? (
          <>
            <button type="button" className="btn-line" disabled={busy} onClick={() => setDeclining(false)}>Go back</button>
            <button type="button" className="btn-solid !bg-red-600" disabled={!ready} onClick={() => send('declined')}>{busy ? 'Please wait…' : 'Yes, decline'}</button>
          </>
        ) : (
          <>
            <button type="button" className="btn-line" disabled={!ready} onClick={() => setDeclining(true)}>Decline</button>
            <button type="button" className="btn-solid" disabled={!ready || Boolean(doc.terms && !agreed)} onClick={() => send('accepted')}>{busy ? 'Please wait…' : 'Accept'}</button>
          </>
        )}
      </div>
    </div>
  );
}
