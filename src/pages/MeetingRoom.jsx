import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useBlocker, useNavigate, useParams } from 'react-router-dom';
import { LiveKitRoom } from '@livekit/components-react';
import { DisconnectReason, VideoPresets } from 'livekit-client';
import '@livekit/components-styles';
import './meeting-room.css';
import Dialog from '../components/admin/Dialog.jsx';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import MeetingLobby from '../components/MeetingLobby.jsx';
import MeetingStage from '../components/MeetingStage.jsx';
import { useToast } from '../components/Toast.jsx';
import { loadMeetingPrefs, saveMeetingPrefs } from '../lib/meetingPrefs.js';
import { noiseContext, noiseFilterSupported } from '../lib/noiseFilter.js';
import { useSession } from '../lib/session.jsx';
import { endMeeting, getMeeting, joinMeeting } from '../lib/teamApi.js';
import { useWakeLock } from '../lib/useWakeLock.js';

// Which meeting this tab is in, so that a refresh goes straight back into it.
const LIVE = 'nv-meeting-live';
// What the call says about its own unfinished work when it closes. Nothing for the person to act on.
const CLOSING_NOISE = /client initiated disconnect|publication cancelled|cancell?ed by (the )?client|abort/i;
const live = {
  get: () => { try { return sessionStorage.getItem(LIVE); } catch { return null; } },
  set: (id) => { try { if (id) sessionStorage.setItem(LIVE, id); else sessionStorage.removeItem(LIVE); } catch { /* private mode */ } },
};

