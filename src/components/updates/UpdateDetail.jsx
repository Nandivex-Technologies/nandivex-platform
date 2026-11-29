import { useState } from 'react';
import Avatar from '../Avatar.jsx';
import { useToast } from '../Toast.jsx';
import { clearReview, reviewUpdate } from '../../lib/updatesApi.js';
import { isManager } from '../../lib/session.jsx';
import Modal from './Modal.jsx';
import { STATUS, dateTimeOf, dayLabel, shift } from './updateUtils.js';

const avatar = 'grid h-10 w-10 flex-none place-items-center overflow-hidden rounded-full bg-accent font-display text-sm font-bold text-white';

/** One report in full, with the review box for managers. */
export default function UpdateDetail({ update, me, onPatch, onClose, onEdit, canEdit = true }) {
  const toast = useToast();
  const [note, setNote] = useState(update.review?.note || '');
  const [busy, setBusy] = useState(false);
  const mine = update.person.id === me?.id;
  const canReview = isManager(me) && !mine;

  async function review() {
    setBusy(true);
    try { onPatch(await reviewUpdate(update.id, note)); toast.success('Marked as reviewed'); }
    catch (err) { toast.error(err.message); } finally { setBusy(false); }
  }
  async function undo() {
    setBusy(true);
    try { onPatch(await clearReview(update.id)); setNote(''); }
    catch (err) { toast.error(err.message); } finally { setBusy(false); }
  }

  return (
    <Modal wide title="Report" subtitle={dayLabel(update.date)} onClose={onClose}
      actions={mine && (update.date === shift(0) && canEdit
        ? <button type="button" onClick={onEdit} className="btn-line flex-none !px-3.5 !py-1.5 text-[13px]">Edit</button>
        : <span className="flex-none text-[11px] text-muted" title="Reports can only be edited on the day they were submitted, within the submission window">Locked</span>)}>
      <div className="slim-scroll min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-6">
        <div className="flex items-center gap-3">
          <Avatar user={update.person} path={`/employees/${update.person.id}/photo`} className={avatar} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold leading-tight">{update.person.name}</p>
            <p className="truncate text-xs text-muted">{update.person.role}</p>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-line">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-soft text-[11px] uppercase tracking-wide text-muted">
              <tr><th className="px-3 py-2.5 font-semibold sm:px-4">Work</th><th className="w-px px-3 py-2.5 font-semibold sm:px-4">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {update.items.map((i) => (
                <tr key={i.id} className="align-top">
                  <td className="whitespace-pre-wrap break-words px-3 py-3 sm:px-4">{i.title}</td>
                  <td className="px-4 py-3"><span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold ${STATUS[i.status].chip}`}>{STATUS[i.status].label}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {update.plan && <div><h3 className="text-[12px] font-semibold uppercase tracking-wide text-muted">Next working day</h3><p className="mt-1 whitespace-pre-wrap break-words text-[14px] leading-relaxed">{update.plan}</p></div>}
        {update.blockers && <div className="rounded-xl bg-red-500/5 px-4 py-3"><h3 className="text-[12px] font-semibold uppercase tracking-wide text-red-600">Blockers or risks</h3><p className="mt-1 whitespace-pre-wrap break-words text-[14px] leading-relaxed">{update.blockers}</p></div>}

        <section className="border-t border-line pt-5">
          <h3 className="text-[12px] font-semibold uppercase tracking-wide text-muted">Review</h3>
          {update.review && (
            <p className="mt-2 text-[14px]"><span className="font-semibold text-emerald-700">Reviewed</span> by {update.review.by.name}, {dateTimeOf(update.review.at)}
              {update.review.note && <span className="mt-1 block whitespace-pre-wrap break-words rounded-xl bg-soft px-3.5 py-2.5 leading-relaxed">{update.review.note}</span>}
            </p>
          )}
          {!update.review && !canReview && <p className="mt-2 text-[14px] text-muted">Not reviewed yet.</p>}
          {canReview && (
            <div className="mt-3 space-y-3">
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={1000} placeholder="Remark (optional)" aria-label="Review remark"
                className="w-full resize-none rounded-xl border border-line bg-surface px-3.5 py-2.5 text-[14px] leading-relaxed outline-none transition focus:border-accent focus:ring-4 focus:ring-accent/10" />
              <div className="flex gap-2">
                <button type="button" onClick={review} disabled={busy} className="btn-solid !py-2 text-[13px]">{update.review ? 'Update review' : 'Mark reviewed'}</button>
                {update.review && <button type="button" onClick={undo} disabled={busy} className="btn-line !py-2 text-[13px]">Remove review</button>}
              </div>
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}
