import { useLocalParticipant, useRoomContext } from '@livekit/components-react';
import { useEffect } from 'react';

/** Turns the browser's noise cancellation of this microphone on or off, also in the middle of a meeting. */
export function useNoiseCancel(on) {
  const room = useRoomContext();
  const { microphoneTrack, isMicrophoneEnabled } = useLocalParticipant();
  const track = microphoneTrack?.audioTrack;
  useEffect(() => {
    // For a microphone opened later, or changed to another one.
    Object.assign(room.options.audioCaptureDefaults, { noiseSuppression: on, voiceIsolation: on });
    // A muted microphone is left alone, so that nothing opens it; it is set right when it is turned on.
    if (!track || !isMicrophoneEnabled) return;
    const now = track.mediaStreamTrack.getSettings();
    if (now.noiseSuppression === undefined || now.noiseSuppression === on) return;
    // A browser only takes this when the microphone is opened again.
    track.restartTrack({ ...room.options.audioCaptureDefaults, deviceId: now.deviceId }).catch((err) => console.warn('noise cancellation', err));
  }, [room, track, isMicrophoneEnabled, on]);
}
