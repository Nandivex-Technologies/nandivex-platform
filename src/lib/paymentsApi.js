import { api } from './api.js';

/** What customers paid (or started to pay) for every product sold from this platform, newest first. */
export async function getPayments() {
  const { payments } = await api('/payments');
  return payments;
}
