import { Router } from 'express';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { z } from 'zod';
import { requireAuth, requireManager } from '../auth';
import { config } from '../config';
import { prisma } from '../db';
import { sendNandiCodeEmail } from '../mail';
import { nandiDb } from '../nandiFirebase';
import { CODE, createCode, showCode as show } from '../nandiLicence';
import { nandiSettings } from './nandiPurchase';

/* Activation codes for the Nandi voice assistant app. Managers create, list and remove them here. A code works on
   one phone only. Removing a used code also removes that phone, so the phone is blocked. The data lives in the
   Firestore of the nandi-assistant Firebase project (collections "codes" and "devices"). */

export const nandiCodesRouter = Router();
nandiCodesRouter.use(requireAuth, requireManager);

const iso = (t?: Timestamp | null) => (t ? t.toDate().toISOString() : null);

const audit = (actorId: string, targetId: string, action: string) =>
  prisma.auditLog.create({ data: { actorId, targetId, action } });

function db(res: import('express').Response) {
  const firestore = nandiDb();
  if (!firestore) res.status(503).json({ error: 'Nandi app is not connected yet. Ask the admin to set NANDI_FIREBASE_SERVICE_ACCOUNT.' });
  return firestore;
}

nandiCodesRouter.get('/', async (_req, res) => {
  const firestore = db(res);
  if (!firestore) return;
  try {
    await listCodes(firestore, res);
  } catch (err) {
    console.error('nandi codes list failed', err); // a dropped connection to Firebase must not stop the API
    if (!res.headersSent) res.status(502).json({ error: 'Could not reach the Nandi database. Please try again.' });
  }
});

async function listCodes(firestore: import('firebase-admin/firestore').Firestore, res: import('express').Response) {
  const [codes, devices] = await Promise.all([
    firestore.collection('codes').orderBy('createdAt', 'desc').limit(1000).get(),
    firestore.collection('devices').limit(1000).get(),
  ]);
  const byUid = new Map(devices.docs.map((d) => [d.id, d.data()]));
  // Website buyers: name, email and what they paid, joined by code. A renewal order carries the same code.
  const orders = await prisma.nandiOrder.findMany({ where: { status: { in: ['paid', 'trial'] }, code: { not: null } }, orderBy: { createdAt: 'asc' } });
  const buyer = new Map<string, { name: string; email: string; phone: string | null; paidPaise: number; payments: number; trial: boolean; purchasedAt: string }>();
  for (const o of orders) {
    const prev = buyer.get(o.code as string);
    const isTrial = o.status === 'trial';
    buyer.set(o.code as string, { name: o.name, email: o.email, phone: o.phone, paidPaise: (prev?.paidPaise ?? 0) + o.amountPaise, payments: (prev?.payments ?? 0) + (isTrial ? 0 : 1), trial: prev?.trial || isTrial, purchasedAt: prev?.purchasedAt ?? o.createdAt.toISOString() });
  }
  res.json({
    codes: codes.docs.map((d) => {
      const c = d.data();
      const device = c.usedBy ? byUid.get(c.usedBy as string) : undefined;
      return {
        code: d.id,
        display: show(d.id),
        note: (c.note as string) || '',
        name: buyer.get(d.id)?.name || (c.name as string) || '',
        email: buyer.get(d.id)?.email || (c.email as string) || '',
        phone: buyer.get(d.id)?.phone || (c.phone as string) || '',
        paid: (buyer.get(d.id)?.paidPaise ?? 0) / 100 || (Number(c.paidAmount) || 0),
        payments: buyer.get(d.id)?.payments || (Number(c.paidAmount) > 0 ? 1 : 0),
        paymentRef: (c.paymentRef as string) || '',
        trial: (Boolean(buyer.get(d.id)?.trial) && !buyer.get(d.id)?.payments) || (c.plan === 'trial' && !(Number(c.paidAmount) > 0)),
        purchasedAt: buyer.get(d.id)?.purchasedAt ?? iso(c.createdAt),
        createdAt: iso(c.createdAt),
        used: Boolean(c.usedBy),
        usedAt: iso(c.usedAt),
        model: (device?.model as string) || '',
        lastSeen: iso(device?.lastSeen),
        validUntil: iso(c.validUntil),
        revokedAt: iso(c.revokedAt),
      };
    }),
  });
}

/** Price and paid period of the Nandi app on nandivex.com. Takes effect on the next purchase. */
nandiCodesRouter.get('/settings', async (_req, res) => {
  const s = await nandiSettings();
  res.json({ price: s.pricePaise / 100, validDays: s.validDays });
});

const settingsBody = z.object({
  price: z.coerce.number().min(1, 'Price must be at least 1 rupee.').max(100000, 'Price is too high.'),
  validDays: z.coerce.number().int().min(1, 'Validity must be at least 1 day.').max(3650, 'Validity is too long.'),
});

nandiCodesRouter.put('/settings', async (req, res) => {
  const parsed = settingsBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check the form and try again.' });
  const pricePaise = Math.round(parsed.data.price * 100);
  const s = await prisma.nandiSettings.upsert({
    where: { id: 1 },
    update: { pricePaise, validDays: parsed.data.validDays },
    create: { id: 1, pricePaise, validDays: parsed.data.validDays },
  });
  await audit(req.user!.id, 'nandi', `nandi_settings:${pricePaise}p/${parsed.data.validDays}d`);
  res.json({ price: s.pricePaise / 100, validDays: s.validDays });
});

