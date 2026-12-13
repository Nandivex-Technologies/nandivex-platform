import { useEffect, useRef, useState } from 'react';
import { useIsMuted, useIsSpeaking } from '@livekit/components-react';
import { Track } from 'livekit-client';
import Avatar from './Avatar.jsx';
import Emoji, { withEmoji } from './Emoji.jsx';
import Icon from './meetingIcons.jsx';
import { lit } from './MeetingControls.jsx';
import { EMOJIS, REACTIONS } from '../lib/meetingSignals.js';

const avatar = 'grid h-9 w-9 flex-none place-items-center overflow-hidden rounded-full bg-accent text-[12px] font-bold text-white';
const heading = 'px-2 pb-1 text-[11px] font-bold uppercase tracking-wide text-muted';
const small = 'grid h-8 w-8 flex-none place-items-center rounded-full text-muted hover:bg-tint';

/** A person who is in the room. The host and Super Admin can mute or remove the others. */
function Here({ participant, person, host, coHost, handUp, moderate, pinned, onPin, onTask, onCoHost }) {
  const speaking = useIsSpeaking(participant);
  const muted = useIsMuted({ participant, source: Track.Source.Microphone });
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const other = !participant.isLocal;
  const canRemove = moderate && other && !host;
  const more = canRemove || onTask || (onCoHost && other && !host);
  const action = 'flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-[12px] font-semibold text-ink hover:border-accent hover:text-accent';
  const name = participant.name || 'Guest';
  return (
    <li className="rounded-xl px-2 py-2 hover:bg-soft">
      <div className="flex items-center gap-2">
      <Avatar user={person ?? { name }} path={`/employees/${participant.identity}/photo`} className={`${avatar} ${speaking ? 'ring-2 ring-accent ring-offset-2' : ''}`} />
      <span className="min-w-0 flex-1 break-words leading-tight text-[13.5px] font-medium">
        {name}
        {host && <span className="font-semibold text-accent"> (Host)</span>}
        {coHost && <span className="font-semibold text-accent"> (Co-host)</span>}
        {participant.isLocal && <span className="text-muted"> (you)</span>}
      </span>
      {handUp && <span title="Hand raised"><Emoji e="✋" size={22} /></span>}
      {!asking && onPin && (
        <button type="button" onClick={onPin} aria-pressed={pinned} aria-label={pinned ? `Unpin ${name}` : `Pin ${name}`} title={pinned ? 'Unpin' : 'Pin to the big view'} className={`${small} ${pinned ? '!bg-accent !text-white' : ''}`}><Icon name="pin" size={15} /></button>
      )}
      {moderate && other && !muted
        ? <button type="button" onClick={() => moderate.mute(participant.identity)} aria-label={`Mute ${name}`} title={`Mute ${name}`} className={`${small} text-accent`}><Icon name="mic" size={16} /></button>
        : <span className={`grid h-8 w-8 flex-none place-items-center ${muted ? 'text-red-500' : 'text-accent'}`} title={muted ? 'Muted' : 'Microphone on'}><Icon name={muted ? 'micOff' : 'mic'} size={16} /></span>}
      {more && <button type="button" onClick={() => { setOpen((v) => !v); setAsking(false); }} aria-expanded={open} aria-label={`More for ${name}`} title="More" className={small}><Icon name="more" size={16} /></button>}
      </div>
      {open && more && (
        <div className="mt-1.5 flex flex-wrap justify-end gap-1.5">
          {onTask && <button type="button" onClick={onTask} className={action}><Icon name="task" size={13} />Assign task</button>}
          {onCoHost && other && !host && <button type="button" onClick={onCoHost} className={action}><Icon name="star" size={13} />{coHost ? 'Remove co-host' : 'Make co-host'}</button>}
          {canRemove && !asking && <button type="button" onClick={() => setAsking(true)} aria-label={`Remove ${name}`} className={`${action} !text-red-600`}><Icon name="close" size={12} />Remove</button>}
          {canRemove && asking && (
            <>
              <button type="button" onClick={() => { setAsking(false); setOpen(false); moderate.remove(participant.identity); }} className="rounded-full bg-red-600 px-3 py-1 text-[12px] font-semibold text-white">Yes, remove</button>
              <button type="button" onClick={() => setAsking(false)} className="rounded-full px-2 py-1 text-[12px] font-semibold text-muted">Keep</button>
            </>
          )}
        </div>
      )}
    </li>
  );
}

