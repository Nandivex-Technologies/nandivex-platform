import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { LiveKitRoom } from '@livekit/components-react';
import { DisconnectReason, VideoPresets } from 'livekit-client';
import '@livekit/components-styles';
import './meeting-room.css';
import Dialog from '../components/admin/Dialog.jsx';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import MeetingLobby from '../components/MeetingLobby.jsx';
import MeetingStage from '../components/MeetingStage.jsx';
import { useToast } from '../components/Toast.jsx';
import { guestRoom } from '../lib/guestApi.js';
import { loadMeetingPrefs, saveMeetingPrefs } from '../lib/meetingPrefs.js';
import { noiseContext, noiseFilterSupported } from '../lib/noiseFilter.js';
import { useWakeLock } from '../lib/useWakeLock.js';

const savedName = () => { try { return localStorage.getItem('nv-guest-name') ?? ''; } catch { return ''; } };

/** A short message in place of the meeting. */
function Note({ title, children }) {
  return (
    <div className="grid min-h-full place-items-center p-6">
      <div className="w-full max-w-sm rounded-3xl border border-line bg-surface p-8 text-center shadow-card">
        <img src="/brand/logo-horizontal.png" alt="NandiVex Technologies" className="mx-auto h-9 w-auto" />
        <h1 className="mt-5 text-xl">{title}</h1>
        {children}
      </div>
    </div>
  );
}

/** /guest/:id#key: someone outside the company writes their name and walks into one meeting. No account. */
export default function GuestMeeting() {
  const { id } = useParams();
  const { hash } = useLocation();
  const toast = useToast();
  const room = useMemo(() => guestRoom(id, hash.slice(1)), [id, hash]);
  const [meeting, setMeeting] = useState(null);
  const [error, setError] = useState('');
  const [pass, setPass] = useState(null);
  const [joining, setJoining] = useState(false);
  const [asking, setAsking] = useState(false);
  const [gone, setGone] = useState(''); // why the guest is no longer in the room
  const [name, setName] = useState(savedName);
  const [prefs, setPrefsState] = useState(loadMeetingPrefs);
  const setPrefs = useCallback((next) => { setPrefsState(next); saveMeetingPrefs(next); }, []);
  const leaving = useRef(false);
  useWakeLock(!!pass);

  // Asked again every little while, so that someone who came early gets in without reloading.
  useEffect(() => {
    if (pass || gone) return undefined;
    let live = true;
    const load = () => room.info().then((m) => { if (live) { setMeeting(m); setError(''); } }).catch((e) => { if (live) setError(e.message); });
    load();
    const timer = setInterval(load, 15000);
    return () => { live = false; clearInterval(timer); };
  }, [room, pass, gone]);

  useEffect(() => {
    if (!pass) return undefined;
    const warn = (e) => { if (!leaving.current) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pass]);

  async function join() {
    setJoining(true);
    if (noiseFilterSupported) noiseContext();
    try {
      leaving.current = false;
      setPass(await room.join(name.trim()));
      try { localStorage.setItem('nv-guest-name', name.trim()); } catch { /* private mode */ }
    } catch (err) {
      toast.error(err.message);
    }
    setJoining(false);
  }

  function out(reason) {
    leaving.current = true;
    setAsking(false);
    setPass(null);
    setGone(reason);
  }

  function left(reason) {
    if (leaving.current || reason === DisconnectReason.CLIENT_INITIATED) return;
    if (reason === DisconnectReason.ROOM_DELETED) out('The meeting has ended.');
    else if (reason === DisconnectReason.PARTICIPANT_REMOVED) out('You were removed from the meeting.');
    else {
      toast.error('The connection was lost. Join again.');
      setPass(null);
    }
  }

  const roomOptions = useMemo(() => ({
    adaptiveStream: { pixelDensity: 'screen' },
    dynacast: true,
    audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, voiceIsolation: true },
    videoCaptureDefaults: { resolution: VideoPresets.h720.resolution },
    publishDefaults: { dtx: true, red: true, simulcast: true },
    audioOutput: prefs.outputDevice ? { deviceId: prefs.outputDevice } : undefined,
  }), [pass]); // eslint-disable-line react-hooks/exhaustive-deps

  let content;
  if (gone) {
    content = <Note title={gone}><button type="button" onClick={() => { setGone(''); setMeeting(null); }} className="btn-line mt-5">Join again</button></Note>;
  } else if (pass) {
    content = (
      <LiveKitRoom serverUrl={pass.url} token={pass.token} connect options={roomOptions}
        audio={prefs.mic ? { deviceId: prefs.audioDevice || undefined } : false}
        video={prefs.cam ? { deviceId: prefs.videoDevice || undefined } : false}
        onDisconnected={left} onError={(e) => console.warn('meeting', e)}
        onMediaDeviceFailure={(_, kind) => kind && toast.error('Could not use the camera or microphone. Allow it in the browser and try again.')}
        className="flex h-full flex-col">
        <MeetingStage meetingId={id} pass={pass} guest={room} onLeave={() => setAsking(true)} />
      </LiveKitRoom>
    );
  } else if (error) {
    content = <Note title="You cannot join"><p role="alert" className="mt-2 text-[13.5px] text-muted">{error}</p></Note>;
  } else if (!meeting) {
    content = <div className="p-6"><LoadingSkeleton /></div>;
  } else if (meeting.problem) {
    content = <Note title={meeting.title}><p className="mt-2 text-[13.5px] text-muted">{meeting.problem}</p></Note>;
  } else {
    content = <MeetingLobby meeting={{ ...meeting, agenda: '', attendees: [] }} guest={{ name, setName }} prefs={prefs} setPrefs={setPrefs} onJoin={join} joining={joining} />;
  }

  return (
    <div className="meeting-room fixed inset-0 z-50 overflow-y-auto text-ink" data-lk-theme="default">
      {content}
      {asking && (
        <div className="text-ink">
          <Dialog title="Leave the meeting?" description="The meeting goes on without you. You can join again while it is running." onClose={() => setAsking(false)}>
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setAsking(false)} className="btn-line">Stay</button>
              <button type="button" onClick={() => out('You left the meeting.')} className="btn border-red-600 bg-red-600 text-white hover:bg-red-700">Leave</button>
            </div>
          </Dialog>
        </div>
      )}
    </div>
  );
}
