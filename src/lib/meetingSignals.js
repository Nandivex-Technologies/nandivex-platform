import { useCallback, useEffect, useRef, useState } from 'react';
import { useDataChannel, useRoomContext } from '@livekit/components-react';
import { RoomEvent } from 'livekit-client';
import { play } from './meetingSounds.js';

/* The small things people send each other in a meeting besides sound, video and chat text: raised hands, emoji that
   float up the screen and reactions on a chat message. They travel as LiveKit data messages and are not stored. */

export const REACTIONS = ['👍', '❤️', '😂', '😮', '👏', '🎉'];
export const EMOJIS = [...REACTIONS, '😀', '😊', '😍', '🤔', '😅', '😎', '😢', '😡', '🙏', '👌', '🙌', '💯', '🔥', '✅', '❌', '👋', '🤝', '💪', '⭐', '🚀', '☕', '🎯', '👀', '💡'];

export function useMeetingSignals(moderators) {
  const room = useRoomContext();
  const [hands, setHands] = useState({}); // identity -> when the hand went up
  const [floating, setFloating] = useState([]);
  const [reactions, setReactions] = useState({}); // message id -> emoji -> identities
  const [notices, setNotices] = useState([]);
  const myHand = useRef(false);
  // The host and co-hosts, read when a message arrives.
  const runs = useRef(moderators);
  runs.current = moderators;

  const hand = (identity, up) => setHands((all) => {
    const next = { ...all };
    if (up) next[identity] ??= Date.now(); else delete next[identity];
    return next;
  });
  const float = (emoji, name) => {
    const id = crypto.randomUUID();
    // A little to one side or the other, so that several do not sit on top of each other.
    setFloating((all) => [...all.slice(-19), { id, emoji, name, drift: Math.round(Math.random() * 120 - 60) }]);
    setTimeout(() => setFloating((all) => all.filter((f) => f.id !== id)), 3500);
  };
  const mark = (messageId, emoji, identity, on) => setReactions((all) => {
    const forMessage = { ...all[messageId] };
    const who = new Set(forMessage[emoji]);
    if (on) who.add(identity); else who.delete(identity);
    if (who.size) forMessage[emoji] = [...who]; else delete forMessage[emoji];
    return { ...all, [messageId]: forMessage };
  });
  const notice = (text) => {
    const id = crypto.randomUUID();
    setNotices((all) => [...all.slice(-3), { id, text }]);
    setTimeout(() => setNotices((all) => all.filter((n) => n.id !== id)), 4000);
  };

  const receive = useCallback((message) => {
    const from = message.from;
    if (!from) return;
    let data;
    try { data = JSON.parse(new TextDecoder().decode(message.payload)); } catch { return; }
    if (data.type === 'hand') {
      hand(from.identity, !!data.up);
      if (data.up) { notice(`${from.name || 'Someone'} raised a hand ✋`); play('hand'); }
    } else if (data.type === 'lower' && runs.current.includes(from.identity)) {
      // The host or a co-host asked for all hands down.
      myHand.current = false;
      setHands({});
    } else if (data.type === 'emoji' && EMOJIS.includes(data.emoji)) {
      float(data.emoji, from.name || 'Guest');
      play('react');
    } else if (data.type === 'react' && typeof data.messageId === 'string' && EMOJIS.includes(data.emoji)) {
      mark(data.messageId, data.emoji, from.identity, !!data.on);
    }
  }, []);
  const { send } = useDataChannel('nv', receive);
  const sender = useRef(send);
  sender.current = send;
  const publish = useCallback((data) => { sender.current(new TextEncoder().encode(JSON.stringify(data)), { reliable: true }).catch(() => {}); }, []);

  // You hear yourself arrive, so you know at once that the meeting's sounds reach you.
  useEffect(() => { play('join'); }, []);

  useEffect(() => {
    const joined = (p) => {
      play('join');
      notice(`${p.name || 'Someone'} joined`);
      // Someone who arrives later has not seen a hand that is already up.
      if (myHand.current) setTimeout(() => publish({ type: 'hand', up: true }), 1500);
    };
    const left = (p) => { play('leave'); notice(`${p.name || 'Someone'} left`); hand(p.identity, false); };
    room.on(RoomEvent.ParticipantConnected, joined).on(RoomEvent.ParticipantDisconnected, left);
    return () => { room.off(RoomEvent.ParticipantConnected, joined).off(RoomEvent.ParticipantDisconnected, left); };
  }, [room, publish]);

  const me = () => room.localParticipant;
  return {
    hands,
    floating,
    reactions,
    notices,
    raise(up) {
      myHand.current = up;
      if (up) play('hand');
      hand(me().identity, up);
      publish({ type: 'hand', up });
    },
    lowerAll() {
      myHand.current = false;
      setHands({});
      publish({ type: 'lower' });
    },
    emoji(emoji) {
      float(emoji, 'You');
      play('react');
      publish({ type: 'emoji', emoji });
    },
    react(messageId, emoji) {
      const on = !reactions[messageId]?.[emoji]?.includes(me().identity);
      mark(messageId, emoji, me().identity, on);
      publish({ type: 'react', messageId, emoji, on });
    },
  };
}
