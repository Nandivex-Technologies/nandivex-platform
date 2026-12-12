import { useState } from 'react';
import { EMOJIS } from '../lib/meetingSignals.js';

/* The meeting's emoji as pictures (Fluent 3D, served from public/emoji), so they look the same on every device. */
const file = (e) => [...e].map((c) => c.codePointAt(0).toString(16)).join('-');
const known = new RegExp(`(${[...EMOJIS, '✋'].sort((a, b) => b.length - a.length).join('|')})`, 'u');

export default function Emoji({ e, size = 22, className = '' }) {
  const [broken, setBroken] = useState(false);
  if (broken) return <span className={className} style={{ fontSize: size * 0.9, lineHeight: 1 }}>{e}</span>;
  return <img src={`/emoji/${file(e)}.webp`} alt={e} width={size} height={size} draggable={false} onError={() => setBroken(true)}
    className={`inline-block select-none align-[-0.25em] ${className}`} style={{ width: size, height: size }} />;
}

/** A chat message with its emoji drawn as pictures. */
export const withEmoji = (text) => text.split(known).map((part, i) => (i % 2 ? <Emoji key={i} e={part} size={18} /> : part));
