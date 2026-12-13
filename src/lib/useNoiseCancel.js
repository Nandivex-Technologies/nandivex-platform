import { useLocalParticipant, useRoomContext } from '@livekit/components-react';
import { useEffect, useRef } from 'react';
import { useToast } from '../components/Toast.jsx';
import { audioCapture, updateNoise } from './meetingMedia.js';

export function useNoiseCancel(on) {
  const room = useRoomContext();
  const toast = useToast();
  const { microphoneTrack, isMicrophoneEnabled } = useLocalParticipant();
  const track = microphoneTrack?.audioTrack;
  const pending = useRef(Promise.resolve());
  useEffect(() => {
    Object.assign(room.options.audioCaptureDefaults, audioCapture(on));
    if (!track || !isMicrophoneEnabled) return;
    let cancelled = false;
    pending.current = pending.current.then(async () => {
      if (!cancelled) await updateNoise(track, on, () => cancelled);
    }).catch(() => {
      if (!cancelled) toast.error('Could not change noise cancellation on this microphone.');
    });
    return () => { cancelled = true; };
  }, [room, track, isMicrophoneEnabled, on, toast]);
}
