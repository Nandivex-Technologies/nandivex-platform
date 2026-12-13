import { useEffect, useRef, useState } from 'react';
import {
  AudioTrack, ConnectionQualityIndicator, useRoomContext, StartAudio, VideoTrack,
  isTrackReference, useChat, useConnectionState, useIsMuted, useIsRecording, useIsSpeaking, useLocalParticipant, useParticipants, useRoomInfo, useTracks,
} from '@livekit/components-react';
import { Track } from 'livekit-client';
import { canChooseSpeaker, flippedCamera, playbackVolume } from '../lib/meetingMedia.js';
import Avatar from './Avatar.jsx';
import Emoji, { withEmoji } from './Emoji.jsx';
import Icon from './meetingIcons.jsx';
import MeetingPolls from './MeetingPolls.jsx';
import InviteMenu from './InviteMenu.jsx';
import { copyGuestLink } from '../lib/guestLink.js';
import { useMeetingPolls } from '../lib/meetingPolls.js';
import { Labelled, ReactionButton, Toggle, lit, plain, round } from './MeetingControls.jsx';
import MeetingGrid from './MeetingGrid.jsx';
import MeetingInvite from './MeetingInvite.jsx';
import MeetingTask from './MeetingTask.jsx';
import MeetingWhiteboard from './MeetingWhiteboard.jsx';
import { useWhiteboard } from '../lib/whiteboard.js';
import MoreMenu, { BarButton } from './MeetingMore.jsx';
import { Chat, People } from './MeetingPanel.jsx';
import { useToast } from './Toast.jsx';
import { useMeetingSignals } from '../lib/meetingSignals.js';
import { play } from '../lib/meetingSounds.js';
import { useNoiseCancel } from '../lib/useNoiseCancel.js';
import { canAssign, useSession } from '../lib/session.jsx';
import { muteInMeeting, removeFromMeeting, saveMeetingChat, setMeetingControls, setMeetingSound } from '../lib/teamApi.js';

// Phones and tablets cannot share their screen from the browser.
const canShareScreen = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;
// A shared screen is mostly text: send it sharp, in one size, and drop frames rather than detail on a slow line.
const screenCapture = { audio: true, selfBrowserSurface: 'exclude', surfaceSwitching: 'include', contentHint: 'detail', resolution: { width: 1920, height: 1080, frameRate: 15 } };
const screenPublish = { simulcast: false, screenShareEncoding: { maxBitrate: 3_000_000, maxFramerate: 15 }, degradationPreference: 'maintain-resolution' };

