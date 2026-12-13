/* Short sounds for things that happen in a meeting. They are made in the browser, so there is nothing to download.
   They are part of the meeting and always on; how loud is the computer's or phone's own volume. */

// Ten people joining together make one sound, not ten.
const GAP_MS = 600;

// Each note: [pitch in Hz, when it starts (s), how long it rings (s), loudness from 0 to 1]
const SOUNDS = {
  join: [[587, 0, 0.18, 0.4], [880, 0.1, 0.3, 0.4]],
  leave: [[660, 0, 0.18, 0.36], [440, 0.1, 0.3, 0.36]],
  chat: [[988, 0, 0.11, 0.3], [1319, 0.07, 0.18, 0.26]],
  hand: [[784, 0, 0.16, 0.4], [1047, 0.13, 0.16, 0.4], [1319, 0.26, 0.34, 0.36]],
  react: [[1175, 0, 0.16, 0.24]],
  board: [[523, 0, 0.16, 0.3], [784, 0.09, 0.24, 0.3]],
};
// A sound that had to wait longer than this for the browser to allow it is old news.
const STALE_MS = 1500;

let context = null;
const last = {};

/** Browsers hold sound back until the page has been touched: the first tap or key gets it ready. */
function ready() {
  context ??= new AudioContext();
  if (context.state !== 'running') context.resume().catch(() => {});
  return context;
}
if (typeof window !== 'undefined') {
  const wake = () => { try { ready(); } catch { /* no sound on this device */ } };
  window.addEventListener('pointerdown', wake, { capture: true, passive: true });
  window.addEventListener('keydown', wake, { capture: true });
}

function ring(notes) {
  for (const [pitch, after, length, loud] of notes) {
    const start = context.currentTime + after;
    const tone = context.createOscillator();
    const volume = context.createGain();
    // A triangle carries better on small speakers than a pure sine.
    tone.type = 'triangle';
    tone.frequency.value = pitch;
    // A quick rise and a slow fade, so that it does not click.
    volume.gain.setValueAtTime(0.0001, start);
    volume.gain.exponentialRampToValueAtTime(loud, start + 0.015);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + length);
    tone.connect(volume).connect(context.destination);
    tone.start(start);
    tone.stop(start + length + 0.02);
  }
}

export function play(name) {
  const notes = SOUNDS[name];
  if (!notes || Date.now() - (last[name] ?? 0) < GAP_MS) return;
  last[name] = Date.now();
  try {
    ready();
    if (context.state === 'running') ring(notes);
    else {
      const asked = Date.now();
      context.resume().then(() => { if (Date.now() - asked < STALE_MS) ring(notes); }).catch(() => {});
    }
  } catch {
    // No sound is not worth an error.
  }
}