export function People({ participants, attendees, hostId, coHosts, hands, moderate, pinned, onPin, onTask, onCoHost, onAdd }) {
  const here = new Set(participants.map((p) => p.identity));
  const waiting = attendees.filter((a) => !here.has(a.id)).sort((a, b) => (b.id === hostId) - (a.id === hostId));
  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
      {onAdd && <button type="button" onClick={onAdd} className="flex w-full items-center justify-center gap-2 rounded-full border border-line py-2 text-[13px] font-semibold text-accent hover:border-accent"><Icon name="addPerson" size={16} />Add people</button>}
      <div>
        <div className="flex items-center justify-between">
          <p className={heading}>In the meeting · {participants.length}</p>
          {moderate && participants.length > 1 && <button type="button" onClick={() => moderate.mute()} className="rounded-full px-2 pb-1 text-[12px] font-semibold text-accent hover:underline">Mute all</button>}
        </div>
        <ul>{participants.map((p) => <Here key={p.identity} participant={p} person={attendees.find((a) => a.id === p.identity)} host={p.identity === hostId} coHost={coHosts.includes(p.identity)}
          onTask={onTask && !p.isLocal && p.identity !== undefined ? () => onTask(p.identity) : undefined} onCoHost={onCoHost ? () => onCoHost(p.identity, !coHosts.includes(p.identity)) : undefined} handUp={!!hands[p.identity]} moderate={moderate} pinned={pinned === p.identity} onPin={participants.length > 1 ? () => onPin(p.identity) : undefined} />)}</ul>
      </div>
      {waiting.length > 0 && (
        <div>
          <p className={heading}>Not joined yet · {waiting.length}</p>
          <ul>
            {waiting.map((a) => (
              <li key={a.id} className="flex items-center gap-3 px-2 py-2 opacity-60">
                <Avatar user={a} path={`/employees/${a.id}/photo`} defer className={avatar} />
                <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{a.name}{a.id === hostId && <span className="font-semibold text-accent"> (Host)</span>}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function EmojiGrid({ emojis, onPick, className }) {
  return (
    <div className={className}>
      {emojis.map((e) => <button key={e} type="button" onClick={() => onPick(e)} aria-label={e} className="grid h-9 w-9 place-items-center rounded-lg transition hover:scale-125 hover:bg-soft"><Emoji e={e} size={24} /></button>)}
    </div>
  );
}

function Message({ message, hostId, reactions, onReact, me }) {
  const [picking, setPicking] = useState(false);
  const mine = message.from?.isLocal;
  return (
    <li className={`group ${mine ? 'text-right' : ''}`}>
      <p className="text-[11px] text-muted">{mine ? 'You' : message.from?.name}{message.from?.identity === hostId && ' (Host)'}</p>
      <div className={`mt-0.5 flex items-center gap-1 ${mine ? 'flex-row-reverse' : ''}`}>
        <p className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-left text-[13.5px] ${mine ? 'bg-accent text-white' : 'bg-soft'}`}>{withEmoji(message.message)}</p>
        <button type="button" onClick={() => setPicking((v) => !v)} aria-label="React to this message" aria-expanded={picking}
          className={`${small} opacity-0 focus:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100`}><Icon name="smile" size={16} /></button>
      </div>
      {picking && <EmojiGrid emojis={REACTIONS} onPick={(e) => { setPicking(false); onReact(message.id, e); }} className="mt-1 inline-flex rounded-full border border-line bg-surface px-1 shadow-card" />}
      {reactions && Object.keys(reactions).length > 0 && (
        <div className={`mt-1 flex flex-wrap gap-1 ${mine ? 'justify-end' : ''}`}>
          {Object.entries(reactions).map(([emoji, who]) => (
            <button key={emoji} type="button" onClick={() => onReact(message.id, emoji)} aria-pressed={who.includes(me)}
              className={`rounded-full border px-2 py-0.5 text-[12px] ${who.includes(me) ? 'border-accent bg-tint' : 'border-line bg-surface'}`}><Emoji e={emoji} size={16} /> {who.length}</button>
          ))}
        </div>
      )}
    </li>
  );
}

export function Chat({ chat, hostId, reactions, onReact, me, off, onSent }) {
  const [text, setText] = useState('');
  const [picking, setPicking] = useState(false);
  const end = useRef(null);
  const input = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [chat.chatMessages.length]);
  async function submit(e) {
    e.preventDefault();
    const message = text.trim();
    if (!message || off) return;
    setPicking(false);
    await chat.send(message);
    onSent(message);
    setText('');
  }
  return (
    <>
      <ul className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        {chat.chatMessages.length === 0 && (
          <li className="flex flex-col items-center gap-3 py-10 text-center text-[13px] text-muted">
            <span className="grid h-12 w-12 place-items-center rounded-full bg-tint text-accent-dark"><Icon name="chat" /></span>
            No messages yet. Messages are saved with the meeting.
          </li>
        )}
        {chat.chatMessages.map((m) => <Message key={m.id} message={m} hostId={hostId} reactions={reactions[m.id]} onReact={onReact} me={me} />)}
        <li ref={end} />
      </ul>
      {off && <p className="border-t border-line px-4 py-3 text-center text-[12.5px] font-semibold text-muted">The host turned chat off.</p>}
      {!off && picking && <EmojiGrid emojis={EMOJIS} onPick={(e) => { setText((t) => t + e); input.current?.focus(); }} className="flex max-h-32 flex-wrap overflow-y-auto border-t border-line p-2" />}
      <form onSubmit={submit} className={`items-center gap-2 border-t border-line p-3 ${off ? 'hidden' : 'flex'}`}>
        <button type="button" onClick={() => setPicking((v) => !v)} aria-label="Add an emoji" aria-expanded={picking} className={`${small} ${picking ? 'bg-tint text-accent' : ''}`}><Icon name="smile" size={18} /></button>
        <input ref={input} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Message everyone" aria-label="Message" className="min-w-0 flex-1 rounded-full border border-line bg-surface px-4 py-2 text-[16px] text-ink outline-none placeholder:text-muted/70 focus:border-accent sm:text-[13.5px]" />
        <button type="submit" disabled={chat.isSending || !text.trim()} aria-label="Send" className={`grid h-10 w-10 flex-none place-items-center rounded-full disabled:opacity-40 ${lit}`}><Icon name="send" size={16} /></button>
      </form>
    </>
  );
}