// Render each remote track once. Shared media stays at its original level.
function MeetingAudio({ boost, outputDevice }) {
  const room = useRoomContext();
  const state = useConnectionState();
  const toast = useToast();
  const selected = useRef(false);
  const tracks = useTracks([Track.Source.Microphone, Track.Source.ScreenShareAudio, Track.Source.Unknown], { onlySubscribed: true });
  useEffect(() => {
    if (!outputDevice || selected.current || !canChooseSpeaker || state !== 'connected') return;
    selected.current = true;
    const failed = () => toast.error('Could not use the selected speaker. Check your audio output.');
    room.switchActiveDevice('audiooutput', outputDevice).then((ok) => { if (!ok) failed(); }, failed);
  }, [room, state, outputDevice, toast]);
  return (
    <div hidden>
      {tracks.filter((t) => !t.participant.isLocal && t.publication.kind === Track.Kind.Audio).map((t) => (
        <AudioTrack key={t.publication.trackSid} trackRef={t} volume={playbackVolume(t.source, boost)} />
      ))}
    </div>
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
      await track.restartTrack(flippedCamera(facing));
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
        <VideoTrack trackRef={trackRef} disablePictureInPicture className={`absolute inset-0 h-full w-full ${sharing ? 'bg-black object-contain' : 'object-cover'} ${!sharing && participant.isLocal && !back ? '-scale-x-100' : ''}`} />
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
  const parts = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0'));
  const soon = diff < 0;
  return (
    <span role="timer" title={soon ? 'Time until the meeting starts' : 'How long the meeting has been going'}
      className="inline-flex h-9 flex-none items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-ink">
      <span className="text-muted"><Icon name="clock" size={15} /></span>
      {soon && <span className="text-[12px] font-semibold text-muted max-sm:hidden">Starts in</span>}
      <span className="text-[13.5px] font-semibold leading-none tabular-nums">{parts.join(':')}</span>
    </span>
  );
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

/** `guest` is set for someone outside the company: it stands in for the login in the few things they may do. */
export default function MeetingStage({ meetingId, pass, onEnd, onLeave, guest, outputDevice }) {
  const toast = useToast();
  const tracks = useTracks([{ source: Track.Source.Camera, withPlaceholder: true }, { source: Track.Source.ScreenShare, withPlaceholder: false }]);
  const everyone = useParticipants();
  const { localParticipant } = useLocalParticipant();
  const recording = useIsRecording();
  const chat = useChat();
  // What the host has set, kept on the room so that everyone has it; the pass has it until the first change.
  const { metadata } = useRoomInfo();
  let controls = pass.controls;
  try { if (metadata) controls = JSON.parse(metadata); } catch { /* keep the pass's */ }
  const coHost = controls.coHosts.includes(localParticipant.identity);
  const runs = pass.canEnd || coHost;
  const signals = useMeetingSignals([pass.hostId, ...controls.coHosts]);
  const board = useWhiteboard([pass.hostId, ...controls.coHosts], meetingId, () => toast.error('The whiteboard was not saved.'));
  // Someone who may not close it for everyone can still put it away for themselves.
  const [boardAway, setBoardAway] = useState(false);
  const boardShown = !!board.open && !boardAway;
  const mayCloseBoard = runs || board.open?.by === localParticipant.identity;
  useEffect(() => { if (!board.open) setBoardAway(false); }, [board.open]);
  const toggleBoard = () => {
    if (!board.open) { if (!guest) board.show(); }
    else if (boardAway) setBoardAway(false);
    else if (mayCloseBoard) board.close();
    else setBoardAway(true);
  };
  // A phone's browser cannot share its screen. Instead a screenshot is picked and put on the board for everyone.
  const [shot, setShot] = useState(null);
  const shotPicker = useRef(null);
  const pickShot = () => {
    if (board.open && board.holder && !board.mine) { toast.error(`${board.holderName} is using the board. Ask them to press Done.`); return; }
    toast.success('A phone cannot share its screen live. Choose a screenshot and everyone sees it on the board.');
    shotPicker.current.click();
  };
  const showShot = (file) => {
    if (!file) return;
    setShot(file);
    setBoardAway(false);
    if (!board.open) board.show();
    else if (!board.mine) board.take();
  };
  const { user } = useSession();
  const mayTask = canAssign(user);
  const [invited, setInvited] = useState(pass.attendees);
  const [addRound, setAddRound] = useState(0); // a fresh list each time the add panel opens
  const [task, setTask] = useState(null); // the task being written in the side panel
  const change = (patch) => setMeetingControls(meetingId, patch).catch((e) => toast.error(e.message));
  const chatOff = controls.chatOff && !runs;
  const voiceBoost = controls.voiceBoost !== false;
  const noiseCancel = controls.noiseCancel !== false;
  useNoiseCancel(noiseCancel);
  const tune = (patch) => setMeetingSound(meetingId, patch).catch((e) => toast.error(e.message));
  const shareOff = controls.shareOff && !runs;
  // Says so when the host changes something.
  const [said, setSaid] = useState('');
  const before = useRef(controls);
  useEffect(() => {
    const was = before.current;
    before.current = controls;
    const text = was.locked !== controls.locked ? (controls.locked ? 'The meeting is locked' : 'The meeting is unlocked')
      : was.chatOff !== controls.chatOff ? (controls.chatOff ? 'The host turned chat off' : 'Chat is on again')
        : was.shareOff !== controls.shareOff ? (controls.shareOff ? 'Only the host can share a screen now' : 'Everyone can share a screen again')
          : was.voiceBoost !== controls.voiceBoost ? (controls.voiceBoost ? 'Voice boost is on' : 'Voice boost is off')
            : was.noiseCancel !== controls.noiseCancel ? (controls.noiseCancel ? 'Noise cancellation is on' : 'Noise cancellation is off')
              : was.coHosts.includes(localParticipant.identity) !== coHost ? (coHost ? 'You are now a co-host' : 'You are no longer a co-host') : '';
    if (!text) return undefined;
    setSaid(text);
    const timer = setTimeout(() => setSaid(''), 4000);
    return () => clearTimeout(timer);
  }, [controls.locked, controls.chatOff, controls.shareOff, controls.voiceBoost, controls.noiseCancel, coHost]); // eslint-disable-line react-hooks/exhaustive-deps
  // Not connected yet (also right after a refresh) is "connecting"; a meeting that is really lost goes back to the lobby.
  const state = useConnectionState();
  const joining = state === 'connected' ? '' : state.toLowerCase().includes('reconnecting') ? 'Reconnecting…' : 'Connecting…';
  useShortcuts();
  const [onFull, toggleFull] = useFullscreen();
  const full = !!onFull && onFull === document.documentElement;
  const [selfHidden, setSelfHidden] = useState(false);
  const stage = useRef(null);
  // The side panel: people, chat, task, add or closed. It slides in from the right when asked for.
  const [panel, setPanel] = useState(null);
  // What it last showed, so that it does not go blank while sliding away.
  const lastPanel = useRef('people');
  if (panel) lastPanel.current = panel;
  const view = lastPanel.current;
  const [pin, setPin] = useState(null);
  const [seen, setSeen] = useState(0);
  const unread = panel === 'chat' ? 0 : chat.chatMessages.length - seen;
  useEffect(() => { if (panel === 'chat') setSeen(chat.chatMessages.length); }, [panel, chat.chatMessages.length]);
  const toggle = (name) => setPanel((p) => (p === name ? null : name));
  // A new poll opens its panel, unless another panel is in use.
  const polls = useMeetingPolls(meetingId, {
    guest,
    onNew: (poll) => {
      play('chat');
      if (panel) toast.success(`New poll: ${poll.question}`);
      else setPanel('polls');
    },
    onError: (message) => toast.error(message),
  });
  // A sound for a new message from someone else, and for the whiteboard coming out.
  const heard = useRef(chat.chatMessages.length);
  useEffect(() => {
    const fresh = chat.chatMessages.slice(heard.current);
    heard.current = chat.chatMessages.length;
    if (fresh.some((m) => m.from?.identity !== localParticipant.identity)) play('chat');
  }, [chat.chatMessages, localParticipant.identity]);
  const boardOpen = !!board.open;
  useEffect(() => { if (boardOpen) play('board'); }, [boardOpen]);
  // A new form each time; switching to people or chat and back keeps what was typed.
  const closeTask = () => { setTask(null); setPanel(null); };
  const openAdd = () => { setAddRound((n) => n + 1); setPanel('add'); };
  const toggleAdd = () => (panel === 'add' ? setPanel(null) : openAdd());
  const toggleTask = () => (panel === 'task' ? setPanel(null) : task ? setPanel('task') : (setTask({ assignee: '', key: Date.now() }), setPanel('task')));
  const handUp = !!signals.hands[localParticipant.identity];

  // The host comes first, then raised hands in the order they went up, then everyone else.
  const rank = (p) => (p.identity === pass.hostId ? 0 : signals.hands[p.identity] ?? Number.MAX_SAFE_INTEGER);
  const participants = [...everyone].sort((a, b) => rank(a) - rank(b));
  const person = (t) => invited.find((a) => a.id === t.participant.identity);
  const all = [...tracks].sort((a, b) => rank(a.participant) - rank(b.participant));
  // Your own video can be put away once someone else is there.
  const ordered = selfHidden && everyone.length > 1 ? all.filter((t) => !(t.participant.isLocal && t.source === Track.Source.Camera)) : all;
  const pinnedTile = ordered.find((t) => keyOf(t) === pin);
  const shared = ordered.find((t) => t.source === Track.Source.ScreenShare);
  // Tiles, unless a tile is pinned or a screen is being shared: that one is shown large, the rest beside it.
  const focus = pinnedTile ?? shared;
  // With the board out, everyone's video moves to the side.
  const others = boardShown || !focus ? ordered : ordered.filter((t) => t !== focus);
  const togglePin = (key) => setPin((p) => (p === key ? null : key));
  const tile = (t, extra) => (
    <Tile trackRef={t} person={person(t)} host={t.participant.identity === pass.hostId} handUp={!!signals.hands[t.participant.identity]}
      pinned={keyOf(t) === pin} onPin={all.length > 1 ? () => togglePin(keyOf(t)) : undefined} {...extra} />
  );

  const boardItem = { label: !boardShown ? 'Open whiteboard' : mayCloseBoard ? 'Close whiteboard' : 'Hide whiteboard', icon: 'board', run: toggleBoard, active: boardShown };
  // Under More: what is not needed all the time.
  const more = [
    { label: 'People', icon: 'people', run: () => toggle('people'), group: 'view', phoneOnly: true },
    canFullscreen && { label: full ? 'Exit full screen' : 'Full screen', icon: full ? 'shrink' : 'expand', run: () => toggleFull(document.documentElement), group: 'view' },
    { label: selfHidden ? 'Show my video' : 'Hide my video for me', icon: selfHidden ? 'eye' : 'eyeOff', run: () => setSelfHidden((v) => !v), group: 'view', active: selfHidden },
    (!guest || board.open) && { ...boardItem, group: 'meeting', phoneOnly: true },
    mayTask && { label: 'Assign a task', icon: 'task', run: toggleTask, group: 'meeting', active: panel === 'task' },
    runs && { label: 'Add people', icon: 'addPerson', run: toggleAdd, group: 'meeting', active: panel === 'add' },
    runs && { label: controls.locked ? 'Unlock the meeting' : 'Lock the meeting', icon: controls.locked ? 'unlock' : 'lock', run: () => change({ locked: !controls.locked }), group: 'host', active: controls.locked },
    runs && { label: controls.chatOff ? 'Turn chat on' : 'Turn chat off for others', icon: 'chat', run: () => change({ chatOff: !controls.chatOff }), group: 'host', active: controls.chatOff },
    runs && { label: controls.shareOff ? 'Let everyone share a screen' : 'Stop others sharing screens', icon: 'stop', run: () => change({ shareOff: !controls.shareOff }), group: 'host', active: controls.shareOff },
    pass.canTune && { label: voiceBoost ? 'Turn voice boost off' : 'Turn voice boost on', icon: 'speaker', run: () => tune({ voiceBoost: !voiceBoost }), group: 'host', active: voiceBoost },
    pass.canTune && { label: noiseCancel ? 'Turn noise cancellation off' : 'Turn noise cancellation on', icon: 'mic', run: () => tune({ noiseCancel: !noiseCancel }), group: 'host', active: noiseCancel },
    runs && Object.keys(signals.hands).length > 0 && { label: 'Lower all hands', icon: 'hand', run: signals.lowerAll, group: 'host' },
  ];

  const moderate = runs ? {
    mute: (identity) => muteInMeeting(meetingId, identity).catch((e) => toast.error(e.message)),
    remove: (identity) => removeFromMeeting(meetingId, identity).catch((e) => toast.error(e.message)),
  } : null;

  const inviteGuest = (reset) => copyGuestLink(meetingId, reset).then(toast.success).catch((e) => toast.error(e.message));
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
            <h1 className="truncate text-base sm:text-lg">{pass.title}</h1>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Clock startsAt={pass.startsAt} />
          {controls.locked && <span className="grid h-9 w-9 place-items-center rounded-full bg-tint text-accent-dark" role="status" aria-label="The meeting is locked" title="Locked: nobody new can join"><Icon name="lock" size={16} /></span>}
          {recording && <span className="inline-flex items-center gap-2 rounded-full border border-red-200 bg-red-50 px-3 py-1.5 text-[12.5px] font-semibold text-red-600" role="status" title={pass.recorded ? 'Recorded for the organiser, Admins, Co-Founders and the Super Admin' : undefined}><span className="h-2 w-2 animate-pulse rounded-full bg-red-500" /><span className="max-sm:hidden">Recording audio</span><span className="sm:hidden">REC</span></span>}
          {!guest && <InviteMenu onTeam={copyLink} onGuest={pass.canInviteGuests ? inviteGuest : undefined} />}
          {canFullscreen && <button type="button" onClick={() => toggleFull(document.documentElement)} aria-label={full ? 'Exit full screen' : 'Full screen'} title={full ? 'Exit full screen' : 'Full screen'} className={`grid h-9 w-9 place-items-center rounded-full border ${full ? lit : plain}`}><Icon name={full ? 'shrink' : 'expand'} size={16} /></button>}
          {pass.canEnd && <button type="button" onClick={onEnd} className="rounded-full bg-red-600 px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-red-700">End<span className="max-sm:hidden"> meeting</span></button>}
        </div>
      </header>

      <div ref={stage} className="relative flex min-h-0 flex-1 gap-3 overflow-hidden p-3 sm:gap-4 sm:p-4">
        {boardShown || focus ? (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 md:flex-row">
              {boardShown ? <MeetingWhiteboard board={board} canTake={runs} canClose={mayCloseBoard} onAway={() => setBoardAway(true)} shot={shot} onShot={() => setShot(null)} /> : <div className="min-h-0 flex-1">{tile(focus)}</div>}
              {others.length > 0 && (
                <ul className={`flex flex-none gap-3 overflow-auto p-0.5 md:flex-col ${boardShown ? 'md:w-44' : 'md:w-56'}`}>
                  {others.map((t) => <li key={keyOf(t)} className="aspect-video w-40 flex-none md:w-full">{tile(t, { compact: true })}</li>)}
                </ul>
              )}
            </div>
          ) : (
            <MeetingGrid items={others.map((t) => ({ key: keyOf(t), big: t.participant.identity === pass.hostId || !!person(t)?.lead, tile: (compact) => tile(t, { compact }) }))} />
          )}

          <div className="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-40 flex flex-col items-center gap-1.5" role="status" aria-live="polite">
            {said && <p className="rounded-full bg-black/80 px-4 py-1.5 text-[12.5px] font-semibold text-white shadow-lift">{said}</p>}
            {joining && <p className="rounded-full bg-black/80 px-4 py-1.5 text-[12.5px] font-semibold text-white shadow-lift">{joining}</p>}
            {signals.notices.slice(-2).map((n) => <p key={n.id} className="toast-in max-w-[90%] truncate rounded-full bg-black/80 px-4 py-1.5 text-[12.5px] font-semibold text-white shadow-lift">{withEmoji(n.text)}</p>)}
          </div>
          <aside className={`absolute inset-3 z-10 flex overflow-hidden rounded-2xl border border-line bg-surface shadow-card transition-[transform,visibility] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none sm:flex-none ${view === 'task' ? 'sm:w-96 xl:w-[26rem]' : 'sm:w-80 xl:w-96'} ${panel ? 'visible translate-x-0 sm:relative sm:inset-auto' : 'invisible translate-x-[110%] sm:inset-y-4 sm:left-auto sm:right-4'}`}
          aria-label={{ people: 'People', chat: 'Chat', task: 'Assign a task', add: 'Add people', polls: 'Polls' }[view]}>
          <div className={`flex min-h-0 w-full flex-none flex-col ${view === 'task' ? 'sm:w-96 xl:w-[26rem]' : 'sm:w-80 xl:w-96'}`}>
            <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
              <h2 className="text-[16px] font-bold">{{ people: `People · ${participants.length}`, chat: 'Chat', task: 'Assign a task', add: 'Add people', polls: 'Polls' }[view]}</h2>
              <button type="button" onClick={view === 'task' ? closeTask : () => setPanel(null)} aria-label="Close panel" className="rounded-full p-1.5 text-muted hover:bg-soft hover:text-ink"><Icon name="close" size={16} /></button>
            </div>
            {task && (
              <div className={view === 'task' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>
                <MeetingTask key={task.key} invited={invited} assignee={task.assignee} onClose={closeTask} />
              </div>
            )}
            {view === 'polls' && <MeetingPolls {...polls} />}
            {view === 'add' && <MeetingInvite key={addRound} meetingId={meetingId} onAdded={(added) => setInvited((all) => [...all.filter((p) => !added.some((a) => a.id === p.id)), ...added])} onClose={() => setPanel(null)} />}
            {view === 'chat' && <Chat chat={chat} hostId={pass.hostId} reactions={signals.reactions} onReact={signals.react} me={localParticipant.identity} off={chatOff}
              onSent={(text) => (guest ? guest.chat(text) : saveMeetingChat(meetingId, text)).catch(() => toast.error('This message was not saved.'))} />}
            {view === 'people' && <People participants={participants} attendees={invited} hostId={pass.hostId} coHosts={controls.coHosts} hands={signals.hands} moderate={moderate}
              onAdd={runs ? openAdd : undefined}
              pinned={pin?.split(':')[0]} onPin={(identity) => togglePin(`${identity}:${Track.Source.Camera}`)} />}
          </div>
        </aside>
      </div>

      {/* The everyday buttons sit in the middle, people and chat on the right; everything else is under More. */}
      <footer className="meeting-bar relative flex flex-none flex-wrap items-start justify-center gap-1 border-t border-line bg-surface px-1.5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:gap-4 sm:px-4 lg:grid lg:grid-cols-[1fr_auto_1fr]">
        <span aria-hidden="true" className="hidden lg:block" />
        <div className="contents lg:flex lg:items-start lg:gap-3">
        <Toggle source={Track.Source.Microphone} text="Microphone" label="Unmute" on="Mute" icon="mic" iconOff="micOff" kind="audioinput" />
        <Toggle source={Track.Source.Camera} text="Camera" label="Start camera" on="Stop camera" icon="cam" iconOff="camOff" kind="videoinput" />
        {canShareScreen && !shareOff && <Toggle source={Track.Source.ScreenShare} text="Share screen" label="Share screen" on="Stop sharing" icon="screen" iconOff="screen" offStyle={plain} onStyle={lit}
          captureOptions={screenCapture} publishOptions={screenPublish} />}
        {!canShareScreen && !shareOff && !guest && (
          <Labelled text="Screenshot">
            <button type="button" onClick={pickShot} aria-label="Share a screenshot" title="Share a screenshot" className={`${round} ${plain}`}><Icon name="screen" /></button>
            <input ref={shotPicker} type="file" accept="image/*" className="hidden" onChange={(e) => { showShot(e.target.files[0]); e.target.value = ''; }} />
          </Labelled>
        )}
        <ReactionButton onPick={signals.emoji} floating={signals.floating} />
        <Labelled text={handUp ? 'Lower hand' : 'Raise hand'}>
          <button type="button" onClick={() => signals.raise(!handUp)} aria-pressed={handUp} aria-label={handUp ? 'Lower hand' : 'Raise hand'} title={handUp ? 'Lower hand' : 'Raise hand'} className={`${round} ${handUp ? lit : plain}`}><Icon name="hand" /></button>
        </Labelled>
        {(!guest || board.open) && <div className="max-sm:hidden"><BarButton text="Board" {...boardItem} /></div>}
        <div className="max-lg:order-2"><MoreMenu items={more} /></div>
        <button type="button" onClick={onLeave} aria-label="Leave" title="Leave" className="meeting-leave max-lg:order-3 lg:ml-2 lg:self-center"><Icon name="leave" /><span className="hidden sm:inline">Leave</span></button>
        </div>
        <div className="contents lg:flex lg:items-start lg:justify-end lg:gap-3">
        <div className="max-sm:hidden max-lg:order-1">
          <Labelled text="People">
            <button type="button" onClick={() => toggle('people')} aria-pressed={panel === 'people'} aria-label="People" title="People" className={`${round} ${panel === 'people' ? lit : plain}`}><Icon name="people" /></button>
          </Labelled>
        </div>
        <div className="max-lg:order-1">
          <Labelled text="Polls">
            <button type="button" onClick={() => toggle('polls')} aria-pressed={panel === 'polls'} aria-label="Polls" title="Polls" className={`relative ${round} ${panel === 'polls' ? lit : plain}`}>
              <Icon name="poll" />
              {polls.waiting > 0 && panel !== 'polls' && <span key={polls.waiting} className="meeting-pop absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-sun px-1 text-[11px] font-bold text-night">{polls.waiting}</span>}
            </button>
          </Labelled>
        </div>
        <div className="max-lg:order-1">
        <Labelled text="Chat">
          <button type="button" onClick={() => toggle('chat')} aria-pressed={panel === 'chat'} aria-label="Chat" title="Chat" className={`relative ${round} ${panel === 'chat' ? lit : plain}`}>
            <Icon name="chat" />
            {unread > 0 && <span key={unread} className="meeting-pop absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-sun px-1 text-[11px] font-bold text-night">{unread}</span>}
          </button>
        </Labelled>
        </div>
        </div>
      </footer>
      <MeetingAudio boost={voiceBoost} outputDevice={outputDevice} />
      <StartAudio label="Turn on sound" className="!absolute !left-1/2 !top-20 !-translate-x-1/2" />
    </>
  );
}
