import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config';
import { prisma } from '../db';
import { heldCode, heldCodes } from '../heldCodes';
import { sendProductCodeEmail } from '../mail';
import { latestApkUrl } from '../apkDownload';
import { notifyManagers } from '../notify';
import { purchaseBlock, trialBlock } from '../planRules';
import { planOf, plansOf } from '../plans';
import { livePrice } from '../pricing';
import { productDb } from '../productFirebase';
import { createCode, markRenewed, normaliseCode, showCode } from '../productLicence';
import { productOf, type Product } from '../products';
import { emailKey, phoneKey } from '../trialKeys';

/* Buying an app on nandivex.com. One payment buys one paid period: 1 month (validDays, set by managers with the price and any
   offer) or, for Nandi, 3, 6 or 12 months at fixed prices (plans.ts). It never renews by itself. The website posts the buyer's details here, then opens Razorpay checkout for an order of the price that
   holds right now. When the payment is confirmed (by the signed reply the checkout gives the browser, or by Razorpay's
   own webhook, whichever comes first) a new buyer gets an activation code by email, and a buyer who typed their existing
   code gets that code's paid-until date moved forward. Nothing the browser says is trusted without Razorpay's signature. */

const paymentsConfigured = () => Boolean(config.RAZORPAY_KEY_ID && config.RAZORPAY_KEY_SECRET);
const DAY = 24 * 60 * 60 * 1000;

/** Price, offer and period of a product. The row is made on first use with the product's defaults. */
export const productSettings = (product: Product) =>
  prisma.nandiSettings.upsert({ where: { id: product.settingsId }, update: {}, create: { id: product.settingsId, ...product.defaults } });

const hmac = (secret: string, data: string | Buffer) => createHmac('sha256', secret).update(data).digest('hex');
const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

// --- Marking an order paid -------------------------------------------------------------------

/** Idempotent: the browser reply and the webhook both call it, and only the first one does the work. */
async function fulfil(razorpayOrderId: string, paymentId: string): Promise<boolean> {
  const row = await prisma.nandiOrder.findUnique({ where: { razorpayOrderId } });
  if (!row) return false;
  if (row.status === 'paid') return true;
  const product = productOf(row.product);
  const firestore = productDb(product);
  if (!firestore) throw new Error('Firebase not connected');

  const claim = await prisma.nandiOrder.updateMany({ where: { id: row.id, status: 'created' }, data: { status: 'paid', paymentId } });
  if (claim.count === 0) return true; // the other path got there first
  try {
    let code = row.code ?? row.renewCode;
    let base = Date.now();
    if (code) {
      const snap = await firestore.collection('codes').doc(code).get();
      if (snap.exists) base = Math.max(base, (snap.data()?.validUntil?.toDate() as Date | undefined)?.getTime() ?? 0);
      else code = null; // the old code is gone: give a new one instead of losing the payment
    }
    const validUntil = new Date(base + row.validDays * DAY);
    const renewed = Boolean(code);
    const contact = { email: row.email, phone: row.phone ?? undefined };
    if (code) await markRenewed(firestore, code, validUntil, contact);
    else code = await createCode(firestore, `Website: ${row.name} <${row.email}>`, validUntil, row.name, contact, { plan: 'paid' });
    await prisma.nandiOrder.update({ where: { id: row.id }, data: { code, validUntil } });
    void notifyManagers({ type: 'product_purchase', title: `${product.name} ${renewed ? 'renewed' : 'bought'}`, body: `${row.name} paid ₹${(row.amountPaise / 100).toLocaleString('en-IN')}`, link: '/admin/payments' });
    try {
      await sendProductCodeEmail({ product: product.name, to: row.email, name: row.name, display: showCode(code, product.prefix), downloadUrl: product.downloadPage, validUntil, renewed });
    } catch (err) {
      console.error(`${product.key} code email failed`, err); // the code exists; a manager can read it on the codes page
    }
    return true;
  } catch (err) {
    await prisma.nandiOrder.updateMany({ where: { id: row.id, status: 'paid', code: null }, data: { status: 'created' } }); // let a retry do it
    throw err;
  }
}

// --- Public: the website's Buy button --------------------------------------------------------

const checkoutBody = z.object({
  name: z.string().trim().min(2, 'Enter your name.').max(80, 'That name is too long.'),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(120),
  phone: z.string().trim().max(30).optional().default(''),
  renewCode: z.string().trim().max(30).optional().default(''),
  /** How many months to pay for: 1 unless the buyer picked a longer plan. */
  months: z.coerce.number().int().optional().default(1),
  website: z.string().optional(), // honeypot
});

const verifyBody = z.object({ orderId: z.string().max(60), paymentId: z.string().max(60), signature: z.string().max(200) });

const TRIAL_DAYS = 1;

