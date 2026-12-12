import { useEffect, useRef, useState } from 'react';
import {
  ConnectionQualityIndicator, ConnectionStateToast, DisconnectButton, MediaDeviceMenu, RoomAudioRenderer, StartAudio, VideoTrack,
  isTrackReference, useChat, useIsMuted, useIsRecording, useIsSpeaking, useLocalParticipant, useParticipants, useTrackToggle, useTracks,
} from '@livekit/components-react';
import { Track } from 'livekit-client';
import Avatar from './Avatar.jsx';
import Icon from './meetingIcons.jsx';
import { useToast } from './Toast.jsx';
import { applyNoiseFilter, noiseFilterSupported } from '../lib/noiseFilter.js';

const round = 'grid h-11 w-11 sm:h-12 sm:w-12 place-items-center rounded-full border transition disabled:opacity-50';
const plain = 'border-line bg-surface text-ink shadow-card hover:border-accent hover:text-accent';
const off = 'border-red-200 bg-red-50 text-red-600 hover:bg-red-100';
const lit = 'border-accent bg-accent text-white hover:bg-accent-dark';
const soft = 'border-accent/40 bg-tint text-accent-dark hover:bg-accent/15';
// Phones and tablets cannot share their screen from the browser.
const canShareScreen = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;

/** A button's name under it, on wider screens. */
function Labelled({ text, children }) {
  return (
    <div className="flex flex-col items-center gap-1">
      {children}
      <span className="hidden text-[11px] font-semibold text-muted md:block" aria-hidden="true">{text}</span>
    </div>
  );
}

function Toggle({ source, text, label, on, icon, iconOff, offStyle = off, onStyle = plain, kind, captureOptions }) {
  const { buttonProps, enabled } = useTrackToggle({ source, captureOptions, className: round });
  const { className, children, ...props } = buttonProps;
  const name = enabled ? on : label;
  return (
    <Labelled text={text}>
      <div className="relative flex items-center">
        <button {...props} type="button" aria-label={name} title={name} className={`${round} ${enabled ? onStyle : offStyle}`}><Icon name={enabled ? icon : iconOff} /></button>
        {kind && <div className="meeting-devices"><MediaDeviceMenu kind={kind} aria-label={`Choose ${kind === 'audioinput' ? 'microphone' : 'camera'}`} /></div>}
      </div>
    </Labelled>
  );
}

/** Keeps the noise filter on the microphone in step with the switch, also after a device change. */
function NoiseControl({ noise, setNoise }) {
  const toast = useToast();
  const { microphoneTrack } = useLocalParticipant();
  const track = microphoneTrack?.audioTrack;
  useEffect(() => {
    if (!track || !noiseFilterSupported) return;
    applyNoiseFilter(track, noise).catch((err) => {
      console.warn('noise filter', err);
      toast.error('Noise cancellation could not start on this browser.');
      setNoise(false);
    });
  }, [track, noise]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!noiseFilterSupported) return null;
  const name = noise ? 'Noise cancellation is on' : 'Noise cancellation is off';
  return (
    <Labelled text="Noise filter">
      <button type="button" onClick={() => setNoise(!noise)} aria-pressed={noise} aria-label={name} title={name} className={`${round} ${noise ? soft : plain}`}>
        <Icon name={noise ? 'wave' : 'noise'} />
      </button>
    </Labelled>
  );
}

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

/** One person, or one shared screen. */
function Tile({ trackRef, person, compact }) {
  const { participant, source } = trackRef;
  const speaking = useIsSpeaking(participant);
  const muted = useIsMuted({ participant, source: Track.Source.Microphone });
  const hidden = useIsMuted(trackRef);
  const sharing = source === Track.Source.ScreenShare;
  const showVideo = isTrackReference(trackRef) && !hidden;
  const name = participant.name || 'Guest';
  const media = trackRef.publication?.track?.mediaStreamTrack;
  const back = media?.getSettings?.().facingMode === 'environment';
  return (
    <div className={`meeting-tile relative h-full w-full overflow-hidden rounded-2xl border shadow-card transition ${speaking && !sharing ? 'border-accent ring-2 ring-accent' : 'border-line'}`}>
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
      <div className="absolute bottom-3 left-3 flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-full bg-black/55 px-3 py-1 text-[12.5px] font-semibold text-white backdrop-blur">
        {!sharing && muted && <span className="text-red-300"><Icon name="micOff" size={14} /></span>}
        <span className="truncate">{sharing ? `${name}'s screen` : participant.isLocal ? `${name} (you)` : name}</span>
      </div>
    </div>
  );
}

