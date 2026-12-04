import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config';
import { prisma } from '../db';
import { sendNandiCodeEmail } from '../mail';
import { latestApkUrl } from '../nandiDownload';
import { nandiDb } from '../nandiFirebase';
import { emailKey, phoneKey } from '../trialKeys';
import { CODE, createCode, markRenewed, showCode } from '../nandiLicence';

/* Buying the Nandi app on nandivex.com. One payment buys one paid period (validDays, set by managers along with the
   price). The website posts the buyer's details here, then opens Razorpay checkout for an order of that price. When the
   payment is confirmed (by the signed reply the checkout gives the browser, or by Razorpay's own webhook, whichever
   comes first) a new buyer gets an activation code by email, and a buyer who typed their existing code gets that code's
   paid-until date moved forward. Nothing the browser says is trusted without Razorpay's signature. */

const configured = () => Boolean(config.RAZORPAY_KEY_ID && config.RAZORPAY_KEY_SECRET);
const DAY = 24 * 60 * 60 * 1000;

/** Price and period. The row is made on first use with the defaults. */
export const nandiSettings = () => prisma.nandiSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });

const hmac = (secret: string, data: string | Buffer) => createHmac('sha256', secret).update(data).digest('hex');
const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Typed codes arrive as NANDI-ABCD-2345-WXYZ, nandi abcd 2345 wxyz or without NANDI. Returns the code characters, or null. */
function normaliseCode(typed: string): string | null {
  let letters = typed.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (letters.startsWith('NANDI') && (letters.length === 17 || letters.length === 13)) letters = letters.slice(5);
  return CODE.test(letters) ? letters : null;
}

// --- Marking an order paid -------------------------------------------------------------------

/** Idempotent: the browser reply and the webhook both call it, and only the first one does the work. */
async function fulfil(razorpayOrderId: string, paymentId: string): Promise<boolean> {
  const row = await prisma.nandiOrder.findUnique({ where: { razorpayOrderId } });
  if (!row) return false;
  if (row.status === 'paid') return true;
  const firestore = nandiDb();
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
    try {
      await sendNandiCodeEmail({ to: row.email, name: row.name, display: showCode(code), downloadUrl: config.NANDI_DOWNLOAD_URL, validUntil, renewed });
    } catch (err) {
      console.error('nandi code email failed', err); // the code exists; a manager can read it on the codes page
    }
    return true;
  } catch (err) {
    await prisma.nandiOrder.updateMany({ where: { id: row.id, status: 'paid', code: null }, data: { status: 'created' } }); // let a retry do it
    throw err;
  }
}

// --- Public: the website's Buy button --------------------------------------------------------

export const publicNandiRouter = Router();

const limiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts from this connection. Please try again later.' },
});

/** The Download button on nandivex.com/nandi: sends the browser to the newest APK. */
publicNandiRouter.get('/download', async (_req, res) => {
  try {
    const url = await latestApkUrl();
    res.set('Cache-Control', 'no-store').redirect(302, url);
  } catch (err) {
    console.error('nandi download failed', err);
    res.status(502).type('text').send('The download is not available right now. Please try again in a few minutes.');
  }
});

publicNandiRouter.get('/price', async (_req, res) => {
  const s = await nandiSettings();
  res.json({ pricePaise: s.pricePaise, validDays: s.validDays, open: configured() });
});

const checkoutBody = z.object({
  name: z.string().trim().min(2, 'Enter your name.').max(80, 'That name is too long.'),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(120),
  phone: z.string().trim().max(30).optional().default(''),
  renewCode: z.string().trim().max(30).optional().default(''),
  website: z.string().optional(), // honeypot
});

