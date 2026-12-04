import { randomInt } from 'node:crypto';
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';

/* Shared by the manager pages and the website purchase flow: how an activation code looks and how it is stored in the
   Firestore of each product's own Firebase project. */

// Same alphabet and length as the apps: no 0, O, 1, I, L.
export const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const LENGTH = 12;
const LEGACY_LENGTH = 8; // Nandi codes made before the longer format still work
export const CODE = new RegExp(`^[${ALPHABET}]{${LENGTH}}$|^[${ALPHABET}]{${LEGACY_LENGTH}}$`);

export const generateCode = () => Array.from({ length: LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
export const showCode = (code: string, prefix: string) => `${prefix}-${code.match(/.{1,4}/g)?.join('-') ?? code}`;

/** Typed codes arrive as NANDI-ABCD-2345-WXYZ, nandi abcd 2345 wxyz or without the prefix. Returns the code characters,
    or null. A code carrying another product's prefix is not accepted. */
export function normaliseCode(typed: string, prefix: string): string | null {
  let letters = typed.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (letters.startsWith(prefix) && (letters.length === prefix.length + LENGTH || letters.length === prefix.length + LEGACY_LENGTH)) letters = letters.slice(prefix.length);
  return CODE.test(letters) ? letters : null;
}

/** Makes one unused code. validUntil is the end of the paid period; without it the code never expires (manager codes). */
export async function createCode(firestore: Firestore, note: string, validUntil?: Date | null, buyerName?: string | null, contact?: { email?: string; phone?: string }, extra?: { plan?: 'trial' | 'free' | 'paid'; paidAmount?: number; paymentRef?: string }): Promise<string> {
  for (;;) {
    const code = generateCode();
    try {
      await firestore.collection('codes').doc(code).create({
        note,
        createdAt: FieldValue.serverTimestamp(),
        usedBy: null,
        // The name typed at purchase; the app greets the person with it after activation.
        ...(buyerName?.trim() ? { name: buyerName.trim().slice(0, 60) } : {}),
        ...(contact?.email?.trim() ? { email: contact.email.trim().slice(0, 120) } : {}),
        ...(contact?.phone?.trim() ? { phone: contact.phone.trim().slice(0, 30) } : {}),
        ...(extra?.plan ? { plan: extra.plan } : {}),
        ...(extra?.paidAmount ? { paidAmount: extra.paidAmount } : {}),
        ...(extra?.paymentRef ? { paymentRef: extra.paymentRef.slice(0, 60) } : {}),
        ...(validUntil ? { validUntil: Timestamp.fromDate(validUntil) } : {}),
      });
      return code;
    } catch (err) {
      if ((err as { code?: number }).code !== 6) throw err; // 6 is ALREADY_EXISTS: a clash, so try another code
    }
  }
}

/** A paid renewal: the new end date, and the plan marked as paid. Contact details are filled in only where the code has
    none, so the app's profile page can show them. */
export async function markRenewed(firestore: Firestore, code: string, validUntil: Date, contact: { email?: string; phone?: string }) {
  const ref = firestore.collection('codes').doc(code);
  const current = (await ref.get()).data();
  await ref.update({
    validUntil: Timestamp.fromDate(validUntil),
    plan: 'paid',
    ...(!current?.email && contact.email ? { email: contact.email.slice(0, 120) } : {}),
    ...(!current?.phone && contact.phone ? { phone: contact.phone.slice(0, 30) } : {}),
  });
}
