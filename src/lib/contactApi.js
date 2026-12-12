import { api } from './api.js';

/** Messages sent through the contact form on the website, newest first. */
export async function getContactMessages() {
  const { messages } = await api('/contact-messages');
  return messages;
}

/** status: 'new' or 'done'. Returns the saved message. */
export async function setContactStatus(id, status) {
  const { message } = await api(`/contact-messages/${id}`, { method: 'PATCH', body: { status } });
  return message;
}

export function deleteContactMessage(id) {
  return api(`/contact-messages/${id}`, { method: 'DELETE' });
}

/** The "How did you hear about us?" choices on the website form, in order. Founder, Co-Founder and Admin only. */
export async function getContactSources() {
  const { sources } = await api('/contact-messages/sources');
  return sources;
}

export async function addContactSource(label) {
  const { source } = await api('/contact-messages/sources', { method: 'POST', body: { label } });
  return source;
}

export async function renameContactSource(id, label) {
  const { source } = await api(`/contact-messages/sources/${id}`, { method: 'PATCH', body: { label } });
  return source;
}

export function deleteContactSource(id) {
  return api(`/contact-messages/sources/${id}`, { method: 'DELETE' });
}
