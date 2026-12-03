import { api } from './api.js';

/** Activation codes of the Nandi voice assistant app, newest first. */
export async function getNandiCodes() {
  const { codes } = await api('/nandi-codes');
  return codes;
}

/** Price (rupees) and paid period (days) of Nandi on nandivex.com. */
export const getNandiSettings = () => api('/nandi-codes/settings');
export const saveNandiSettings = (price, validDays) => api('/nandi-codes/settings', { method: 'PUT', body: { price, validDays } });

/** Makes [count] new codes and emails them if an address is given. Returns { codes: [{ code, display }], emailSent }. */
export function createNandiCodes(count, note, extra = {}) {
  return api('/nandi-codes', { method: 'POST', body: { count, note, ...extra } });
}

/** Permanently deletes a code and the person's record. A phone that used it is unregistered. */
export function removeNandiCode(code) {
  return api(`/nandi-codes/${encodeURIComponent(code)}`, { method: 'DELETE' });
}

/** Brings a revoked code back with the same end date. The person enters the same code again. */
export function unrevokeNandiCode(code) {
  return api(`/nandi-codes/${encodeURIComponent(code)}/unrevoke`, { method: 'POST' });
}

/** Revokes a code: access is switched off and its phone is unregistered. The record, buyer details and plan dates stay. */
export function revokeNandiCode(code) {
  return api(`/nandi-codes/${encodeURIComponent(code)}/revoke`, { method: 'POST' });
}
