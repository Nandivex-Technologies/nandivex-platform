import { useState } from 'react';
import Icon from './meetingIcons.jsx';
import PollCard from './PollCard.jsx';

const blank = () => ({ question: '', options: ['', ''] });

/** The polls in the side panel. The host, Admins and the Super Admin also get the form for asking one. */
export default function MeetingPolls({ polls, canRun, start, vote, end }) {
  const [draft, setDraft] = useState(blank);
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);
  const filled = draft.options.map((o) => o.trim()).filter(Boolean);
  const ready = draft.question.trim().length >= 2 && filled.length >= 2;
  const setOption = (at, text) => setDraft((d) => ({ ...d, options: d.options.map((o, i) => (i === at ? text : o)) }));
  const form = canRun && (writing || !polls.length);

  async function submit(e) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    if (await start(draft.question.trim(), filled)) { setDraft(blank()); setWriting(false); }
    setBusy(false);
  }

  return (
    <div data-scroll-panel="" className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
      {canRun && !form && <button type="button" onClick={() => setWriting(true)} className="btn-solid w-full justify-center">New poll</button>}
      {form && (
        <form onSubmit={submit} className="space-y-3 rounded-2xl border border-line bg-soft p-3.5">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold">Question</span>
            <input value={draft.question} onChange={(e) => setDraft((d) => ({ ...d, question: e.target.value }))} maxLength={200} autoFocus placeholder="e.g. Release on Friday?" className="field" />
          </label>
          <div className="space-y-2">
            <span className="block text-sm font-semibold">Answers</span>
            {draft.options.map((o, i) => (
              <div key={i} className="flex items-center gap-2">
                <input value={o} onChange={(e) => setOption(i, e.target.value)} maxLength={80} aria-label={`Answer ${i + 1}`} placeholder={`Answer ${i + 1}`} className="field" />
                {draft.options.length > 2 && <button type="button" aria-label={`Remove answer ${i + 1}`} onClick={() => setDraft((d) => ({ ...d, options: d.options.filter((_, at) => at !== i) }))} className="flex-none rounded-full p-1.5 text-muted hover:bg-surface hover:text-red-600"><Icon name="close" size={14} /></button>}
              </div>
            ))}
            {draft.options.length < 6 && <button type="button" onClick={() => setDraft((d) => ({ ...d, options: [...d.options, ''] }))} className="text-[13px] font-semibold text-accent hover:underline">+ Add answer</button>}
          </div>
          <div className="flex gap-2">
            {polls.length > 0 && <button type="button" onClick={() => setWriting(false)} className="btn-line flex-1 justify-center">Cancel</button>}
            <button type="submit" disabled={!ready || busy} className="btn-solid flex-1 justify-center">{busy ? 'Starting…' : 'Start poll'}</button>
          </div>
        </form>
      )}
      {!polls.length && !canRun && <p className="py-8 text-center text-[13px] text-muted">No polls yet. The host or an Admin can start one.</p>}
      <ul className="space-y-3">
        {polls.map((p) => <PollCard key={p.id} poll={p} onVote={(option) => vote(p.id, option)} onEnd={canRun ? () => end(p.id) : undefined} />)}
      </ul>
    </div>
  );
}