/** /meetings/:id/room: a check of camera and microphone, then the portal's own video meeting, over the whole window. */
export default function MeetingRoom() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useSession();
  const [meeting, setMeeting] = useState(null);
  const [pass, setPass] = useState(null);
  const [error, setError] = useState('');
  const [joining, setJoining] = useState(false);
  const [ending, setEnding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [prefs, setPrefsState] = useState(loadMeetingPrefs);
  const setPrefs = useCallback((next) => { setPrefsState(next); saveMeetingPrefs(next); }, []);

  useEffect(() => {
    getMeeting(id).then((m) => {
      if (!m.canJoin) { live.set(null); setError(m.joinNote || 'You cannot join this meeting.'); } else setMeeting(m);
    }).catch((e) => setError(e.message));
  }, [id]);
  const closeDialog = useCallback(() => setEnding(false), []);
  useWakeLock(!!pass);

  // Leaving is always asked first: the Leave button, the browser's Back and closing or refreshing the tab.
  const leaving = useRef(false);
  const [asking, setAsking] = useState(false);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => !!pass && !leaving.current && currentLocation.pathname !== nextLocation.pathname);
  const stay = useCallback(() => { setAsking(false); if (blocker.state === 'blocked') blocker.reset(); }, [blocker]);
  function leave() {
    leaving.current = true;
    live.set(null);
    setAsking(false);
    if (blocker.state === 'blocked') blocker.proceed();
    else navigate('/meetings', { replace: true });
  }
  useEffect(() => {
    if (!pass) return undefined;
    const warn = (e) => { if (!leaving.current) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pass]);

  const rejoined = useRef(false);
  useEffect(() => {
    if (!meeting || rejoined.current) return;
    rejoined.current = true;
    if (live.get() === id) join();
  }, [meeting]); // eslint-disable-line react-hooks/exhaustive-deps

  async function join() {
    setJoining(true);
    // Started from this click, so the browser allows the noise filter's audio.
    if (noiseFilterSupported) noiseContext();
    try {
      leaving.current = false;
      setPass(await joinMeeting(id));
      live.set(id);
    } catch (err) {
      toast.error(err.message);
      setJoining(false);
    }
  }

  function left(reason) {
    // A refresh or a closed tab disconnects too; that must not move the page, or the refresh would lose the meeting.
    if (leaving.current || reason === DisconnectReason.CLIENT_INITIATED) return;
    if (reason === DisconnectReason.ROOM_DELETED) toast.success('The meeting has ended.');
    else if (reason === DisconnectReason.DUPLICATE_IDENTITY) toast.error('You joined this meeting from another tab or device, so this one was closed.');
    else if (reason === DisconnectReason.PARTICIPANT_REMOVED) toast.error('You were removed from the meeting.');
    else {
      toast.error('The connection was lost. Join again.');
      setPass(null);
      setJoining(false);
      return;
    }
    leaving.current = true;
    live.set(null);
    navigate('/meetings', { replace: true });
  }

  function failed(e) {
    if (leaving.current || CLOSING_NOISE.test(e?.message ?? '')) console.warn('meeting', e);
    else toast.error(e.message);
  }

  async function end() {
    setBusy(true);
    try {
      await endMeeting(id);
      // The server closes the room, which brings everyone back to the meetings page.
      setEnding(false);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  // Fixed for the whole call: changing devices inside the room goes through the device menus.
  const roomOptions = useMemo(() => ({
    // pixelDensity: sharp pictures on high resolution screens too.
    adaptiveStream: { pixelDensity: 'screen' },
    dynacast: true,
    // The browser's own echo, noise and volume control is always on; the noise filter works on top of it.
    audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, voiceIsolation: true },
    videoCaptureDefaults: { resolution: VideoPresets.h720.resolution },
    publishDefaults: { dtx: true, red: true, simulcast: true },
    audioOutput: prefs.outputDevice ? { deviceId: prefs.outputDevice } : undefined,
  }), [pass]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) {
    return (
      <div className="space-y-4">
        <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>
        <Link to="/meetings" className="btn-line">Back to meetings</Link>
      </div>
    );
  }
  if (!meeting) return <LoadingSkeleton />;
  // Drawn on the body: the page transition's transform would otherwise hold a fixed panel inside the page.
  return createPortal(
    <div className="meeting-room fixed inset-0 z-50 overflow-y-auto text-ink" data-lk-theme="default">
      {!pass ? (
        <MeetingLobby meeting={meeting} me={user} prefs={prefs} setPrefs={setPrefs} onJoin={join} joining={joining} />
      ) : (
        <LiveKitRoom serverUrl={pass.url} token={pass.token} connect options={roomOptions}
          audio={prefs.mic ? { deviceId: prefs.audioDevice || undefined } : false}
          video={prefs.cam ? { deviceId: prefs.videoDevice || undefined } : false}
          onDisconnected={left} onError={failed}
          // Screen sharing reports here too, with no device kind (also when its box is simply cancelled).
          onMediaDeviceFailure={(_, kind) => kind && toast.error('Could not use the camera or microphone. Allow it in the browser and try again.')}
          className="flex h-full flex-col">
          <MeetingStage meetingId={id} pass={pass} onEnd={() => setEnding(true)} onLeave={() => setAsking(true)} />
        </LiveKitRoom>
      )}
      {(asking || blocker.state === 'blocked') && (
        <div className="text-ink">
          <Dialog title="Leave the meeting?" description="The meeting goes on without you. You can join again while it is running." onClose={stay}>
            <div className="flex justify-end gap-3">
              <button type="button" onClick={stay} className="btn-line">Stay</button>
              <button type="button" onClick={leave} className="btn border-red-600 bg-red-600 text-white hover:bg-red-700">Leave</button>
            </div>
          </Dialog>
        </div>
      )}
      {ending && (
        <div className="text-ink">
          <Dialog title="End the meeting for everyone?" description="Everyone is disconnected and nobody can join it again." onClose={closeDialog}>
            <div className="flex justify-end gap-3">
              <button type="button" onClick={closeDialog} className="btn-line">Keep going</button>
              <button type="button" onClick={end} disabled={busy} className="btn border-red-600 bg-red-600 text-white hover:bg-red-700">{busy ? 'Ending…' : 'End meeting'}</button>
            </div>
          </Dialog>
        </div>
      )}
    </div>,
    document.body,
  );
}
