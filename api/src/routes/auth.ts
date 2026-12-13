import { createHash, randomBytes } from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { clearSession, requireAuth, setSession, toDto } from '../auth';
import { prisma } from '../db';
import { sendResetLinkEmail } from '../mail';
import { notify, notifyManagers } from '../notify';
import { burnVerify, hashPassword, passwordSchema, verifyPassword } from '../password';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Try again in a few minutes.' },
});

// Per account, on top of the per-address limit above: many addresses guessing one password still get stopped.
// Only failed attempts count, so a real person signing in correctly is never locked out by it.
const accountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `acct:${String(req.body?.email ?? '').trim().toLowerCase().slice(0, 120)}`,
  message: { error: 'Too many sign-in attempts for this account. Try again in a few minutes.' },
});

const loginBody = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(128), remember: z.boolean().optional() });

authRouter.post('/login', loginLimiter, accountLimiter, async (req, res) => {
  const parsed = loginBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter your email and password.' });
  const { email, password, remember } = parsed.data;

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.deactivatedAt || user.inviteRequired) {
    await burnVerify(password);
    return res.status(401).json({ error: 'Incorrect email or password.' });
  }
  const clientInfo = { ip: req.ip ?? null, userAgent: (req.get('user-agent') ?? '').slice(0, 300) || null };
  if (!(await verifyPassword(user.passwordHash, password))) {
    await prisma.loginEvent.create({ data: { userId: user.id, success: false, ...clientInfo } }).catch((err) => console.error('login history failed', err));
    return res.status(401).json({ error: 'Incorrect email or password.' });
  }
  const updated = await prisma.user.updateMany({
    where: { id: user.id, deactivatedAt: null, inviteRequired: false, sessionVersion: user.sessionVersion, passwordHash: user.passwordHash },
    data: { status: 'ACTIVE', lastLoginAt: new Date(), lastActiveAt: new Date() },
  });
  if (!updated.count) return res.status(401).json({ error: 'Incorrect email or password.' });
  await prisma.loginEvent.create({ data: { userId: user.id, success: true, ...clientInfo } }).catch((err) => console.error('login history failed', err));
  const signedIn = { ...user, status: 'ACTIVE' as const, lastLoginAt: new Date(), lastActiveAt: new Date() };
  setSession(res, signedIn, remember === true);
  if (user.status === 'INVITED') {
    await notifyManagers({ type: 'first_signin', title: `${user.name} signed in for the first time`, link: `/admin/employees/${user.id}` }, user.id);
  }
  return res.json({ user: toDto(signedIn) });
});

authRouter.get('/me', requireAuth, (req, res) => res.json({ user: toDto(req.user!) }));

authRouter.post('/logout', (_req, res) => {
  clearSession(res);
  res.status(204).end();
});

const changeBody = z.object({ currentPassword: z.string().min(1).max(128), newPassword: passwordSchema });

authRouter.post('/change-password', requireAuth, async (req, res) => {
  const parsed = changeBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check the passwords and try again.' });
  }
  const me = req.user!;
  const { currentPassword, newPassword } = parsed.data;

  if (!(await verifyPassword(me.passwordHash, currentPassword))) {
    return res.status(400).json({ error: 'Your current password is not correct.' });
  }
  if (currentPassword === newPassword) {
    return res.status(400).json({ error: 'Choose a password different from the current one.' });
  }
  const updated = await prisma.user.update({
    where: { id: me.id },
    data: { passwordHash: await hashPassword(newPassword), mustChangePassword: false },
  });
  // Every other session is now signed out; keep this one.
  setSession(res, updated, req.remembered === true);
  await notify([me.id], { type: 'password_changed', title: 'Your password was changed', body: 'If this was not you, tell an admin right away.' });
  return res.json({ user: toDto(updated) });
});

// --- Forgot password -------------------------------------------------------------------------