const trialBody = z.object({
  name: z.string().trim().min(2, 'Enter your name.').max(80, 'That name is too long.'),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(120),
  phone: z.string().trim().max(30)
    .regex(/^[+\d\s()-]+$/, 'Enter a valid mobile number.')
    .refine((p) => { const n = p.replace(/\D/g, '').length; return n >= 10 && n <= 15; }, 'Enter a valid mobile number.'),
  website: z.string().optional(), // honeypot
});

// Held while checking and reserving a trial, so two requests at the same moment cannot both pass.
const TRIAL_LOCK = 827_441;

/** The endpoints nandivex.com calls for one product, mounted at /public/<product>. */
export function publicProductRouter(product: Product) {
  const router = Router();
  const limiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many attempts from this connection. Please try again later.' },
  });
  const notOpen = 'Buying is not open yet. Please check back soon.';

  /** The Download button on the website: sends the browser to the newest APK. */
  router.get('/download', async (_req, res) => {
    try {
      if (!product.updatesUrl) throw new Error('no update server set');
      const url = await latestApkUrl(fetch, product.updatesUrl);
      res.set('Cache-Control', 'no-store').redirect(302, url);
    } catch (err) {
      console.error(`${product.key} download failed`, err);
      res.status(502).type('text').send('The download is not available right now. Please try again in a few minutes.');
    }
  });

  router.get('/price', async (_req, res) => {
    const s = await productSettings(product);
    const price = livePrice(s);
    res.json({
      pricePaise: price.pricePaise,
      mrpPaise: price.mrpPaise,
      offerEndsAt: price.offerEndsAt?.toISOString() ?? null,
      validDays: s.validDays,
      plans: plansOf(product, s),
      open: paymentsConfigured() && Boolean(product.updatesUrl),
    });
  });

  router.post('/checkout', limiter, express.json({ limit: '10kb' }), async (req, res) => {
    const parsed = checkoutBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check the form and try again.' });
    const { name, email, phone, renewCode, months, website } = parsed.data;
    if (website) return res.status(400).json({ error: 'Could not start the payment.' });
    const firestore = productDb(product);
    if (!paymentsConfigured() || !product.updatesUrl || !firestore) return res.status(503).json({ error: notOpen });

    let renew: string | null = null;
    // Checked before any money moves: no second paid plan while one is running, whether found by email or by the code.
    try {
      const held = await heldCodes(product, firestore, email);
      if (renewCode) {
        renew = normaliseCode(renewCode, product.prefix);
        if (!renew) return res.status(400).json({ error: 'That activation code is not valid.' });
        const current = (await firestore.collection('codes').doc(renew).get()).data();
        if (!current) return res.status(400).json({ error: 'That activation code was not found.' });
        held.push(heldCode(current));
      }
      const blocked = purchaseBlock(product.name, held);
      if (blocked) return res.status(409).json({ error: blocked });
    } catch (err) {
      console.error(`${product.key} plan check failed`, err);
      return res.status(502).json({ error: 'Could not start the payment. Please try again.' });
    }

    const s = await productSettings(product);
    const plan = planOf(product, s, months); // the price is decided here, never by the browser
    if (!plan) return res.status(400).json({ error: 'Pick a plan from the list.' });
    const { pricePaise, validDays } = plan;
    const r = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${Buffer.from(`${config.RAZORPAY_KEY_ID}:${config.RAZORPAY_KEY_SECRET}`).toString('base64')}`,
      },
      body: JSON.stringify({
        amount: pricePaise,
        currency: 'INR',
        receipt: `${product.key}_${Date.now().toString(36)}`,
        notes: { product: product.key, email, months: String(plan.months), ...(renew ? { renew: 'yes' } : {}) },
      }),
    });
    if (!r.ok) {
      console.error('razorpay create order failed', r.status, await r.text());
      return res.status(502).json({ error: 'Could not start the payment. Please try again.' });
    }
    const order = (await r.json()) as { id: string };
    await prisma.nandiOrder.create({
      data: { product: product.key, name, email, phone: phone || null, razorpayOrderId: order.id, amountPaise: pricePaise, validDays, renewCode: renew },
    });
    res.status(201).json({ orderId: order.id, amountPaise: pricePaise, keyId: config.RAZORPAY_KEY_ID });
  });

  /** The checkout's own reply: Razorpay signs "orderId|paymentId" with the key secret, so only a real payment passes. */
  router.post('/verify', limiter, express.json({ limit: '10kb' }), async (req, res) => {
    const parsed = verifyBody.safeParse(req.body);
    if (!parsed.success || !config.RAZORPAY_KEY_SECRET) return res.status(400).json({ error: 'Could not confirm the payment.' });
    const { orderId, paymentId, signature } = parsed.data;
    if (!same(hmac(config.RAZORPAY_KEY_SECRET, `${orderId}|${paymentId}`), signature)) return res.status(400).json({ error: 'Could not confirm the payment.' });
    try {
      const ok = await fulfil(orderId, paymentId);
      if (!ok) return res.status(404).json({ error: 'Order not found.' });
      res.json({ ok: true });
    } catch (err) {
      console.error(`${product.key} verify failed`, err);
      res.status(500).json({ error: 'Payment received but we could not finish. We will email your code shortly.' });
    }
  });

  /* Free trial: one day, no payment. One trial per email address and per phone number for each product. The code is a
     normal activation code that ends after a day; buying later with the same code extends it, so the person keeps one code. */
  router.post('/trial', limiter, express.json({ limit: '10kb' }), async (req, res) => {
    const parsed = trialBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check the form and try again.' });
    const { name, email, website } = parsed.data;
    const phone = parsed.data.phone.replace(/\s+/g, '');
    if (website) return res.status(400).json({ error: 'Could not start the trial.' });
    const firestore = productDb(product);
    if (!firestore || !product.updatesUrl) return res.status(503).json({ error: 'The free trial is not available right now. Please try again soon.' });

    try {
      const blocked = trialBlock(product.name, await heldCodes(product, firestore, email));
      if (blocked) return res.status(409).json({ error: blocked });
    } catch (err) {
      console.error(`${product.key} plan check failed`, err);
      return res.status(502).json({ error: 'Could not start the trial. Please try again.' });
    }

    const mail = emailKey(email);
    const number = phoneKey(phone);
    // Check and reserve in one step: the reservation is the order row itself, filled in once the code exists.
    const order = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${TRIAL_LOCK})`;
      const trials = await tx.nandiOrder.findMany({ where: { product: product.key, status: 'trial' }, select: { email: true, phone: true } });
      if (trials.some((t) => emailKey(t.email) === mail || phoneKey(t.phone) === number)) return null;
      return tx.nandiOrder.create({
        data: { product: product.key, name, email, phone, razorpayOrderId: `trial_${randomUUID()}`, amountPaise: 0, validDays: TRIAL_DAYS, status: 'trial' },
      });
    });
    if (!order) return res.status(409).json({ error: `A free trial was already used with this email or mobile number. You can buy ${product.name} to continue.` });

    try {
      const validUntil = new Date(Date.now() + TRIAL_DAYS * DAY);
      const code = await createCode(firestore, `Free trial: ${name} <${email}>`, validUntil, name, { email, phone }, { plan: 'trial' });
      await prisma.nandiOrder.update({ where: { id: order.id }, data: { code, validUntil } });
      void notifyManagers({ type: 'product_trial', title: `${product.name} free trial started`, body: name, link: `/admin/${product.key}` });
      try {
        await sendProductCodeEmail({ product: product.name, to: email, name, display: showCode(code, product.prefix), downloadUrl: product.downloadPage, validUntil, trial: true });
      } catch (err) {
        console.error(`${product.key} trial email failed`, err); // the code exists; a manager can read it on the codes page
      }
      res.status(201).json({ ok: true });
    } catch (err) {
      console.error(`${product.key} trial failed`, err);
      await prisma.nandiOrder.deleteMany({ where: { id: order.id, code: null } }).catch(() => undefined); // free the reservation so they can retry
      res.status(500).json({ error: 'Could not start the trial. Please try again.' });
    }
  });

  return router;
}

