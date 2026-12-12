import { useEffect, useRef, useState } from 'react';
import {
  ConnectionQualityIndicator, ConnectionStateToast, RoomAudioRenderer, StartAudio, VideoTrack,
  isTrackReference, useChat, useIsMuted, useIsRecording, useIsSpeaking, useLocalParticipant, useParticipants, useSpeakingParticipants, useTracks,
} from '@livekit/components-react';
import { Track } from 'livekit-client';
import Avatar from './Avatar.jsx';
import Emoji, { withEmoji } from './Emoji.jsx';
import Icon from './meetingIcons.jsx';
import { Labelled, NoiseKeeper, ReactionButton, Toggle, lit, plain, round } from './MeetingControls.jsx';
import MeetingGrid from './MeetingGrid.jsx';
import MoreMenu from './MeetingMore.jsx';
import { Chat, People } from './MeetingPanel.jsx';
import { useToast } from './Toast.jsx';
import { useMeetingSignals } from '../lib/meetingSignals.js';
import { muteInMeeting, removeFromMeeting } from '../lib/teamApi.js';

// Phones and tablets cannot share their screen from the browser.
const canShareScreen = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;
// A shared screen is mostly text: send it sharp, in one size, and drop frames rather than detail on a slow line.
const screenCapture = { audio: true, selfBrowserSurface: 'exclude', surfaceSwitching: 'include', contentHint: 'detail', resolution: { width: 1920, height: 1080, frameRate: 15 } };
const screenPublish = { simulcast: false, screenShareEncoding: { maxBitrate: 3_000_000, maxFramerate: 15 }, degradationPreference: 'maintain-resolution' };

// A touch screen with no mouse: a phone or tablet, with a front and a back camera.
const isPhone = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

