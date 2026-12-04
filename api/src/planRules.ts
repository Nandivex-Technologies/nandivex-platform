/* Who may take what. The free trial is once per person, and never while a paid plan runs. A paid plan can be bought
   while a free one runs, but not while another paid one runs: it can be bought again after that one ends. */

/** An activation code a person holds, as far as these rules care. */
export interface HeldCode {
  paid: boolean;
  revoked: boolean;
  /** Null: it never expires. */
  validUntil: Date | null;
}

export const isRunningPaid = (c: HeldCode, now: number = Date.now()) => c.paid && !c.revoked && (!c.validUntil || c.validUntil.getTime() > now);

const longDay = (at: Date) => at.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });

const running = (app: string, c: HeldCode) => `You already have an active ${app} plan${c.validUntil ? `, valid till ${longDay(c.validUntil)}` : ''}.`;

/** Why this person cannot pay now, or null if they can. */
export function purchaseBlock(app: string, held: HeldCode[], now: number = Date.now()): string | null {
  const paid = held.find((c) => isRunningPaid(c, now));
  return paid ? `${running(app, paid)}${paid.validUntil ? ' You can buy again after it ends.' : ''}` : null;
}

/** Why this person cannot start a free trial, or null if they can. */
export function trialBlock(app: string, held: HeldCode[], now: number = Date.now()): string | null {
  const paid = held.find((c) => isRunningPaid(c, now));
  if (paid) return running(app, paid);
  return held.some((c) => !c.paid) ? `Free access to ${app} was already used with this email. You can buy ${app} to continue.` : null;
}
