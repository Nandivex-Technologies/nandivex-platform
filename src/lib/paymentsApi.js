import { api } from './api.js';

/** What customers paid (or started to pay) for every product sold from this platform, newest first. */
export async function getPayments() {
  const { payments } = await api('/payments');
  return payments;
}

/** The list, what each product has brought in, and whether NandiRank answered. */
export const getPaymentBook = () => api('/payments');

/** Money by product and month, added up on the server: { rows, owed, payableNow, rankMissing }. */
export const getSummary = () => api('/payments/summary');
/** NandiRank's exams, with what each took in between two months. */
export const getExams = (query) => api(`/payments/exams?${new URLSearchParams(query)}`);
/** Who paid for one exam, a page at a time. */
export const getPayers = (id, query) => api(`/payments/exams/${id}/payers?${new URLSearchParams(query)}`);
/** One page of payments: { rows, count, sum (paise), rankMissing }. With all: '1', every matching row. */
export const getTransactions = (query) => api(`/payments/list?${new URLSearchParams(query)}`);

/** NandiRank's trainer money: who is owed, past payouts and earnings. */
export const getPayoutBook = () => api('/payouts');
export const getStatement = (id) => api(`/payouts/${id}/statement`);
export const verifyTrainer = (id) => api(`/payouts/trainers/${id}/verify`, { method: 'POST' });
export const payTrainer = (body) => api('/payouts', { method: 'POST', body });
export const payRequest = (id, body) => api(`/payouts/${id}/pay`, { method: 'POST', body });
export const rejectRequest = (id, note) => api(`/payouts/${id}/reject`, { method: 'POST', body: { note } });
export const refundPayment = (id, reason) => api(`/payouts/refunds/${id}`, { method: 'POST', body: { reason } });