const createBody = z.object({
  plan: z.enum(['trial', 'free', 'paid']).optional().default('free'),
  amount: z.preprocess((v) => (v === '' || v == null ? undefined : v), z.coerce.number().positive('Enter the amount paid.').max(10_000_000).optional()),
  paymentRef: z.string().trim().max(60, 'Keep the payment reference under 60 characters.').optional().default(''),
  count: z.coerce.number().int().min(1, 'Make at least 1 code.').max(50, 'Make at most 50 codes at a time.').default(1),
  note: z.string().trim().max(60, 'Keep the note under 60 characters.').optional().default(''),
  name: z.string().trim().max(60, 'Keep the name under 60 characters.').optional().default(''),
  email: z.union([z.literal(''), z.string().trim().email('That email does not look right.').max(120)]).optional().default(''),
  phone: z.string().trim().max(30, 'Keep the phone number under 30 characters.').optional().default(''),
  validDays: z.preprocess((v) => (v === '' || v == null ? undefined : v), z.coerce.number().int().min(1, 'Days must be at least 1.').max(3650, 'Days is too long.').optional()),
});

nandiCodesRouter.post('/', async (req, res) => {
  const firestore = db(res);
  if (!firestore) return;
  const parsed = createBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check the form and try again.' });
  const { count, note, name, email, phone, validDays, plan, amount, paymentRef } = parsed.data;
  if (plan === 'paid' && !amount) return res.status(400).json({ error: 'Enter the amount paid.' });
  if (!validDays) return res.status(400).json({ error: 'Enter how many days the code is valid for.' });
  const validUntil = validDays ? new Date(Date.now() + validDays * 86_400_000) : null;
  const made: string[] = [];
  while (made.length < count) made.push(await createCode(firestore, note, validUntil, name, { email, phone }, { plan, paidAmount: plan === 'paid' ? amount : undefined, paymentRef: plan === 'paid' ? paymentRef : undefined }));
  await audit(req.user!.id, made[0], `nandi_code_create:${made.length}`);
  // The codes already exist at this point, so a mail failure is reported to the manager instead of failing the request.
  let emailSent: boolean | null = null; // null: no email address was given
  if (email) {
    try {
      for (const code of made) await sendNandiCodeEmail({ to: email, name: name || 'there', display: show(code), downloadUrl: config.NANDI_DOWNLOAD_URL, validUntil, free: plan !== 'paid' });
      emailSent = true;
    } catch (err) {
      console.error('nandi code email failed', err);
      emailSent = false;
    }
  }
  res.status(201).json({ codes: made.map((code) => ({ code, display: show(code) })), emailSent });
});

nandiCodesRouter.delete('/:code', async (req, res) => {
  const firestore = db(res);
  if (!firestore) return;
  const code = String(req.params.code || '').toUpperCase();
  if (!CODE.test(code)) return res.status(400).json({ error: 'That is not a valid code.' });
  const ref = firestore.collection('codes').doc(code);
  const snap = await ref.get();
  if (!snap.exists) return res.status(404).json({ error: 'Not found.' });
  const usedBy = snap.data()?.usedBy as string | null | undefined;
  const batch = firestore.batch();
  if (usedBy) batch.delete(firestore.collection('devices').doc(usedBy));
  batch.delete(ref);
  await batch.commit();
  await audit(req.user!.id, code, usedBy ? 'nandi_code_delete_phone' : 'nandi_code_delete');
  res.json({ ok: true });
});

nandiCodesRouter.post('/:code/revoke', async (req, res) => {
  const firestore = db(res);
  if (!firestore) return;
  const code = String(req.params.code || '').toUpperCase();
  if (!CODE.test(code)) return res.status(400).json({ error: 'That is not a valid code.' });
  const ref = firestore.collection('codes').doc(code);
  const snap = await ref.get();
  if (!snap.exists) return res.status(404).json({ error: 'Not found.' });
  // Revoking keeps the record (buyer details, payments) and the plan dates untouched. It only switches access off:
  // the phone is unregistered and the code cannot be used until it is unrevoked.
  const usedBy = snap.data()?.usedBy as string | null | undefined;
  const batch = firestore.batch();
  if (usedBy) batch.delete(firestore.collection('devices').doc(usedBy));
  batch.update(ref, { revokedAt: FieldValue.serverTimestamp() });
  await batch.commit();
  await audit(req.user!.id, code, usedBy ? 'nandi_code_revoke_phone' : 'nandi_code_revoke');
  res.json({ ok: true });
});

nandiCodesRouter.post('/:code/unrevoke', async (req, res) => {
  const firestore = db(res);
  if (!firestore) return;
  const code = String(req.params.code || '').toUpperCase();
  if (!CODE.test(code)) return res.status(400).json({ error: 'That is not a valid code.' });
  const ref = firestore.collection('codes').doc(code);
  const snap = await ref.get();
  if (!snap.exists) return res.status(404).json({ error: 'Not found.' });
  // The same code works again with the same end date. The phone was unregistered by the revoke, so it is freed to be entered again.
  await ref.update({ revokedAt: FieldValue.delete(), usedBy: null, usedAt: null });
  await audit(req.user!.id, code, 'nandi_code_unrevoke');
  res.json({ ok: true });
});