publicNandiRouter.post('/checkout', limiter, express.json({ limit: '10kb' }), async (req, res) => {
  const parsed = checkoutBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check the form and try again.' });
  const { name, email, phone, renewCode, website } = parsed.data;
  if (website) return res.status(400).json({ error: 'Could not start the payment.' });
  if (!configured()) return res.status(503).json({ error: 'Buying is not open yet. Please check back soon.' });

  let renew: string | null = null;
  if (renewCode) {
    renew = normaliseCode(renewCode);
    const firestore = nandiDb();
    if (!renew || !firestore) return res.status(400).json({ error: 'That activation code is not valid.' });
    if (!(await firestore.collection('codes').doc(renew).get()).exists) return res.status(400).json({ error: 'That activation code was not found.' });
  }

  const s = await nandiSettings();
  const r = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Basic ${Buffer.from(`${config.RAZORPAY_KEY_ID}:${config.RAZORPAY_KEY_SECRET}`).toString('base64')}`,
    },
    body: JSON.stringify({
      amount: s.pricePaise,
      currency: 'INR',
      receipt: `nandi_${Date.now().toString(36)}`,
      notes: { product: 'nandi', email, ...(renew ? { renew: 'yes' } : {}) },
    }),
  });
  if (!r.ok) {
    console.error('razorpay create order failed', r.status, await r.text());
    return res.status(502).json({ error: 'Could not start the payment. Please try again.' });
  }
  const order = (await r.json()) as { id: string };
  await prisma.nandiOrder.create({
    data: { name, email, phone: phone || null, razorpayOrderId: order.id, amountPaise: s.pricePaise, validDays: s.validDays, renewCode: renew },
  });
  res.status(201).json({ orderId: order.id, amountPaise: s.pricePaise, keyId: config.RAZORPAY_KEY_ID });
});

const verifyBody = z.object({ orderId: z.string().max(60), paymentId: z.string().max(60), signature: z.string().max(200) });

/** The checkout's own reply: Razorpay signs "orderId|paymentId" with the key secret, so only a real payment passes. */
publicNandiRouter.post('/verify', limiter, express.json({ limit: '10kb' }), async (req, res) => {
  const parsed = verifyBody.safeParse(req.body);
  if (!parsed.success || !config.RAZORPAY_KEY_SECRET) return res.status(400).json({ error: 'Could not confirm the payment.' });
  const { orderId, paymentId, signature } = parsed.data;
  if (!same(hmac(config.RAZORPAY_KEY_SECRET, `${orderId}|${paymentId}`), signature)) return res.status(400).json({ error: 'Could not confirm the payment.' });
  try {
    const ok = await fulfil(orderId, paymentId);
    if (!ok) return res.status(404).json({ error: 'Order not found.' });
    res.json({ ok: true });
  } catch (err) {
    console.error('nandi verify failed', err);
    res.status(500).json({ error: 'Payment received but we could not finish. We will email your code shortly.' });
  }
});

// --- Free trial: one day, no payment ----------------------------------------------------------
// One trial per email address and per phone number. The code is a normal activation code that ends after a day;
// buying later with the same code extends it, so the person keeps one code.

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

publicNandiRouter.post('/trial', limiter, express.json({ limit: '10kb' }), async (req, res) => {
  const parsed = trialBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check the form and try again.' });
  const { name, email, website } = parsed.data;
  const phone = parsed.data.phone.replace(/\s+/g, '');
  if (website) return res.status(400).json({ error: 'Could not start the trial.' });
  const firestore = nandiDb();
  if (!firestore) return res.status(503).json({ error: 'The free trial is not available right now. Please try again soon.' });

  const mail = emailKey(email);
  const number = phoneKey(phone);
  // Check and reserve in one step: the reservation is the order row itself, filled in once the code exists.
  const order = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${TRIAL_LOCK})`;
    const trials = await tx.nandiOrder.findMany({ where: { status: 'trial' }, select: { email: true, phone: true } });
    if (trials.some((t) => emailKey(t.email) === mail || phoneKey(t.phone) === number)) return null;
    return tx.nandiOrder.create({
      data: { name, email, phone, razorpayOrderId: `trial_${randomUUID()}`, amountPaise: 0, validDays: TRIAL_DAYS, status: 'trial' },
    });
  });
  if (!order) return res.status(409).json({ error: 'A free trial was already used with this email or mobile number. You can buy Nandi to continue.' });

  try {
    const validUntil = new Date(Date.now() + TRIAL_DAYS * DAY);
    const code = await createCode(firestore, `Free trial: ${name} <${email}>`, validUntil, name, { email, phone }, { plan: 'trial' });
    await prisma.nandiOrder.update({ where: { id: order.id }, data: { code, validUntil } });
    try {
      await sendNandiCodeEmail({ to: email, name, display: showCode(code), downloadUrl: config.NANDI_DOWNLOAD_URL, validUntil, trial: true });
    } catch (err) {
      console.error('nandi trial email failed', err); // the code exists; a manager can read it on the codes page
    }
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error('nandi trial failed', err);
    await prisma.nandiOrder.deleteMany({ where: { id: order.id, code: null } }).catch(() => undefined); // free the reservation so they can retry
    res.status(500).json({ error: 'Could not start the trial. Please try again.' });
  }
});

// --- Razorpay webhook (backup for a buyer who closes the page right after paying) --------------
// Mounted with a raw body: the signature is over the exact bytes Razorpay sent.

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
    console.error('nandi webhook failed', err);
    res.status(500).json({ error: 'Try again.' }); // Razorpay retries
  }
});
