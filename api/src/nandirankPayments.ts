import { config } from './config';

/* NandiRank takes its own payments; the portal only asks it for them, with the same key as the Control center. */

export type NandiRankPayments = {
  all: { payments: number; amountPaise: number };
  month: { payments: number; amountPaise: number };
  trainersPaise: number;
  platformPaise: number;
  payments: {
    id: string;
    receiptNo: number;
    purpose: 'EXAM_CREATION' | 'EXAM_JOIN';
    status: 'CREATED' | 'CAPTURED' | 'FAILED' | 'PENDING_REFUND' | 'REFUNDED';
    amountPaise: number;
    providerPaymentId: string | null;
    createdAt: string;
    user: { name: string; email: string };
  }[];
};

export async function nandirankPayments() {
  if (!config.NANDIRANK_SUMMARY_KEY) return { state: 'not-set-up' as const };
  try {
    const res = await fetch(new URL('payments', config.NANDIRANK_SUMMARY_URL), { headers: { 'x-portal-key': config.NANDIRANK_SUMMARY_KEY }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`answered ${res.status}`);
    return { state: 'ok' as const, data: (await res.json()) as NandiRankPayments };
  } catch (err) {
    console.error('could not read the NandiRank payments', err);
    return { state: 'unreachable' as const };
  }
}

/** Something NandiRank's money side answers. It names who paid, so it uses the actions key. */
export async function nandirankMoney<T>(path: string, query: Record<string, string> = {}) {
  if (!config.NANDIRANK_ACTIONS_KEY) return { state: 'not-set-up' as const };
  try {
    const url = new URL(`money/${path}?${new URLSearchParams(query)}`, config.NANDIRANK_SUMMARY_URL);
    const res = await fetch(url, { headers: { 'x-portal-key': config.NANDIRANK_ACTIONS_KEY }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`answered ${res.status}`);
    return { state: 'ok' as const, data: (await res.json()) as T };
  } catch (err) {
    console.error(`could not read NandiRank ${path}`, err);
    return { state: 'unreachable' as const };
  }
}

export type RankRow = Omit<NandiRankPayments['payments'][number], 'purpose'> & { purpose?: string };
