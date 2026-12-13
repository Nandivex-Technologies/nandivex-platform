import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Track } from 'livekit-client';
import { audioCapture, flippedCamera, playbackVolume, updateNoise } from './meetingMedia.js';

test('boost only applies to microphone playback', () => {
  assert.equal(playbackVolume(Track.Source.Microphone, true), 1.8);
  assert.equal(playbackVolume(Track.Source.Microphone, false), 1);
  assert.equal(playbackVolume(Track.Source.ScreenShareAudio, true), 1);
  assert.equal(playbackVolume(Track.Source.Unknown, true), 1);
});

test('camera flip retains 720p in both directions', () => {
  for (const [from, to] of [['user', 'environment'], ['environment', 'user']]) {
    const { facingMode, resolution } = flippedCamera(from);
    assert.equal(facingMode, to);
    assert.equal(resolution.width, 1280);
    assert.equal(resolution.height, 720);
  }
});

test('turning off noise cancellation also disables isolation with partial browser settings', async () => {
  for (const initial of [{ noiseSuppression: false, voiceIsolation: true }, { voiceIsolation: true }, {}]) {
    let settings = initial;
    await updateNoise({
      mediaStreamTrack: { getSettings: () => settings },
      applyConstraints: async (opts) => { settings = opts; },
    }, false, () => false);
    assert.deepEqual(settings, audioCapture(false));
    assert.equal(settings.voiceIsolation, false);
    assert.equal(settings.noiseSuppression, false);
    assert.equal(settings.echoCancellation, true);
  }
});

test('fallback retains the mic and does not restart muted or cancelled capture', async () => {
  for (const state of ['live', 'muted', 'cancelled']) {
    let settings = { deviceId: 'mic', noiseSuppression: false };
    const track = {
      isMuted: state === 'muted',
      mediaStreamTrack: { getSettings: () => settings },
      applyConstraints: async () => {},
      restartTrack: async (opts) => { settings = opts; },
    };
    await updateNoise(track, true, () => state === 'cancelled');
    assert.equal(settings.deviceId, 'mic');
    assert.equal(settings.noiseSuppression, state === 'live');
  }
});

test('an ignored setting is reported after retry', async () => {
  await assert.rejects(updateNoise({
    mediaStreamTrack: { getSettings: () => ({ voiceIsolation: true }) },
    applyConstraints: async () => {},
    restartTrack: async () => {},
  }, false, () => false), /did not apply/);
});

test('either noise filter is enough on join, and both must be off to disable', async () => {
  for (const voiceIsolation of [false, true]) {
    const settings = { voiceIsolation, noiseSuppression: !voiceIsolation };
    const track = { mediaStreamTrack: { getSettings: () => settings } };
    await updateNoise(track, true, () => false);
    await assert.rejects(updateNoise({ ...track, applyConstraints: async () => {}, restartTrack: async () => {} }, false, () => false), /did not apply/);
  }
});

test('Chromium can enable suppression without hardware isolation', async () => {
  const settings = { voiceIsolation: false, noiseSuppression: false };
  await updateNoise({
    mediaStreamTrack: { getSettings: () => settings },
    applyConstraints: async () => {},
    restartTrack: async (options) => { settings.noiseSuppression = options.noiseSuppression; },
  }, true, () => false);
  assert.equal(settings.noiseSuppression, true);
});