const keyOf = (t) => `${t.participant.identity}:${t.source}`;
// Columns for this many people, on a phone and on a wider screen.
const columns = (n) => (n <= 1 ? 'grid-cols-1' : n <= 4 ? 'grid-cols-1 sm:grid-cols-2' : n <= 9 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-4');

const avatar = 'grid h-9 w-9 flex-none place-items-center overflow-hidden rounded-full bg-accent text-[12px] font-bold text-white';

/** A person who is in the room. */
function Here({ participant, person }) {
  const speaking = useIsSpeaking(participant);
  const muted = useIsMuted({ participant, source: Track.Source.Microphone });
  const name = participant.name || 'Guest';
  return (
    <li className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-soft">
      <Avatar user={person ?? { name }} path={`/employees/${participant.identity}/photo`} className={`${avatar} ${speaking ? 'ring-2 ring-accent ring-offset-2' : ''}`} />
      <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{name}{participant.isLocal && <span className="text-muted"> (you)</span>}</span>
      <span className={muted ? 'text-red-500' : 'text-accent'} title={muted ? 'Muted' : 'Microphone on'}><Icon name={muted ? 'micOff' : 'mic'} size={16} /></span>
    </li>
  );
}

function People({ participants, attendees }) {
  const here = new Set(participants.map((p) => p.identity));
  const waiting = attendees.filter((a) => !here.has(a.id));
  const heading = 'px-2 pb-1 text-[11px] font-bold uppercase tracking-wide text-muted';
  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
      <div>
        <p className={heading}>In the meeting · {participants.length}</p>
        <ul>{participants.map((p) => <Here key={p.identity} participant={p} person={attendees.find((a) => a.id === p.identity)} />)}</ul>
      </div>
      {waiting.length > 0 && (
        <div>
          <p className={heading}>Not joined yet · {waiting.length}</p>
          <ul>
            {waiting.map((a) => (
              <li key={a.id} className="flex items-center gap-3 px-2 py-2 opacity-60">
                <Avatar user={a} path={`/employees/${a.id}/photo`} defer className={avatar} />
                <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{a.name}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Chat({ chat }) {
  const [text, setText] = useState('');
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [chat.chatMessages.length]);
  async function submit(e) {
    e.preventDefault();
    const message = text.trim();
    if (!message) return;
    await chat.send(message);
    setText('');
  }
  return (
    <>
      <ul className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        {chat.chatMessages.length === 0 && (
          <li className="flex flex-col items-center gap-3 py-10 text-center text-[13px] text-muted">
            <span className="grid h-12 w-12 place-items-center rounded-full bg-tint text-accent-dark"><Icon name="chat" /></span>
            No messages yet. Messages are gone when the meeting ends.
          </li>
        )}
        {chat.chatMessages.map((m) => (
          <li key={m.id} className={m.from?.isLocal ? 'text-right' : ''}>
            <p className="text-[11px] text-muted">{m.from?.isLocal ? 'You' : m.from?.name}</p>
            <p className={`mt-0.5 inline-block whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-left text-[13.5px] ${m.from?.isLocal ? 'bg-accent text-white' : 'bg-soft'}`}>{m.message}</p>
          </li>
        ))}
        <li ref={end} />
      </ul>
      <form onSubmit={submit} className="flex gap-2 border-t border-line p-3">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Message everyone" aria-label="Message" className="min-w-0 flex-1 rounded-full border border-line bg-surface px-4 py-2 text-[16px] sm:text-[13.5px] text-ink outline-none placeholder:text-muted/70 focus:border-accent" />
        <button type="submit" disabled={chat.isSending || !text.trim()} aria-label="Send" className={`grid h-10 w-10 flex-none place-items-center rounded-full disabled:opacity-40 ${lit}`}><Icon name="send" size={16} /></button>
      </form>
    </>
  );
}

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

export default function MeetingStage({ pass, noise, setNoise, onEnd }) {
  const tracks = useTracks([{ source: Track.Source.Camera, withPlaceholder: true }, { source: Track.Source.ScreenShare, withPlaceholder: false }]);
  const participants = useParticipants();
  const recording = useIsRecording();
  const chat = useChat();
  // The side panel: people, chat or closed. Wide screens have room for it from the start.
  const [panel, setPanel] = useState(() => (window.innerWidth >= 1280 ? 'people' : null));
  const [seen, setSeen] = useState(0);
  const unread = panel === 'chat' ? 0 : chat.chatMessages.length - seen;
  useEffect(() => { if (panel === 'chat') setSeen(chat.chatMessages.length); }, [panel, chat.chatMessages.length]);
  const toggle = (name) => setPanel((p) => (p === name ? null : name));

  const person = (t) => pass.attendees.find((a) => a.id === t.participant.identity);
  const screen = tracks.find((t) => t.source === Track.Source.ScreenShare);
  const others = screen ? tracks.filter((t) => t !== screen) : tracks;
  const tab = (name) => `flex-1 rounded-full px-3 py-1.5 text-[13px] font-semibold transition ${panel === name ? 'bg-surface text-accent shadow-card' : 'text-muted hover:text-accent'}`;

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
          {recording && <span className="inline-flex items-center gap-2 rounded-full border border-red-200 bg-red-50 px-3 py-1.5 text-[12.5px] font-semibold text-red-600" role="status" title={pass.recorded ? 'Recorded for the organiser, Admins, Co-Founders and the Super Admin' : undefined}><span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />Recording audio</span>}
          {pass.canEnd && <button type="button" onClick={onEnd} className="rounded-full bg-red-600 px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-red-700">End meeting</button>}
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1 gap-3 p-3 sm:gap-4 sm:p-4">
        {screen ? (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 md:flex-row">
            <div className="min-h-0 flex-1"><Tile trackRef={screen} /></div>
            <ul className="flex flex-none gap-3 overflow-auto p-0.5 md:w-56 md:flex-col">
              {others.map((t) => <li key={keyOf(t)} className="aspect-video w-40 flex-none md:w-full"><Tile trackRef={t} person={person(t)} compact /></li>)}
            </ul>
          </div>
        ) : (
          <ul className={`grid min-h-0 min-w-0 flex-1 auto-rows-fr gap-3 overflow-auto p-0.5 ${columns(others.length)}`}>
            {others.map((t) => <li key={keyOf(t)} className="min-h-[9rem]"><Tile trackRef={t} person={person(t)} compact={others.length > 6} /></li>)}
          </ul>
        )}
        {panel && (
          <aside className="absolute inset-3 z-10 flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card sm:static sm:w-80 sm:flex-none xl:w-96" aria-label={panel === 'chat' ? 'Chat' : 'People'}>
            <header className="flex items-center gap-2 border-b border-line p-3">
              <div className="flex flex-1 rounded-full bg-soft p-1">
                <button type="button" onClick={() => setPanel('people')} aria-pressed={panel === 'people'} className={tab('people')}>People · {participants.length}</button>
                <button type="button" onClick={() => setPanel('chat')} aria-pressed={panel === 'chat'} className={tab('chat')}>Chat</button>
              </div>
              <button type="button" onClick={() => setPanel(null)} aria-label="Close panel" className="rounded-full p-1.5 text-muted hover:bg-soft hover:text-ink"><Icon name="close" size={16} /></button>
            </header>
            {panel === 'chat' ? <Chat chat={chat} /> : <People participants={participants} attendees={pass.attendees} />}
          </aside>
        )}
      </div>

      <footer className="flex flex-none flex-wrap items-start justify-center gap-1.5 border-t border-line bg-surface px-1.5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:gap-4 sm:px-4">
        <Toggle source={Track.Source.Microphone} text="Microphone" label="Unmute" on="Mute" icon="mic" iconOff="micOff" kind="audioinput" />
        <Toggle source={Track.Source.Camera} text="Camera" label="Start camera" on="Stop camera" icon="cam" iconOff="camOff" kind="videoinput" />
        <NoiseControl noise={noise} setNoise={setNoise} />
        {canShareScreen && <Toggle source={Track.Source.ScreenShare} text="Share screen" label="Share screen" on="Stop sharing" icon="screen" iconOff="screen" offStyle={plain} onStyle={lit}
          captureOptions={{ audio: true, selfBrowserSurface: 'exclude', surfaceSwitching: 'include' }} />}
        <Labelled text="People">
          <button type="button" onClick={() => toggle('people')} aria-pressed={panel === 'people'} aria-label="People" title="People" className={`${round} ${panel === 'people' ? lit : plain}`}><Icon name="people" /></button>
        </Labelled>
        <Labelled text="Chat">
          <button type="button" onClick={() => toggle('chat')} aria-pressed={panel === 'chat'} aria-label="Chat" title="Chat" className={`relative ${round} ${panel === 'chat' ? lit : plain}`}>
            <Icon name="chat" />
            {unread > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-sun px-1 text-[11px] font-bold text-night">{unread}</span>}
          </button>
        </Labelled>
        <DisconnectButton aria-label="Leave" title="Leave" className="meeting-leave"><Icon name="leave" /><span className="hidden sm:inline">Leave</span></DisconnectButton>
      </footer>
      <RoomAudioRenderer />
      <StartAudio label="Turn on sound" className="!absolute !left-1/2 !top-20 !-translate-x-1/2" />
      <ConnectionStateToast />
    </>
  );
}
