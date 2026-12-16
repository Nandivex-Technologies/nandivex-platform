import { Router, type Response } from 'express';
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { z } from 'zod';
import { requireAuth, requireManager } from '../auth';
import { prisma } from '../db';
import { sendProductCodeEmail } from '../mail';
import { endOfIndianDay, indianDay, livePrice } from '../pricing';
import { productDb } from '../productFirebase';
import { CODE, createCode, showCode } from '../productLicence';
import type { Product } from '../products';
import { NotWaiting, discardBuild, publishRelease, releaseBoard } from '../releases';
import { productSettings } from './productPurchase';

/* Activation codes of an app (see products.ts). Managers create, list and remove them here, and set the price and any
   offer. A code works on one phone only. Removing a used code also removes that phone, so the phone is blocked. The data
   lives in the Firestore of the product's Firebase project (collections "codes" and "devices"). */

const iso = (t?: Timestamp | null) => (t ? t.toDate().toISOString() : null);

const audit = (actorId: string, targetId: string, action: string) =>
  prisma.auditLog.create({ data: { actorId, targetId, action } });

const optional = <T extends z.ZodTypeAny>(schema: T) => z.preprocess((v) => (v === '' || v == null ? undefined : v), schema.optional());

const settingsBody = z.object({
  price: z.coerce.number().min(1, 'Price must be at least 1 rupee.').max(100000, 'Price is too high.'),
  validDays: z.coerce.number().int().min(1, 'Validity must be at least 1 day.').max(3650, 'Validity is too long.'),
  offerPrice: optional(z.coerce.number().min(1, 'Offer price must be at least 1 rupee.')),
  offerEndsOn: optional(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick the last day of the offer.')),
});

const createBody = z.object({
  plan: z.enum(['trial', 'free', 'paid']).optional().default('free'),
  amount: optional(z.coerce.number().positive('Enter the amount paid.').max(10_000_000)),
  paymentRef: z.string().trim().max(60, 'Keep the payment reference under 60 characters.').optional().default(''),
  count: z.coerce.number().int().min(1, 'Make at least 1 code.').max(50, 'Make at most 50 codes at a time.').default(1),
  note: z.string().trim().max(60, 'Keep the note under 60 characters.').optional().default(''),
  name: z.string().trim().max(60, 'Keep the name under 60 characters.').optional().default(''),
  email: z.union([z.literal(''), z.string().trim().toLowerCase().email('That email does not look right.').max(120)]).optional().default(''),
  phone: z.string().trim().max(30, 'Keep the phone number under 30 characters.').optional().default(''),
  validDays: optional(z.coerce.number().int().min(1, 'Days must be at least 1.').max(3650, 'Days is too long.')),
});

/** The manager endpoints of one product, mounted at /<product>-codes. */
export function productCodesRouter(product: Product) {
  const router = Router();
  router.use(requireAuth, requireManager);

  function db(res: Response) {
    const firestore = productDb(product);
    if (!firestore) res.status(503).json({ error: `${product.name} app is not connected yet. Ask the admin to set ${product.serviceAccountVar}.` });
    return firestore;
  }

  /** The last three releases and what changed in each, and the build waiting to be tested. */
  router.get('/releases', async (_req, res) => {
    if (!product.updatesUrl) return void res.json({ releases: [], testing: null });
    try {
      res.json(await releaseBoard(product.updatesUrl));
    } catch (err) {
      console.error(`${product.key} releases could not be read:`, err instanceof Error ? err.message : 'unknown error');
      res.status(502).json({ error: `Could not read the ${product.name} releases. Please try again.` });
    }
  });

  /** Gives the tested build to every phone. */
  router.post('/releases/publish', async (req, res) => {
    const version = String(req.body?.version ?? '');
    const { updatesUrl, updatesBucket } = product;
    if (!updatesUrl || !updatesBucket) return void res.status(400).json({ error: `${product.name} is not released from the portal.` });
    try {
      await publishRelease(updatesUrl, updatesBucket, version);
      await audit(req.user!.id, `${product.key} ${version}`, 'app.release');
      res.json({ ok: true });
    } catch (err) {
      if (err instanceof NotWaiting) return void res.status(409).json({ error: err.message });
      console.error(`${product.key} release failed:`, err instanceof Error ? err.message : 'unknown error');
      res.status(502).json({ error: 'Could not release this version. Please try again.' });
    }
  });

  /** Deletes a build that failed its test. */
  router.post('/releases/discard', async (req, res) => {
    const version = String(req.body?.version ?? '');
    const { updatesUrl, updatesBucket } = product;
    if (!updatesUrl || !updatesBucket) return void res.status(400).json({ error: `${product.name} is not released from the portal.` });
    try {
      await discardBuild(updatesUrl, updatesBucket, version);
      await audit(req.user!.id, product.key, `${product.key}_build_delete:${version}`);
      res.json({ ok: true });
    } catch (err) {
      if (err instanceof NotWaiting) return void res.status(409).json({ error: err.message });
      console.error(`${product.key} build delete failed:`, err instanceof Error ? err.message : 'unknown error');
      res.status(502).json({ error: 'Could not delete this build. Please try again.' });
    }
  });

  router.get('/', async (_req, res) => {
    const firestore = db(res);
    if (!firestore) return;
    try {
      await listCodes(product, firestore, res);
    } catch (err) {
      console.error(`${product.key} codes list failed`, err); // a dropped connection to Firebase must not stop the API
      if (!res.headersSent) res.status(502).json({ error: `Could not reach the ${product.name} database. Please try again.` });
    }
  });

  const showSettings = (s: Awaited<ReturnType<typeof productSettings>>) => ({
    price: s.pricePaise / 100,
    validDays: s.validDays,
    offerPrice: s.offerPricePaise == null ? null : s.offerPricePaise / 100,
    offerEndsOn: s.offerEndsAt ? indianDay(s.offerEndsAt) : null,
    livePrice: livePrice(s).pricePaise / 100,
  });

  /** Regular price, offer and paid period on nandivex.com. Takes effect on the next purchase. */
  router.get('/settings', async (_req, res) => {
    res.json(showSettings(await productSettings(product)));
  });

  router.put('/settings', async (req, res) => {
    const parsed = settingsBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check the form and try again.' });
    const { price, validDays, offerPrice, offerEndsOn } = parsed.data;
    if ((offerPrice === undefined) !== (offerEndsOn === undefined)) return res.status(400).json({ error: 'An offer needs both a price and a last day. Leave both empty for no offer.' });
    if (offerPrice !== undefined && offerPrice >= price) return res.status(400).json({ error: 'The offer price must be lower than the regular price.' });
    const offerEndsAt = offerEndsOn ? endOfIndianDay(offerEndsOn) : null;
    if (offerEndsAt && !(offerEndsAt.getTime() >= Date.now())) return res.status(400).json({ error: 'The last day of the offer cannot be in the past.' });
    const data = {
      pricePaise: Math.round(price * 100),
      validDays,
      offerPricePaise: offerPrice === undefined ? null : Math.round(offerPrice * 100),
      offerEndsAt,
    };
    const s = await prisma.nandiSettings.upsert({ where: { id: product.settingsId }, update: data, create: { id: product.settingsId, ...data } });
    await audit(req.user!.id, product.key, `${product.key}_settings:${data.pricePaise}p/${validDays}d${offerEndsOn ? `/offer:${data.offerPricePaise}p-until-${offerEndsOn}` : ''}`);
    res.json(showSettings(s));
  });

  router.post('/', async (req, res) => {
    const firestore = db(res);
    if (!firestore) return;
    const parsed = createBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check the form and try again.' });
    const { count, note, name, email, phone, validDays, plan, amount, paymentRef } = parsed.data;
    if (plan === 'paid' && !amount) return res.status(400).json({ error: 'Enter the amount paid.' });
    if (!validDays) return res.status(400).json({ error: 'Enter how many days the code is valid for.' });
    const validUntil = new Date(Date.now() + validDays * 86_400_000);
    const made: string[] = [];
    while (made.length < count) made.push(await createCode(firestore, note, validUntil, name, { email, phone }, { plan, paidAmount: plan === 'paid' ? amount : undefined, paymentRef: plan === 'paid' ? paymentRef : undefined }));
    await audit(req.user!.id, made[0], `${product.key}_code_create:${made.length}`);
    // The codes already exist at this point, so a mail failure is reported to the manager instead of failing the request.
    let emailSent: boolean | null = null; // null: no email address was given
    if (email) {
      try {
        for (const code of made) await sendProductCodeEmail({ product: product.name, to: email, name: name || 'there', display: showCode(code, product.prefix), downloadUrl: product.downloadPage, validUntil, free: plan !== 'paid' });
        emailSent = true;
      } catch (err) {
        console.error(`${product.key} code email failed`, err);
        emailSent = false;
      }
    }
    res.status(201).json({ codes: made.map((code) => ({ code, display: showCode(code, product.prefix) })), emailSent });
  });

  /** The code named in the address, if it exists. Answers the request itself when it does not. */
  async function found(raw: unknown, firestore: Firestore, res: Response) {
    const code = String(raw || '').toUpperCase();
    if (!CODE.test(code)) {
      res.status(400).json({ error: 'That is not a valid code.' });
      return null;
    }
    const ref = firestore.collection('codes').doc(code);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Not found.' });
      return null;
    }
    return { code, ref, usedBy: snap.data()?.usedBy as string | null | undefined };
  }

  router.delete('/:code', async (req, res) => {
    const firestore = db(res);
    if (!firestore) return;
    const hit = await found(req.params.code, firestore, res);
    if (!hit) return;
    const batch = firestore.batch();
    if (hit.usedBy) batch.delete(firestore.collection('devices').doc(hit.usedBy));
    batch.delete(hit.ref);
    await batch.commit();
    await audit(req.user!.id, hit.code, hit.usedBy ? `${product.key}_code_delete_phone` : `${product.key}_code_delete`);
    res.json({ ok: true });
  });

  router.post('/:code/revoke', async (req, res) => {
    const firestore = db(res);
    if (!firestore) return;
    const hit = await found(req.params.code, firestore, res);
    if (!hit) return;
    // Revoking keeps the record (buyer details, payments) and the plan dates untouched. It only switches access off:
    // the phone is unregistered and the code cannot be used until it is unrevoked.
    const batch = firestore.batch();
    if (hit.usedBy) batch.delete(firestore.collection('devices').doc(hit.usedBy));
    batch.update(hit.ref, { revokedAt: FieldValue.serverTimestamp() });
    await batch.commit();
    await audit(req.user!.id, hit.code, hit.usedBy ? `${product.key}_code_revoke_phone` : `${product.key}_code_revoke`);
    res.json({ ok: true });
  });

  router.post('/:code/unrevoke', async (req, res) => {
    const firestore = db(res);
    if (!firestore) return;
    const hit = await found(req.params.code, firestore, res);
    if (!hit) return;
    // The same code works again with the same end date. The phone was unregistered by the revoke, so it is freed to be entered again.
    await hit.ref.update({ revokedAt: FieldValue.delete(), usedBy: null, usedAt: null });
    await audit(req.user!.id, hit.code, `${product.key}_code_unrevoke`);
    res.json({ ok: true });
  });

  return router;
}

async function listCodes(product: Product, firestore: Firestore, res: Response) {
  const [codes, devices] = await Promise.all([
    firestore.collection('codes').orderBy('createdAt', 'desc').limit(1000).get(),
    firestore.collection('devices').limit(1000).get(),
  ]);
  const byUid = new Map(devices.docs.map((d) => [d.id, d.data()]));
  // Website buyers: name, email and what they paid, joined by code. A renewal order carries the same code.
  const orders = await prisma.nandiOrder.findMany({ where: { product: product.key, status: { in: ['paid', 'trial'] }, code: { not: null } }, orderBy: { createdAt: 'asc' } });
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
        display: showCode(d.id, product.prefix),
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