const RESET_MINUTES = 30;
// Ask again no sooner than this, so the form cannot be used to flood someone's inbox.
const RESET_COOLDOWN_MS = 60 * 1000;
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Try again in a few minutes.' },
});

const forgotBody = z.object({ email: z.string().trim().toLowerCase().email() });

// Tells the person when there is no account for the address, so a typo is caught straight away.
// The rate limit above keeps this from being used to scan for addresses.
authRouter.post('/forgot-password', resetLimiter, async (req, res) => {
  const parsed = forgotBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter a valid email address.' });

  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (!user || user.deactivatedAt || user.inviteRequired) return res.status(404).json({ error: 'No account was found with this email address.' });

  const recent = await prisma.passwordResetToken.findFirst({
    where: { userId: user.id, usedAt: null, createdAt: { gt: new Date(Date.now() - RESET_COOLDOWN_MS) } },
  });
  if (recent) return res.status(429).json({ error: 'A reset link was just sent. Wait a minute before asking again.' });

  const token = randomBytes(32).toString('base64url');
  await prisma.$transaction([
    prisma.passwordResetToken.deleteMany({ where: { userId: user.id } }),
    prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + RESET_MINUTES * 60 * 1000) },
    }),
  ]);
  try {
    await sendResetLinkEmail({ to: user.email, name: user.name, token, minutes: RESET_MINUTES });
  } catch (err) {
    console.error('forgot-password email failed', err);
    await prisma.passwordResetToken.deleteMany({ where: { userId: user.id } });
    return res.status(502).json({ error: 'We could not send the email right now. Try again in a few minutes.' });
  }
  return res.json({ ok: true });
});

const resetBody = z.object({ token: z.string().min(20).max(200), newPassword: passwordSchema });

authRouter.post('/accept-invite', resetLimiter, async (req, res) => {
  const parsed = resetBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const inviteTokenHash = sha256(parsed.data.token);
  const eligible = { inviteTokenHash, inviteRequired: true, deactivatedAt: null, inviteExpiresAt: { gt: new Date() } };
  const invalid = { error: 'This invite link is invalid or expired. Ask your portal admin for a new invite.' };
  if (!(await prisma.user.findFirst({ where: eligible, select: { id: true } }))) return res.status(400).json(invalid);
  const passwordHash = await hashPassword(parsed.data.newPassword);
  const claimed = await prisma.user.updateMany({
    where: { ...eligible, inviteExpiresAt: { gt: new Date() } },
    data: { passwordHash, mustChangePassword: false, inviteRequired: false, inviteTokenHash: null, inviteExpiresAt: null },
  });
  if (!claimed.count) return res.status(400).json(invalid);
  return res.json({ ok: true });
});

authRouter.post('/reset-password', resetLimiter, async (req, res) => {
  const parsed = resetBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check the new password and try again.' });
  }
  const { token, newPassword } = parsed.data;
  const invalid = { error: 'This reset link is not valid any more. Ask for a new one.' };

  const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!record || record.usedAt || record.expiresAt < new Date()) return res.status(400).json(invalid);

  const passwordHash = await hashPassword(newPassword);
  // The account row is updated first, the same order as deactivation. The link is
  // consumed in the same transaction, so an unusable link cannot change a password.
  const claimed = await prisma.$transaction(async (tx) => {
    const updated = await tx.user.updateMany({
      where: {
        id: record.userId, deactivatedAt: null, inviteRequired: false,
        resetTokens: { some: { id: record.id, usedAt: null, expiresAt: { gt: new Date() } } },
      },
      data: { passwordHash, mustChangePassword: false },
    });
    if (updated.count) await tx.passwordResetToken.deleteMany({ where: { userId: record.userId } });
    return updated.count;
  });
  if (!claimed) return res.status(400).json(invalid);
  await notify([record.userId], { type: 'password_changed', title: 'Your password was changed', body: 'If this was not you, tell an admin right away.' });
  return res.json({ ok: true });
});
