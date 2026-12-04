/* What a product costs right now. A manager sets the regular price and, now and then, an offer price with the last day
   it holds. After that day the regular price applies again by itself. */

export interface PriceSettings {
  pricePaise: number;
  offerPricePaise: number | null;
  offerEndsAt: Date | null;
}

export interface LivePrice {
  /** What a buyer pays now. */
  pricePaise: number;
  /** The regular price, only while an offer runs. */
  mrpPaise: number | null;
  offerEndsAt: Date | null;
}

export function livePrice(s: PriceSettings, now: number = Date.now()): LivePrice {
  if (s.offerPricePaise != null && s.offerEndsAt && s.offerEndsAt.getTime() >= now && s.offerPricePaise < s.pricePaise) {
    return { pricePaise: s.offerPricePaise, mrpPaise: s.pricePaise, offerEndsAt: s.offerEndsAt };
  }
  return { pricePaise: s.pricePaise, mrpPaise: null, offerEndsAt: null };
}

/** The last moment of a day picked on the manager page (YYYY-MM-DD), in India. */
export const endOfIndianDay = (day: string) => new Date(`${day}T23:59:59+05:30`);

/** The day in India, as YYYY-MM-DD, that a moment falls on. */
export const indianDay = (at: Date) => new Date(at.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