/** Switches between the front and back camera. */
function FlipCamera() {
  const toast = useToast();
  const { cameraTrack } = useLocalParticipant();
  const [busy, setBusy] = useState(false);
  async function flip() {
    const track = cameraTrack?.videoTrack;
    if (!track) return;
    setBusy(true);
    try {
      const facing = track.mediaStreamTrack.getSettings().facingMode;
      await track.restartTrack({ facingMode: facing === 'environment' ? 'user' : 'environment' });
    } catch {
      toast.error('Could not switch the camera.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <button type="button" onClick={flip} disabled={busy} aria-label="Switch camera" title="Switch camera" className="absolute left-3 top-3 z-[1] grid h-10 w-10 place-items-center rounded-full bg-black/55 text-white backdrop-blur disabled:opacity-50">
      <Icon name="flip" size={18} />
    </button>
  );
}

const overlay = 'grid h-9 w-9 place-items-center rounded-full bg-black/55 text-white backdrop-blur transition hover:bg-black/75';

const canFullscreen = typeof document !== 'undefined' && !!document.fullscreenEnabled;

/** Whether something is on the full screen, kept right when the person presses Escape. */
function useFullscreen() {
  const [element, setElement] = useState(null);
  useEffect(() => {
    const changed = () => setElement(document.fullscreenElement);
    document.addEventListener('fullscreenchange', changed);
    return () => {
      document.removeEventListener('fullscreenchange', changed);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);
  const toggle = (target) => (document.fullscreenElement ? document.exitFullscreen() : target?.requestFullscreen?.())?.catch?.(() => {});
  return [element, toggle];
}

/** One person, or one shared screen. */
function Tile({ trackRef, person, compact, host, handUp, pinned, onPin }) {
  const { participant, source } = trackRef;
  const box = useRef(null);
  const speaking = useIsSpeaking(participant);
  const muted = useIsMuted({ participant, source: Track.Source.Microphone });
  const hidden = useIsMuted(trackRef);
  const sharing = source === Track.Source.ScreenShare;
  const showVideo = isTrackReference(trackRef) && !hidden;
  const name = participant.name || 'Guest';
  const media = trackRef.publication?.track?.mediaStreamTrack;
  const back = media?.getSettings?.().facingMode === 'environment';
  const [onFull, toggleFull] = useFullscreen();
  const full = !!onFull && onFull === box.current;
  return (
    <div ref={box} className={`meeting-tile group relative h-full w-full overflow-hidden rounded-2xl border shadow-card transition ${speaking && !sharing ? 'border-accent ring-2 ring-accent' : 'border-line'}`}>
      {showVideo ? (
        <VideoTrack trackRef={trackRef} className={`absolute inset-0 h-full w-full ${sharing ? 'bg-black object-contain' : 'object-cover'} ${!sharing && participant.isLocal && !back ? '-scale-x-100' : ''}`} />
      ) : (
        <div className="grid h-full w-full place-items-center">
          <Avatar user={person ?? { name }} path={`/employees/${participant.identity}/photo`}
            className={`grid place-items-center overflow-hidden rounded-full bg-gradient-to-br from-accent to-accent-dark font-display font-extrabold text-white shadow-lift ${speaking ? 'meeting-speaking' : ''} ${compact ? 'h-14 w-14 text-xl' : 'h-24 w-24 text-4xl sm:h-36 sm:w-36 sm:text-6xl'}`} />
        </div>
      )}
      {!sharing && participant.isLocal && showVideo && isPhone && <FlipCamera />}
      {!sharing && <ConnectionQualityIndicator participant={participant} className="meeting-quality" />}
      {handUp && !sharing && <span className="meeting-hand" title="Hand raised"><Emoji e="✋" size={30} /></span>}
      <div className={`absolute bottom-2 right-2 z-[1] flex gap-1.5 transition focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100 ${pinned || full ? 'opacity-100' : 'opacity-70'}`}>
        {onPin && <button type="button" onClick={onPin} aria-pressed={pinned} aria-label={pinned ? `Unpin ${name}` : `Pin ${name}`} title={pinned ? 'Unpin' : 'Pin to the big view'} className={`${overlay} ${pinned ? '!bg-accent' : ''}`}><Icon name="pin" size={16} /></button>}
        {canFullscreen && !compact && <button type="button" onClick={() => toggleFull(box.current)} aria-label={full ? 'Exit full screen' : 'Full screen'} title={full ? 'Exit full screen' : 'Full screen'} className={overlay}><Icon name={full ? 'shrink' : 'expand'} size={16} /></button>}
      </div>
      <div className={`absolute bottom-3 left-3 flex ${compact ? 'max-w-[calc(100%-4rem)]' : 'max-w-[calc(100%-6.5rem)]'} items-center gap-1.5 rounded-full bg-black/55 px-3 py-1 text-[12.5px] font-semibold text-white backdrop-blur`}>
        {!sharing && muted && <span className="text-red-300"><Icon name="micOff" size={14} /></span>}
        <span className="truncate">{sharing ? `${name}'s screen` : `${name}${host ? ' (Host)' : ''}${participant.isLocal ? ' (you)' : ''}`}</span>
      </div>
    </div>
  );
}

const keyOf = (t) => `${t.participant.identity}:${t.source}`;
/** Time since the meeting's start, or how long until it starts. */
function Clock({ startsAt }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const diff = Math.round((now - new Date(startsAt).getTime()) / 1000);
  const s = Math.abs(diff);
  const two = (n) => String(n).padStart(2, '0');
  const text = `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ''}${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
  return <span className="tabular-nums">{diff < 0 ? `Starts in ${text}` : text}</span>;
}

/** Ctrl+D turns the microphone on and off, Ctrl+E the camera, as in other meeting apps. */
function useShortcuts() {
  const { localParticipant } = useLocalParticipant();
  useEffect(() => {
    const press = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.repeat) return;
      const key = e.key.toLowerCase();
      if (key !== 'd' && key !== 'e') return;
      e.preventDefault();
      const change = key === 'd'
        ? localParticipant.setMicrophoneEnabled(!localParticipant.isMicrophoneEnabled)
        : localParticipant.setCameraEnabled(!localParticipant.isCameraEnabled);
      change.catch(() => {});
    };
    let talking = false;
    const busy = (el) => el?.closest?.('input, textarea, select, button, a, [contenteditable], [role=dialog], [role=menu]');
    const hold = (e) => {
      if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || busy(e.target) || localParticipant.isMicrophoneEnabled) return;
      e.preventDefault();
      talking = true;
      localParticipant.setMicrophoneEnabled(true).catch(() => {});
    };
    const release = (e) => {
      if (!talking || (e.type === 'keyup' && e.code !== 'Space')) return;
      talking = false;
      localParticipant.setMicrophoneEnabled(false).catch(() => {});
    };
    window.addEventListener('keydown', press);
    window.addEventListener('keydown', hold);
    window.addEventListener('keyup', release);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('keydown', press);
      window.removeEventListener('keydown', hold);
      window.removeEventListener('keyup', release);
      window.removeEventListener('blur', release);
    };
  }, [localParticipant]);
}

export default function MeetingStage({ meetingId, pass, onEnd, onLeave }) {
  const toast = useToast();
  const tracks = useTracks([{ source: Track.Source.Camera, withPlaceholder: true }, { source: Track.Source.ScreenShare, withPlaceholder: false }]);
  const everyone = useParticipants();
  const { localParticipant } = useLocalParticipant();
  const recording = useIsRecording();
  const chat = useChat();
  const signals = useMeetingSignals(pass.hostId);
  useShortcuts();
  const [onFull, toggleFull] = useFullscreen();
  const full = !!onFull && onFull === document.documentElement;
  const [layout, setLayout] = useState('auto');
  const [selfHidden, setSelfHidden] = useState(false);
  const speaker = useSpeakingParticipants()[0];
  const stage = useRef(null);
  // The side panel: people, chat or closed. Wide screens have room for it from the start.
  const [panel, setPanel] = useState(() => (window.innerWidth >= 1280 ? 'people' : null));
  const [pin, setPin] = useState(null);
  const [seen, setSeen] = useState(0);
  const unread = panel === 'chat' ? 0 : chat.chatMessages.length - seen;
  useEffect(() => { if (panel === 'chat') setSeen(chat.chatMessages.length); }, [panel, chat.chatMessages.length]);
  const toggle = (name) => setPanel((p) => (p === name ? null : name));
  const handUp = !!signals.hands[localParticipant.identity];

  // The host comes first, then raised hands in the order they went up, then everyone else.
  const rank = (p) => (p.identity === pass.hostId ? 0 : signals.hands[p.identity] ?? Number.MAX_SAFE_INTEGER);
  const participants = [...everyone].sort((a, b) => rank(a) - rank(b));
  const person = (t) => pass.attendees.find((a) => a.id === t.participant.identity);
  const all = [...tracks].sort((a, b) => rank(a.participant) - rank(b.participant));
  // Your own video can be put away once someone else is there.
  const ordered = selfHidden && everyone.length > 1 ? all.filter((t) => !(t.participant.isLocal && t.source === Track.Source.Camera)) : all;
  const pinnedTile = ordered.find((t) => keyOf(t) === pin);
  const shared = ordered.find((t) => t.source === Track.Source.ScreenShare);
  // Spotlight follows whoever is talking; it keeps the last one when the room goes quiet.
  const lastSpeaker = useRef(null);
  if (speaker && !speaker.isLocal) lastSpeaker.current = speaker.identity;
  const talking = ordered.find((t) => t.participant.identity === lastSpeaker.current) ?? ordered.find((t) => !t.participant.isLocal) ?? ordered[0];
  const focus = pinnedTile ?? (layout === 'spotlight' ? shared ?? talking : layout === 'auto' ? shared : undefined);
  const others = focus ? (layout === 'spotlight' ? [] : ordered.filter((t) => t !== focus)) : ordered;
  const togglePin = (key) => setPin((p) => (p === key ? null : key));
  const tile = (t, extra) => (
    <Tile trackRef={t} person={person(t)} host={t.participant.identity === pass.hostId} handUp={!!signals.hands[t.participant.identity]}
      pinned={keyOf(t) === pin} onPin={all.length > 1 ? () => togglePin(keyOf(t)) : undefined} {...extra} />
  );

  async function smallWindow() {
    const video = stage.current?.querySelector('video');
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else if (video) await video.requestPictureInPicture();
      else toast.error('Turn a camera on or share a screen to use the small window.');
    } catch {
      toast.error('This browser could not open the small window.');
    }
  }
  const more = [
    { label: 'People', icon: 'people', run: () => toggle('people'), phoneOnly: true },
    canFullscreen && { label: full ? 'Exit full screen' : 'Full screen', icon: full ? 'shrink' : 'expand', run: () => toggleFull(document.documentElement) },
    typeof document !== 'undefined' && document.pictureInPictureEnabled && { label: 'Small floating window', icon: 'pip', run: smallWindow },
    { label: selfHidden ? 'Show my video' : 'Hide my video for me', icon: selfHidden ? 'eye' : 'eyeOff', run: () => setSelfHidden((v) => !v) },
    pass.hostId === localParticipant.identity && Object.keys(signals.hands).length > 0 && { label: 'Lower all hands', icon: 'hand', run: signals.lowerAll },
  ];
  const tab = (name) => `flex-1 rounded-full px-3 py-1.5 text-[13px] font-semibold transition ${panel === name ? 'bg-surface text-accent shadow-card' : 'text-muted hover:text-accent'}`;

  const moderate = pass.canEnd ? {
    mute: (identity) => muteInMeeting(meetingId, identity).catch((e) => toast.error(e.message)),
    remove: (identity) => removeFromMeeting(meetingId, identity).catch((e) => toast.error(e.message)),
  } : null;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/meetings/${meetingId}/room`);
      toast.success('Meeting link copied. Only invited people can join with it.');
    } catch {
      toast.error('Could not copy the link.');
    }
  }

  return (
    <>
      <header className="flex flex-none flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6">
        <div className="flex min-w-0 items-center gap-4">
          <img src="/brand/logo-horizontal.png" alt="NandiVex Technologies" className="hidden h-8 w-auto sm:block" />
          <div className="min-w-0 sm:border-l sm:border-line sm:pl-4">
            <h1 className="truncate text-base">{pass.title}</h1>
            <p className="text-[12.5px] text-muted"><Clock startsAt={pass.startsAt} /></p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {recording && <span className="inline-flex items-center gap-2 rounded-full border border-red-200 bg-red-50 px-3 py-1.5 text-[12.5px] font-semibold text-red-600" role="status" title={pass.recorded ? 'Recorded for the organiser, Admins, Co-Founders and the Super Admin' : undefined}><span className="h-2 w-2 animate-pulse rounded-full bg-red-500" /><span className="max-sm:hidden">Recording audio</span><span className="sm:hidden">REC</span></span>}
          <button type="button" onClick={copyLink} aria-label="Copy meeting link" title="Copy meeting link" className={`grid h-9 w-9 place-items-center rounded-full border ${plain}`}><Icon name="link" size={16} /></button>
          {canFullscreen && <button type="button" onClick={() => toggleFull(document.documentElement)} aria-label={full ? 'Exit full screen' : 'Full screen'} title={full ? 'Exit full screen' : 'Full screen'} className={`grid h-9 w-9 place-items-center rounded-full border ${full ? lit : plain}`}><Icon name={full ? 'shrink' : 'expand'} size={16} /></button>}
          {pass.canEnd && <button type="button" onClick={onEnd} className="rounded-full bg-red-600 px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-red-700">End<span className="max-sm:hidden"> meeting</span></button>}
        </div>
      </header>

      <div ref={stage} className="relative flex min-h-0 flex-1 gap-3 p-3 sm:gap-4 sm:p-4">
        {focus ? (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 md:flex-row">
            <div className="min-h-0 flex-1">{tile(focus)}</div>
            {others.length > 0 && (
              <ul className="flex flex-none gap-3 overflow-auto p-0.5 md:w-56 md:flex-col">
                {others.map((t) => <li key={keyOf(t)} className="aspect-video w-40 flex-none md:w-full">{tile(t, { compact: true })}</li>)}
              </ul>
            )}
          </div>
        ) : (
          <MeetingGrid items={others.map((t) => ({ key: keyOf(t), tile: (compact) => tile(t, { compact }) }))} />
        )}

        <div className="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-40 flex flex-col items-center gap-1.5" role="status" aria-live="polite">
          {signals.notices.slice(-2).map((n) => <p key={n.id} className="max-w-[90%] truncate rounded-full bg-black/80 px-4 py-1.5 text-[12.5px] font-semibold text-white shadow-lift">{withEmoji(n.text)}</p>)}
        </div>
        <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden" aria-hidden="true">
          {signals.floating.map((f) => (
            <span key={f.id} className="meeting-float absolute bottom-4 flex flex-col items-center" style={{ left: `${f.left}%` }}>
              <Emoji e={f.emoji} size={52} />
              <span className="rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">{f.name}</span>
            </span>
          ))}
        </div>

        {panel && (
          <aside className="absolute inset-3 z-10 flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card sm:static sm:w-80 sm:flex-none xl:w-96" aria-label={panel === 'chat' ? 'Chat' : 'People'}>
            <header className="flex items-center gap-2 border-b border-line p-3">
              <div className="flex flex-1 rounded-full bg-soft p-1">
                <button type="button" onClick={() => setPanel('people')} aria-pressed={panel === 'people'} className={tab('people')}>People · {participants.length}</button>
                <button type="button" onClick={() => setPanel('chat')} aria-pressed={panel === 'chat'} className={tab('chat')}>Chat</button>
              </div>
              <button type="button" onClick={() => setPanel(null)} aria-label="Close panel" className="rounded-full p-1.5 text-muted hover:bg-soft hover:text-ink"><Icon name="close" size={16} /></button>
            </header>
            {panel === 'chat'
              ? <Chat chat={chat} hostId={pass.hostId} reactions={signals.reactions} onReact={signals.react} me={localParticipant.identity} />
              : <People participants={participants} attendees={pass.attendees} hostId={pass.hostId} hands={signals.hands} moderate={moderate}
                  pinned={pin?.split(':')[0]} onPin={(identity) => togglePin(`${identity}:${Track.Source.Camera}`)} />}
          </aside>
        )}
      </div>

      <footer className="flex flex-none flex-wrap items-start justify-center gap-1 border-t border-line bg-surface px-1.5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:gap-4 sm:px-4">
        <Toggle source={Track.Source.Microphone} text="Microphone" label="Unmute" on="Mute" icon="mic" iconOff="micOff" kind="audioinput" />
        <Toggle source={Track.Source.Camera} text="Camera" label="Start camera" on="Stop camera" icon="cam" iconOff="camOff" kind="videoinput" />
        {canShareScreen && <Toggle source={Track.Source.ScreenShare} text="Share screen" label="Share screen" on="Stop sharing" icon="screen" iconOff="screen" offStyle={plain} onStyle={lit}
          captureOptions={screenCapture} publishOptions={screenPublish} />}
        <ReactionButton onPick={signals.emoji} />
        <Labelled text={handUp ? 'Lower hand' : 'Raise hand'}>
          <button type="button" onClick={() => signals.raise(!handUp)} aria-pressed={handUp} aria-label={handUp ? 'Lower hand' : 'Raise hand'} title={handUp ? 'Lower hand' : 'Raise hand'} className={`${round} ${handUp ? lit : plain}`}><Icon name="hand" /></button>
        </Labelled>
        <div className="max-sm:hidden">
          <Labelled text="People">
            <button type="button" onClick={() => toggle('people')} aria-pressed={panel === 'people'} aria-label="People" title="People" className={`${round} ${panel === 'people' ? lit : plain}`}><Icon name="people" /></button>
          </Labelled>
        </div>
        <Labelled text="Chat">
          <button type="button" onClick={() => toggle('chat')} aria-pressed={panel === 'chat'} aria-label="Chat" title="Chat" className={`relative ${round} ${panel === 'chat' ? lit : plain}`}>
            <Icon name="chat" />
            {unread > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-sun px-1 text-[11px] font-bold text-night">{unread}</span>}
          </button>
        </Labelled>
        <MoreMenu layout={layout} onLayout={(value) => { setLayout(value); setPin(null); }} items={more} />
        <button type="button" onClick={onLeave} aria-label="Leave" title="Leave" className="meeting-leave"><Icon name="leave" /><span className="hidden sm:inline">Leave</span></button>
      </footer>
      <NoiseKeeper />
      <RoomAudioRenderer />
      <StartAudio label="Turn on sound" className="!absolute !left-1/2 !top-20 !-translate-x-1/2" />
      <ConnectionStateToast />
    </>
  );
}
