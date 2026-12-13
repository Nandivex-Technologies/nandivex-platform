import { api } from './api.js';

/** Copies the link for someone outside the company. The secret sits after #, which browsers never send to a server.
    `reset` makes a new one, so the old link stops working. Answers the sentence to show. */
export async function copyGuestLink(meetingId, reset = false) {
  const { key } = await api(`/meetings/${meetingId}/guest-link`, { method: 'POST', body: { reset } });
  const link = `${window.location.origin}/guest/${meetingId}#${key}`;
  try {
    await navigator.clipboard.writeText(link);
  } catch {
    window.prompt('Copy this guest link', link);
  }
  return reset ? 'New guest link copied. The old one no longer works.' : 'Guest link copied. Anyone who has it can join as a guest.';
}
