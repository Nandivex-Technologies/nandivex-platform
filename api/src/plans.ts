import { livePrice, type PriceSettings } from './pricing';
import type { Product } from './products';

/* How long a buyer can pay for at once. Nandi sells 1, 3, 6 and 12 months; the 1-month price and length are the ones
   managers set (with any offer). Longer plans have fixed prices, with their own introductory prices that hold while the
   1-month offer runs. Other products sell only their one period. */

export interface Plan {
  months: number;
  validDays: number;
  /** What a buyer pays now. */
  pricePaise: number;
  /** The regular price, only while an offer runs. */
  mrpPaise: number | null;
}

const LONG_PLANS = [
  { months: 3, validDays: 90, regularPaise: 54900, offerPaise: 26900 },
  { months: 6, validDays: 180, regularPaise: 99900, offerPaise: 49900 },
  { months: 12, validDays: 365, regularPaise: 179900, offerPaise: 89900 },
];

export function plansOf(product: Product, s: PriceSettings & { validDays: number }, now: number = Date.now()): Plan[] {
  const one = livePrice(s, now);
  const plans: Plan[] = [{ months: 1, validDays: s.validDays, pricePaise: one.pricePaise, mrpPaise: one.mrpPaise }];
  if (product.key !== 'nandi') return plans;
  const offer = one.mrpPaise != null;
  for (const p of LONG_PLANS) plans.push({ months: p.months, validDays: p.validDays, pricePaise: offer ? p.offerPaise : p.regularPaise, mrpPaise: offer ? p.regularPaise : null });
  return plans;
}

/** The plan of this length for the product, or undefined if it is not sold. */
export const planOf = (product: Product, s: PriceSettings & { validDays: number }, months: number, now?: number) => plansOf(product, s, now).find((p) => p.months === months);
