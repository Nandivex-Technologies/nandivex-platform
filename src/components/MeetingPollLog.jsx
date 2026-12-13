import { useEffect, useState } from 'react';
import PollCard from './PollCard.jsx';
import { getMeetingPolls } from '../lib/teamApi.js';

/** The meeting's polls and how they came out, fetched when the tab is opened. */
export default function MeetingPollLog({ meetingId }) {
  const [polls, setPolls] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { getMeetingPolls(meetingId).then((r) => setPolls(r.polls)).catch((e) => setError(e.message)); }, [meetingId]);
  if (error) return <p role="alert" className="text-[13px] text-red-600">{error}</p>;
  if (!polls) return <p className="text-[13px] text-muted">Loading…</p>;
  return <ul className="max-h-96 space-y-3 overflow-y-auto">{[...polls].reverse().map((p) => <PollCard key={p.id} poll={p} />)}</ul>;
}
