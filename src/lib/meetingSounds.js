/* Short sounds for things that happen in a meeting. They are made in the browser, so there is nothing to download.
   Each person can turn them off; the choice is remembered on their computer. */

const KEY = 'nv-meeting-sounds';
// Ten people joining together make one sound, not ten.
const GAP_MS = 600;

// Each note: [pitch in Hz, when it starts (s), how long it rings (s), loudness]
const SOUNDS = {
  join: [[587, 0, 0.16, 0.09], [880, 0.09, 0.24, 0.09]],
  leave: [[660, 0, 0.16, 0.08], [440, 0.09, 0.24, 0.08]],
  chat: [[988, 0, 0.09, 0.06], [1319, 0.06, 0.14, 0.05]],
  hand: [[784, 0, 0.14, 0.09], [1047, 0.12, 0.14, 0.09], [1319, 0.24, 0.3, 0.08]],
  react: [[1175, 0, 0.12, 0.045]],
  board: [[523, 0, 0.14, 0.06], [784, 0.08, 0.2, 0.06]],
};

let context = null;
const last = {};

export const soundsOn = () => {
  try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; }
};
export const setSounds = (on) => {
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* private window: the choice lasts this visit */ }
};

export function play(name) {
  const notes = SOUNDS[name];
  if (!notes || !soundsOn() || Date.now() - (last[name] ?? 0) < GAP_MS) return;
  last[name] = Date.now();
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') context.resume().catch(() => {});
    for (const [pitch, after, length, loud] of notes) {
      const start = context.currentTime + after;
      const tone = context.createOscillator();
      const volume = context.createGain();
      tone.type = 'sine';
      tone.frequency.value = pitch;
      // A quick rise and a slow fade, so that it does not click.
      volume.gain.setValueAtTime(0.0001, start);
      volume.gain.exponentialRampToValueAtTime(loud, start + 0.015);
      volume.gain.exponentialRampToValueAtTime(0.0001, start + length);
      tone.connect(volume).connect(context.destination);
      tone.start(start);
      tone.stop(start + length + 0.02);
    }
  } catch {
    // No sound is not worth an error.
  }
}
