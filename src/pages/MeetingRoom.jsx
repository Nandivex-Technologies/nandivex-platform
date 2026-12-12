import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams } from 'react-router-dom';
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
      if (!m.canJoin) setError(m.joinNote || 'You cannot join this meeting.');
      else setMeeting(m);
    }).catch((e) => setError(e.message));
  }, [id]);
  const closeDialog = useCallback(() => setEnding(false), []);
  useWakeLock(!!pass);

  async function join() {
    setJoining(true);
    // Started from this click, so the browser allows the noise filter's audio.
    if (prefs.noise && noiseFilterSupported) noiseContext();
    try {
      setPass(await joinMeeting(id));
    } catch (err) {
      toast.error(err.message);
      setJoining(false);
    }
  }

  function left(reason) {
    if (reason === DisconnectReason.ROOM_DELETED) toast.success('The meeting has ended.');
    else if (reason === DisconnectReason.DUPLICATE_IDENTITY) toast.error('You joined this meeting from another tab or device, so this one was closed.');
    else if (reason === DisconnectReason.PARTICIPANT_REMOVED) toast.error('You were removed from the meeting.');
    navigate('/meetings', { replace: true });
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
    adaptiveStream: true,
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
          onDisconnected={left} onError={(e) => toast.error(e.message)}
          onMediaDeviceFailure={() => toast.error('Could not use the camera or microphone. Allow it in the browser and try again.')}
          className="flex h-full flex-col">
          <MeetingStage pass={pass} noise={prefs.noise} setNoise={(noise) => setPrefs({ ...prefs, noise })} onEnd={() => setEnding(true)} />
        </LiveKitRoom>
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
