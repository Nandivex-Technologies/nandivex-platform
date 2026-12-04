import type { DocumentData, Firestore } from 'firebase-admin/firestore';
import { prisma } from './db';
import type { HeldCode } from './planRules';
import type { Product } from './products';
import { emailKey } from './trialKeys';

export const heldCode = (c: DocumentData, boughtHere = false): HeldCode => ({
  paid: c.plan === 'paid' || Number(c.paidAmount) > 0 || (!c.plan && boughtHere),
  revoked: Boolean(c.revokedAt),
  validUntil: c.validUntil?.toDate() ?? null,
});

/** Every code of one product that belongs to an email address: those from the website's orders and those a manager made
    for that address. The code in Firestore says how things stand now, so a deleted code no longer counts. */
export async function heldCodes(product: Product, firestore: Firestore, email: string): Promise<HeldCode[]> {
  const mail = emailKey(email);
  const orders = await prisma.nandiOrder.findMany({ where: { product: product.key, status: { in: ['paid', 'trial'] }, code: { not: null } }, select: { email: true, code: true, status: true } });
  const mine = orders.filter((o) => emailKey(o.email) === mail);
  const bought = new Set(mine.filter((o) => o.status === 'paid').map((o) => o.code as string));
  const codes = firestore.collection('codes');
  const [byEmail, byOrder] = await Promise.all([
    codes.where('email', 'in', [...new Set([email.trim().toLowerCase(), mail])]).get(),
    Promise.all([...new Set(mine.map((o) => o.code as string))].map((code) => codes.doc(code).get())),
  ]);
  const found = new Map<string, DocumentData>();
  for (const d of [...byEmail.docs, ...byOrder]) {
    const data = d.data();
    if (data) found.set(d.id, data);
  }
  return [...found].map(([code, data]) => heldCode(data, bought.has(code)));
}
