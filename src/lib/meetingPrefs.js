/* The microphone, camera and speaker a person last used in a meeting, remembered on this device. */
const KEY = 'nv-meeting-prefs';
const DEFAULTS = { mic: true, cam: false, noise: true, audioDevice: '', videoDevice: '', outputDevice: '' };

export function loadMeetingPrefs() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveMeetingPrefs(prefs) {
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* private mode */ }
}