// --- Razorpay webhook (backup for a buyer who closes the page right after paying) --------------
// One webhook for every product: the stored order says which one it is. Mounted with a raw body, because the signature
// is over the exact bytes Razorpay sent.

export const razorpayWebhookRouter = Router();

razorpayWebhookRouter.post('/', express.raw({ type: '*/*', limit: '200kb' }), async (req, res) => {
  const secret = config.RAZORPAY_WEBHOOK_SECRET;
  const signature = String(req.header('x-razorpay-signature') || '');
  if (!secret || !Buffer.isBuffer(req.body) || !same(hmac(secret, req.body), signature)) return res.status(400).json({ error: 'Bad request.' });

  let event: { event?: string; payload?: { order?: { entity?: { id?: string } }; payment?: { entity?: { id?: string; order_id?: string } } } };
  try { event = JSON.parse(req.body.toString('utf8')); } catch { return res.status(400).json({ error: 'Bad request.' }); }
  if (event.event !== 'order.paid' && event.event !== 'payment.captured') return res.json({ ok: true });
  const payment = event.payload?.payment?.entity;
  const orderId = event.payload?.order?.entity?.id ?? payment?.order_id;
  if (!orderId || !payment?.id) return res.json({ ok: true });
  try {
    await fulfil(orderId, payment.id);
    res.json({ ok: true });
  } catch (err) {
    console.error('razorpay webhook failed', err);
    res.status(500).json({ error: 'Try again.' }); // Razorpay retries
  }
});
