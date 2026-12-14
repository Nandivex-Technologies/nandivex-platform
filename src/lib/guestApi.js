import { api } from './api.js';

// Made once by this browser, so that a refresh is the same guest and not a new one.
function secret() {
  try {
    let value = localStorage.getItem('nv-guest');
    if (!value) localStorage.setItem('nv-guest', (value = crypto.randomUUID()));
    return value;
  } catch {
    return (secret.spare ??= crypto.randomUUID());
  }
}

/** What a guest may ask of the server, with the meeting's link as the only pass. */
export function guestRoom(meetingId, key) {
  const call = (path, body) => api(`/guest-meetings/${meetingId}${path}`, { method: 'POST', body: { key, secret: secret(), ...body } });
  return {
    info: () => call(''),
    join: (name) => call('/join', { name }),
    chat: (text) => call('/chat', { text }),
    board: () => call('/board').then((r) => r.pages),
    saveBoard: (page, items) => call(`/board/${page}`, { items }),
    polls: () => call('/polls'),
    vote: (pollId, option) => call(`/polls/${pollId}/vote`, { option }),
  };
}
