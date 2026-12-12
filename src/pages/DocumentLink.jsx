import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import Checkbox from '../components/Checkbox.jsx';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import PdfPreviewDialog from '../components/PdfPreviewDialog.jsx';
import { answerDocument, linkPdf, openDocumentLink } from '../lib/documentsApi.js';

const day = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

function Answer({ token, onAnswered }) {
  const [name, setName] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const named = name.trim().length >= 2;

  async function answer(decision) {
    setBusy(true);
    setError('');
    try {
      onAnswered(await answerDocument(token, { decision, name, reason, agreed }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-8">
      <h2 className="text-lg">Your answer</h2>
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold">Type your full name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" className="field" />
      </label>
      {declining ? (
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold">Reason <span className="font-normal text-muted">(optional)</span></span>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={500} className="field resize-y" />
        </label>
      ) : (
        <Checkbox checked={agreed} onChange={(e) => setAgreed(e.target.checked)}>I have read and agree to the terms and conditions above.</Checkbox>
      )}
      {error && <p role="alert" className="text-[13px] text-red-600">{error}</p>}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="button" className="btn-line justify-center" disabled={busy} onClick={() => setDeclining((v) => !v)}>{declining ? 'Back' : 'Decline'}</button>
        {declining
          ? <button type="button" className="btn-solid" disabled={busy || !named} onClick={() => answer('declined')}>{busy ? 'Sending…' : 'Confirm decline'}</button>
          : <button type="button" className="btn-solid" disabled={busy || !named || !agreed} onClick={() => answer('accepted')}>{busy ? 'Sending…' : 'Accept'}</button>}
      </div>
    </section>
  );
}

/** /document/:token, the link in the email. Works without signing in. */
export default function DocumentLink() {
  const { token } = useParams();
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState('');
  const [viewing, setViewing] = useState(false);
  const stopViewing = useCallback(() => setViewing(false), []);
  const loadPdf = useCallback(() => linkPdf(token), [token]);
  useEffect(() => { openDocumentLink(token).then(setDoc).catch((e) => setError(e.message)); }, [token]);

  const answered = doc && (doc.status === 'accepted' || doc.status === 'declined');

  return (
    <main className="min-h-screen bg-soft px-4 py-8 sm:py-12">
      <div className="mx-auto w-full max-w-2xl space-y-5">
        <img src="/brand/logo-horizontal.png" alt="NandiVex Technologies" className="h-9 w-auto" />
        {error && <p role="alert" className="rounded-2xl border border-line bg-surface p-6 text-sm shadow-card">{error}</p>}
        {!doc && !error && <LoadingSkeleton />}
        {doc && (
          <>
            <section className="rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-8">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
                <div>
                  <h1 className="text-2xl">{doc.label}</h1>
                  <p className="mt-1 text-[13px] text-muted">{doc.reference} · for {doc.name}</p>
                </div>
                <button type="button" className="btn-line" onClick={() => setViewing(true)}>View PDF</button>
                {viewing && <PdfPreviewDialog title={doc.label} fileName={`${doc.label} - ${doc.name}.pdf`} load={loadPdf} onClose={stopViewing} />}
              </div>
              <p className="mt-5 whitespace-pre-wrap break-words text-[15px] leading-relaxed">{doc.body}</p>
            </section>

            {answered && (
              <p className="rounded-2xl border border-line bg-surface p-5 text-sm font-semibold shadow-card">
                {doc.status === 'accepted' ? 'Accepted' : 'Declined'} by {doc.responseName} on {day(doc.respondedAt)}. Thank you.
              </p>
            )}
            {!answered && doc.needsResponse && (doc.expired
              ? <p className="rounded-2xl border border-line bg-surface p-5 text-sm shadow-card">The date to answer has passed. Please write to support@nandivex.com.</p>
              : <Answer token={token} onAnswered={setDoc} />)}
          </>
        )}
      </div>
    </main>
  );
}
