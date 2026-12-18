import { useCallback, useEffect, useState } from 'react';
import Avatar from '../components/Avatar.jsx';
import Dialog from '../components/admin/Dialog.jsx';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import Pager, { usePaged } from '../components/Pager.jsx';
import { useToast } from '../components/Toast.jsx';
import { isManager, isSuperAdmin, useSession } from '../lib/session.jsx';
import { fmtDateTime } from '../lib/taskRules.js';
import { deleteAnnouncement, listAnnouncements, markAnnouncementsRead, postAnnouncement } from '../lib/teamApi.js';

export default function Announcements() {
  const { user } = useSession();
  const manager = isManager(user);
  const toast = useToast();
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState(null); // { title, body } while writing
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const paged = usePaged(list ?? [], 8);
  const closeDraft = useCallback(() => setDraft(null), []);
  const closeRemove = useCallback(() => setRemoving(null), []);

  const load = useCallback(() => listAnnouncements().then((all) => {
    setList(all);
    // Seeing them on this page counts as reading them. The "New" mark stays until the next visit.
    const unread = all.filter((a) => !a.read).map((a) => a.id);
    if (unread.length) markAnnouncementsRead(unread).then(() => window.dispatchEvent(new Event('announcements:changed'))).catch(() => {});
  }).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  async function run(action, done) {
    setBusy(true);
    try {
      await action();
      toast.success(done);
      setDraft(null);
      setRemoving(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl">Announcements</h1>
          <p className="mt-1 text-sm text-muted">Notices for the whole team.</p>
        </div>
        {isSuperAdmin(user) && <button type="button" onClick={() => setDraft({ title: '', body: '' })} className="btn-solid w-full sm:w-auto">New announcement</button>}
      </div>
      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
      {!list && !error && <LoadingSkeleton />}
      {list?.length === 0 && <p className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-muted shadow-card">No announcements yet.</p>}
      {paged.rows.map((a) => (
        <article key={a.id} className="space-y-3 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="break-words text-lg">{a.title}{!a.read && <span className="ml-2 rounded-full bg-accent px-2 py-0.5 align-middle text-[11px] font-semibold text-white">New</span>}</h2>
              <p className="mt-0.5 text-[13px] text-muted">{a.by}, {fmtDateTime(a.at)}</p>
            </div>
            {a.canDelete && <button type="button" onClick={() => setRemoving(a)} className="rounded-full px-3 py-1.5 text-[13px] font-semibold text-red-600 transition hover:bg-red-500/10">Delete</button>}
          </div>
          <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{a.body}</p>
          {manager && (
            <details className="border-t border-line pt-3 text-[13px] text-muted">
              {/* The photos of those who have read it; opening shows the names. */}
              <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden" aria-label={`Read by ${a.readBy.length} of ${a.readBy.length + a.notReadBy.length}`}>
                {a.readBy.length === 0 ? <span className="font-semibold">No one has read it yet</span> : (
                  <span className="flex flex-wrap items-center pl-2">
                    {a.readBy.map((p) => (
                      <span key={p.id} title={`${p.name} has read it`} className="-ml-2 inline-flex rounded-full ring-2 ring-surface">
                        <Avatar user={p} path={`/employees/${p.id}/photo`} defer className="grid h-8 w-8 place-items-center overflow-hidden rounded-full bg-accent text-xs font-bold text-white" />
                      </span>
                    ))}
                  </span>
                )}
              </summary>
              <p className="mt-2"><span className="font-semibold text-ink">Read:</span> {a.readBy.map((p) => p.name).join(', ') || 'No one yet'}</p>
              <p className="mt-1"><span className="font-semibold text-ink">Not yet:</span> {a.notReadBy.join(', ') || 'No one'}</p>
            </details>
          )}
        </article>
      ))}
      <Pager {...paged} />

      {draft && (
        <Dialog title="New announcement" description="Everyone on the team will see it and get a notification. You can delete it only within 2 hours." onClose={closeDraft}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => postAnnouncement(draft), 'Announcement posted'); }}>
            <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} maxLength={120} placeholder="Title" aria-label="Title" className="field" />
            <textarea value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} rows={5} maxLength={4000} placeholder="Message" aria-label="Message" className="field resize-y" />
            <div className="flex justify-end gap-3">
              <button type="button" className="btn-line" onClick={closeDraft}>Cancel</button>
              <button type="submit" className="btn-solid" disabled={busy || draft.title.trim().length < 2 || !draft.body.trim()}>{busy ? 'Posting…' : 'Post'}</button>
            </div>
          </form>
        </Dialog>
      )}
      {removing && (
        <Dialog title="Delete this announcement?" description={`"${removing.title}" will be removed for everyone.`} onClose={closeRemove}>
          <div className="flex justify-end gap-3">
            <button type="button" className="btn-line" onClick={closeRemove}>Cancel</button>
            <button type="button" disabled={busy} onClick={() => run(() => deleteAnnouncement(removing.id), 'Announcement deleted')} className="btn border-red-600 bg-red-600 text-white hover:bg-red-700">Delete</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
