import { useEffect, useState } from 'react';
import { meetingRecording } from '../lib/teamApi.js';
import { useToast } from './Toast.jsx';

const length = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : s >= 60 ? `${Math.round(s / 60)} min` : `${s} sec`);
const clock = (iso) => new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });

function Recording({ meetingId, r, label, title }) {
  const toast = useToast();
  const [url, setUrl] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  async function load() {
    setBusy(true);
    try {
      const blob = await meetingRecording(meetingId, r.id);
      if (!blob) throw new Error('This recording is no longer there.');
      setUrl(URL.createObjectURL(blob));
    } catch {
      toast.error('Could not load the recording.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px]"><span className="font-semibold">{label}</span> <span className="text-muted">· from {clock(r.startedAt)}{r.status === 'ready' && ` · ${length(r.seconds)}`}</span></span>
        {r.status === 'ready' && !url && <button type="button" onClick={load} disabled={busy} className="btn-line !py-1.5 text-[12.5px]">{busy ? 'Loading…' : 'Play'}</button>}
        {r.status === 'recording' && <span className="text-[12.5px] font-semibold text-red-600">Recording…</span>}
        {r.status === 'failed' && <span className="text-[12.5px] text-muted">Could not be saved</span>}
      </div>
      {url && (
        <div className="flex items-center gap-3">
          <audio src={url} controls autoPlay className="min-w-0 flex-1" />
          <a href={url} download={`${title || 'meeting'}.m4a`} className="btn-line !py-1.5 text-[12.5px]">Download</a>
        </div>
      )}
    </li>
  );
}

/** A meeting's recordings. The server sends them only to the organiser, Admins, Co-Founders and the Super Admin. */
export default function MeetingRecordings({ meetingId, recordings, title }) {
  return (
    <div className="rounded-xl border border-line px-4 py-3">
      <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted">Audio recording · organiser, Admins, Co-Founders and Super Admin only</p>
      <ul className="space-y-3">
        {recordings.map((r, i) => <Recording key={r.id} meetingId={meetingId} r={r} label={recordings.length > 1 ? `Part ${i + 1}` : 'Meeting'} title={title} />)}
      </ul>
    </div>
  );
}
