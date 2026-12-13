import { useEffect, useState } from 'react';
import { withEmoji } from './Emoji.jsx';
import { getMeetingChat } from '../lib/teamApi.js';

const time = (iso) => new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }).toUpperCase();

/** What was written in the meeting's chat, fetched when its tab is opened. */
export default function MeetingChatLog({ meetingId }) {
  const [messages, setMessages] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { getMeetingChat(meetingId).then(setMessages).catch((e) => setError(e.message)); }, [meetingId]);
  if (error) return <p role="alert" className="text-[13px] text-red-600">{error}</p>;
  if (!messages) return <p className="text-[13px] text-muted">Loading…</p>;
  return (
    <ul className="max-h-72 space-y-2.5 overflow-y-auto">
      {messages.map((m) => (
        <li key={m.id} className="text-[13px]">
          <span className="font-semibold">{m.name}</span> <span className="text-[11.5px] text-muted">{time(m.sentAt)}</span>
          <p className="whitespace-pre-wrap break-words">{withEmoji(m.text)}</p>
        </li>
      ))}
    </ul>
  );
}
