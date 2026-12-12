import { useCallback, useEffect, useState } from 'react';
import AnswerLetter from './AnswerLetter.jsx';
import PdfPreviewDialog from './PdfPreviewDialog.jsx';
import { documentPdf, listMyDocuments } from '../lib/documentsApi.js';
import { useSession } from '../lib/session.jsx';

/** What a new joiner sees after signing in, until they answer their offer. */
export default function OfferGate() {
  const { user, setUser, signOut } = useSession();
  const [offer, setOffer] = useState(undefined);
  const [error, setError] = useState('');
  const [declined, setDeclined] = useState(false);
  const [reading, setReading] = useState(false);
  const stopReading = useCallback(() => setReading(false), []);
  const offerId = offer?.id;
  const loadPdf = useCallback(() => documentPdf(offerId), [offerId]);

  useEffect(() => {
    listMyDocuments()
      .then((docs) => setOffer(docs.find((d) => d.kind === 'offer' && (d.status === 'sent' || d.status === 'viewed')) ?? null))
      .catch((e) => setError(e.message));
  }, []);

  const done = ({ removed }) => (removed ? setDeclined(true) : setUser({ ...user, offerPending: false }));

  return (
    <div className="flex min-h-screen items-center justify-center bg-soft p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="offer-title" className="w-full max-w-lg space-y-5 rounded-2xl border border-line bg-surface p-6 shadow-card sm:p-8">
        {declined ? (
          <>
            <h1 id="offer-title" className="text-2xl">Offer declined</h1>
            <p className="text-sm text-muted">Your answer has been recorded and this account is closed. Thank you.</p>
            <div className="flex justify-end"><button type="button" className="btn-solid" onClick={signOut}>Close</button></div>
          </>
        ) : (
          <>
            <div>
              <h1 id="offer-title" className="text-2xl">Your offer letter</h1>
              <p className="mt-1 text-sm text-muted">Welcome, {user.name}. Read your letter and accept it to start using the portal.</p>
            </div>
            {error && <p role="alert" className="text-[13px] text-red-600">{error}</p>}
            {offer === undefined && !error && <p className="text-sm text-muted">Loading…</p>}
            {offer === null && <p className="text-sm">There is no open offer for you right now. HR will send it; sign in again once it arrives.</p>}
            {offer && (
              <>
                <button type="button" className="btn-line w-full justify-center" onClick={() => setReading(true)}>Read the letter</button>
                {reading && <PdfPreviewDialog title="Your offer letter" fileName="Offer letter.pdf" load={loadPdf} onClose={stopReading} />}
                {offer.expired
                  ? <p className="text-sm text-red-600">The date to answer has passed. Please ask HR for a new letter.</p>
                  : <AnswerLetter doc={offer} onDone={done} declineWarning="If you decline, your account is removed and you will not be able to sign in again." />}
              </>
            )}
            <button type="button" className="text-sm font-semibold text-muted hover:underline" onClick={signOut}>Sign out</button>
          </>
        )}
      </div>
    </div>
  );
}
