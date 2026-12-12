import { RnnoiseWorkletNode, loadRnnoise } from '@sapphi-red/web-noise-suppressor';
import workletUrl from '@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url';
import wasmUrl from '@sapphi-red/web-noise-suppressor/rnnoise.wasm?url';
import simdUrl from '@sapphi-red/web-noise-suppressor/rnnoise_simd.wasm?url';

/* Noise cancellation for the meeting microphone: RNNoise (a small speech model) runs in the browser and removes fans,
   traffic, typing and the like before the sound leaves the computer, so the recording is clean too.
   It needs AudioWorklet and a 48 kHz audio context; everyone shares one. */

export const noiseFilterSupported = typeof window !== 'undefined' && typeof AudioWorkletNode !== 'undefined' && typeof WebAssembly !== 'undefined';

let context = null;
let ready = null;

/** The shared audio context. Call it from a click first, so the browser lets it start. */
export function noiseContext() {
  if (!context) context = new AudioContext({ sampleRate: 48000 });
  if (context.state === 'suspended') context.resume().catch(() => {});
  return context;
}

function prepare(ctx) {
  ready ??= Promise.all([loadRnnoise({ url: wasmUrl, simdUrl }), ctx.audioWorklet.addModule(workletUrl)])
    .then(([wasm]) => wasm)
    .catch((err) => { ready = null; throw err; });
  return ready;
}

/** A LiveKit audio track processor. */
export class NoiseFilter {
  name = 'noise-filter';

  async init({ track, audioContext }) {
    const wasmBinary = await prepare(audioContext);
    this.source = audioContext.createMediaStreamSource(new MediaStream([track]));
    this.node = new RnnoiseWorkletNode(audioContext, { wasmBinary, maxChannels: 1 });
    this.out = audioContext.createMediaStreamDestination();
    this.out.channelCount = 1;
    this.source.connect(this.node);
    this.node.connect(this.out);
    this.processedTrack = this.out.stream.getAudioTracks()[0];
  }

  async restart(opts) {
    await this.destroy();
    await this.init(opts);
  }

  async destroy() {
    this.source?.disconnect();
    this.node?.disconnect();
    this.node?.destroy();
    this.processedTrack?.stop();
    this.source = this.node = this.out = this.processedTrack = undefined;
  }
}

/** Turns the filter on or off for a LiveKit microphone track. */
export async function applyNoiseFilter(track, on) {
  const active = track.getProcessor()?.name === 'noise-filter';
  if (on && !active) {
    await track.setAudioContext(noiseContext());
    await track.setProcessor(new NoiseFilter());
  } else if (!on && active) {
    await track.stopProcessor();
  }
}
