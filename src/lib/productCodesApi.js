import { api } from './api.js';

/* Activation codes and pricing of an app sold with codes. [product] is 'nandi' or 'vasuki'. */
export function productCodesApi(product) {
  const base = `/${product}-codes`;
  const at = (code) => `${base}/${encodeURIComponent(code)}`;
  return {
    /** { releases: the last three, newest first; testing: the build not yet released, or null }. Each has an apkUrl. */
    releases: () => api(`${base}/releases`),
    /** Gives the tested build to every phone. */
    publish: (version) => api(`${base}/releases/publish`, { method: 'POST', body: { version } }),
    /** Deletes the build waiting to be tested. */
    discard: (version) => api(`${base}/releases/discard`, { method: 'POST', body: { version } }),
    /** Every code, newest first. */
    list: async () => (await api(base)).codes,
    /** Regular price (rupees), offer price and its last day (or null), paid period (days) and the price that holds now. */
    settings: () => api(`${base}/settings`),
    saveSettings: (settings) => api(`${base}/settings`, { method: 'PUT', body: settings }),
    /** Makes [count] new codes and emails them if an address is given. Returns { codes: [{ code, display }], emailSent }. */
    create: (count, note, extra = {}) => api(base, { method: 'POST', body: { count, note, ...extra } }),
    /** Permanently deletes a code and the person's record. A phone that used it is unregistered. */
    remove: (code) => api(at(code), { method: 'DELETE' }),
    /** Brings a revoked code back with the same end date. The person enters the same code again. */
    unrevoke: (code) => api(`${at(code)}/unrevoke`, { method: 'POST' }),
    /** Revokes a code: access is switched off and its phone is unregistered. The record, buyer details and plan dates stay. */
    revoke: (code) => api(`${at(code)}/revoke`, { method: 'POST' }),
  };
}
