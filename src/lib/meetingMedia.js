import { Track, VideoPresets } from 'livekit-client';

export const canChooseSpeaker = typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype
  && typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;

export const playbackVolume = (source, boost) => boost && source === Track.Source.Microphone ? 1.8 : 1;

export const flippedCamera = (facing) => ({
  facingMode: facing === 'environment' ? 'user' : 'environment',
  resolution: VideoPresets.h720.resolution,
});

export function audioCapture(on) {
  return { echoCancellation: true, noiseSuppression: on, autoGainControl: true, voiceIsolation: on };
}

function matches(settings, on) {
  const flags = [settings.voiceIsolation, settings.noiseSuppression].filter((v) => typeof v === 'boolean');
  if (!flags.length) return undefined;
  // Chromium can suppress noise even when hardware voice isolation is off.
  return flags.includes(true) === on;
}

export async function updateNoise(track, on, cancelled) {
  const settings = () => track.mediaStreamTrack.getSettings();
  if (matches(settings(), on)) return;
  const options = audioCapture(on);
  // Prefer changing the current track. Some browsers only take the change on capture.
  try {
    await track.applyConstraints(options);
    if (matches(settings(), on) !== false) return;
  } catch {
    // Fall back to capture below.
  }
  if (cancelled() || track.isMuted) return;
  await track.restartTrack({ ...options, deviceId: settings().deviceId });
  if (matches(settings(), on) === false) throw new Error('The microphone did not apply the setting.');
}
