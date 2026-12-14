import { createHash, randomBytes } from 'node:crypto';
import { Prisma, type User } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireManager, requireSuperAdmin, toDto } from '../auth';
import { decryptField } from '../crypto';
import { prisma } from '../db';
import { readStoredFile } from '../fileStore';
import { sendLoginEmail, sendPortalInvite } from '../mail';
import { notify } from '../notify';
import { generatePassword, hashPassword } from '../password';
import { profileDto } from './profile';
import { canonicalRole, isHrRole, isManagerRole, isSuperAdmin, roleKey, roleNameSchema } from '../roles';

export const employeesRouter = Router();
employeesRouter.use(requireAuth, requireManager);

/** Whether this is the only Founder left; without one nobody could manage the admins. */
const isLastFounder = async (role: string) =>
  isSuperAdmin(role) && (await prisma.user.count({ where: { role: { equals: 'Founder', mode: 'insensitive' } } })) <= 1;

employeesRouter.get('/', async (_req, res) => {
  const users = await prisma.user.findMany({ orderBy: { createdAt: 'desc' } });
  res.json({ employees: users.map(toDto) });
});

const loginDto = (e: { id: string; success: boolean; ip: string | null; userAgent: string | null; createdAt: Date }) => ({
  id: e.id, success: e.success, ip: e.ip, userAgent: e.userAgent, at: e.createdAt.toISOString(),
});

// One person's sign-in history, newest first.
employeesRouter.get('/:id/logins', requireSuperAdmin, async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
  const events = await prisma.loginEvent.findMany({ where: { userId: req.params.id }, orderBy: { createdAt: 'desc' }, take: limit });
  res.json({ logins: events.map(loginDto) });
});

// There is one Founder, set up with the system. The app never makes another.
const ONE_FOUNDER = 'There is already a Founder. Another one cannot be created.';

const employmentBody = z.object({
  joiningDate: z.iso.date().nullable().transform((date) => date ? new Date(date) : null),
  designation: z.string().trim().max(100).transform((value) => value || null),
  reportingContact: z.string().trim().max(100).transform((value) => value || null),
});

const createBody = employmentBody.partial().extend({
  name: z.string().trim().min(2, 'Enter the full name.').max(100),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  role: roleNameSchema.transform(canonicalRole),
});

const INVITE_LIFETIME = 48 * 60 * 60 * 1000;
const INVITE_COOLDOWN = 60 * 1000;
async function issueInvite(user: User) {
  const now = Date.now();
  const token = randomBytes(32).toString('base64url');
  const inviteTokenHash = createHash('sha256').update(token).digest('hex');
  const inviteExpiresAt = new Date(now + INVITE_LIFETIME);
  const claimed = await prisma.user.updateMany({
    where: {
      id: user.id, email: user.email, deactivatedAt: null, inviteRequired: true,
      OR: [{ inviteExpiresAt: null }, { inviteExpiresAt: { lte: new Date(now + INVITE_LIFETIME - INVITE_COOLDOWN) } }],
    },
    data: { inviteTokenHash, inviteExpiresAt },
  });
  if (!claimed.count) return 'unavailable';
  try {
    await sendPortalInvite({ to: user.email, name: user.name, token });
    return 'sent';
  } catch (err) {
    console.error('Portal invitation email failed', err);
    await prisma.user.updateMany({
      where: { id: user.id, inviteTokenHash },
      data: { inviteTokenHash: null, inviteExpiresAt: null },
    });
    return 'failed';
  }
}

employeesRouter.post('/', requireSuperAdmin, async (req, res) => {
  const parsed = createBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { name, email, role, joiningDate, designation, reportingContact } = parsed.data;
  if (isSuperAdmin(role)) return res.status(400).json({ error: ONE_FOUNDER });

  const passwordHash = await hashPassword(generatePassword());
  const created = await prisma.$transaction(async (tx) => {
    const saved = await tx.role.upsert({ where: { nameKey: roleKey(role) }, update: {}, create: { name: role, nameKey: roleKey(role) } });
    const user = await tx.user.create({
      data: { name, email, role: saved.name, passwordHash, inviteRequired: true, isHr: isHrRole(saved.name), joiningDate, designation, reportingContact },
    });
    // Keep existing candidate letters and their history. Account creation never sends them.
    await tx.hrDocument.updateMany({ where: { userId: null, email }, data: { userId: user.id } });
    await tx.auditLog.create({ data: { actorId: req.user!.id, targetId: user.id, action: 'employee_invited' } });
    return user;
  }).catch((err: unknown) => {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return null;
    throw err;
  });
  if (!created) return res.status(409).json({ error: 'An account with this email already exists. Open that account to manage its invite.' });

  const emailSent = (await issueInvite(created)) === 'sent';
  const employee = await prisma.user.findUniqueOrThrow({ where: { id: created.id } });
  return res.status(201).json({ employee: toDto(employee), emailSent });
});

employeesRouter.post('/:id/invite', requireSuperAdmin, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) return res.status(404).json({ error: 'Employee not found.' });
  if (user.deactivatedAt || !user.inviteRequired) return res.status(409).json({ error: 'This account is not waiting for an invite.' });
  const result = await issueInvite(user);
  if (result === 'unavailable') return res.status(409).json({ error: 'The invite was sent recently or the account changed. Wait a minute and refresh.' });
  if (result === 'failed') return res.status(502).json({ error: 'The invite email failed. Retry from this account.' });
  return res.json({ ok: true });
});

employeesRouter.put('/:id/employment', requireSuperAdmin, async (req, res) => {
  const parsed = employmentBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const updated = await prisma.user.updateMany({ where: { id: req.params.id }, data: parsed.data });
  if (!updated.count) return res.status(404).json({ error: 'Employee not found.' });
  await record(req, req.params.id, 'edit_employment');
  return res.status(204).end();
});

employeesRouter.post('/:id/reset-password', requireSuperAdmin, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) return res.status(404).json({ error: 'Employee not found.' });
  // Resetting your own password would sign you out with a password only the email knows.
  if (user.id === req.user!.id) return res.status(400).json({ error: 'You cannot reset your own password here.' });

  if (user.deactivatedAt || user.inviteRequired) return res.status(409).json({ error: 'Manage this account from its access controls.' });

  const password = generatePassword();

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(password), mustChangePassword: false },
  });

  let emailSent = true;
  try {
    await sendLoginEmail({ to: user.email, name: user.name, role: user.role, password, mustChangePassword: false, reset: true });
  } catch (err) {
    emailSent = false;
    console.error('Reset email failed', err);
  }
  await notify([user.id], { type: 'password_reset', title: 'Your password was reset', body: 'An admin set a new password for you. It was sent to your email.' });
  // Only the Super Admin reaches this route. The password is returned once so they can pass it on if the email does not arrive.
  return res.json({ emailSent, password });
});

// Keep DELETE compatible with an older portal client while closing its destructive path.
employeesRouter.delete('/:id', requireSuperAdmin, (req, res) => setEmployeeAccess(req, res, false));

employeesRouter.put('/:id/access', requireSuperAdmin, async (req, res) => {
  const parsed = z.object({ active: z.boolean() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Choose whether access should be active.' });
  return setEmployeeAccess(req, res, parsed.data.active);
});

async function setEmployeeAccess(req: import('express').Request, res: import('express').Response, active: boolean) {
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) return res.status(404).json({ error: 'Employee not found.' });
  if (isSuperAdmin(user.role)) return res.status(400).json({ error: 'The Super Admin account cannot be deactivated here.' });
  await prisma.$transaction(async (tx) => {
    const changed = await tx.user.updateMany({
      where: { id: user.id, deactivatedAt: active ? { not: null } : null, role: user.role },
      data: active ? { deactivatedAt: null } : {
        deactivatedAt: new Date(), sessionVersion: { increment: 1 }, inviteTokenHash: null, inviteExpiresAt: null,
      },
    });
    if (!changed.count) return;
    if (!active) await tx.passwordResetToken.deleteMany({ where: { userId: user.id } });
    await tx.auditLog.create({
      data: { actorId: req.user!.id, targetId: user.id, action: active ? 'employee_reactivated' : 'employee_deactivated' },
    });
  });
  return res.status(204).end();
}

// --- Everyone's details, for managers -------------------------------------------------------

employeesRouter.get('/:id/profile', async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) return res.status(404).json({ error: 'Employee not found.' });
  const profile = await prisma.profile.findUnique({ where: { userId: user.id } });
  return res.json({ profile: profileDto(user, profile) });
});

employeesRouter.get('/:id/photo', async (req, res) => {
  const photo = await prisma.profilePhoto.findUnique({ where: { userId: req.params.id } });
  const bytes = photo && await readStoredFile(photo.storageKey, photo.data);
  if (!photo || !bytes) return res.status(404).json({ error: 'No picture yet.' });
  res.setHeader('Content-Type', photo.contentType);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  return res.send(bytes);
});

const revealBody = z.object({ field: z.enum(['pan', 'bankAccount']) });

// The full PAN and account number are only sent when a manager asks for them, and each request is recorded.
employeesRouter.post('/:id/profile/reveal', requireSuperAdmin, async (req, res) => {
  const parsed = revealBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Choose pan or bankAccount.' });
  const profile = await prisma.profile.findUnique({ where: { userId: req.params.id } });
  const stored = parsed.data.field === 'pan' ? profile?.panEnc : profile?.bankAccountEnc;
  if (!stored) return res.status(404).json({ error: 'Nothing saved yet.' });
  let value: string;
  try {
    value = decryptField(stored);
  } catch {
    return res.status(500).json({ error: 'Could not read this value.' });
  }
  await prisma.auditLog.create({
    data: { actorId: req.user!.id, targetId: req.params.id, action: `reveal_${parsed.data.field}` },
  });
  return res.json({ value });
});

// --- Who may give tasks ----------------------------------------------------------------------
// Managers always can. The Super Admin can allow anyone else; that person then gives tasks and edits and reviews the ones they gave.

employeesRouter.put('/:id/task-assign', requireSuperAdmin, async (req, res) => {
  const parsed = z.object({ allowed: z.boolean() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Say whether this person may assign tasks.' });
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) return res.status(404).json({ error: 'Employee not found.' });
  if (isManagerRole(user.role)) return res.status(400).json({ error: 'Founders, Co-Founders and Admins can always assign tasks.' });
  const updated = await prisma.user.update({ where: { id: user.id }, data: { canAssignTasks: parsed.data.allowed } });
  await record(req, user.id, parsed.data.allowed ? 'allow_task_assign' : 'stop_task_assign');
  await notify([user.id], parsed.data.allowed
    ? { type: 'task_assign_allowed', title: 'You can now assign tasks', body: `${req.user!.name} allowed you to give tasks to others.`, link: '/tasks' }
    : { type: 'task_assign_stopped', title: 'You can no longer assign tasks', body: `${req.user!.name} turned this off.` });
  return res.json({ employee: toDto(updated) });
});

// --- HR work ----------------------------------------------------------------------------------
// The Founder chooses who prepares and sends letters, since they are signed in the Founder's name.

employeesRouter.put('/:id/hr', requireSuperAdmin, async (req, res) => {
  const parsed = z.object({ allowed: z.boolean() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Say whether this person handles HR.' });
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) return res.status(404).json({ error: 'Employee not found.' });
  if (isSuperAdmin(user.role)) return res.status(400).json({ error: 'The Founder writes letters for HR and admin roles, and is not given HR work.' });
  if (user.offerPending) return res.status(400).json({ error: 'This person has not accepted their offer yet.' });
  const updated = await prisma.user.update({ where: { id: user.id }, data: { isHr: parsed.data.allowed } });
  await record(req, user.id, parsed.data.allowed ? 'give_hr' : 'stop_hr');
  return res.json({ employee: toDto(updated) });
});

// --- Control center ---------------------------------------------------------------------------
// Managers choose who else may look at it. Looking is all it gives: restarting the server stays with the Founder and Co-Founder.

employeesRouter.put('/:id/control-center', async (req, res) => {
  const parsed = z.object({ allowed: z.boolean() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Say whether this person may see the Control center.' });
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) return res.status(404).json({ error: 'Employee not found.' });
  if (isManagerRole(user.role)) return res.status(400).json({ error: 'Founders, Co-Founders and Admins can always see it.' });
  if (user.offerPending) return res.status(400).json({ error: 'This person has not accepted their offer yet.' });
  const updated = await prisma.user.update({ where: { id: user.id }, data: { canViewControlCenter: parsed.data.allowed } });
  await record(req, user.id, parsed.data.allowed ? 'allow_control_center' : 'stop_control_center');
  await notify([user.id], parsed.data.allowed
    ? { type: 'control_center_allowed', title: 'You can now see the Control center', body: `${req.user!.name} let you look at it.`, link: '/admin/control' }
    : { type: 'control_center_stopped', title: 'You can no longer see the Control center', body: `${req.user!.name} turned this off.` });
  return res.json({ employee: toDto(updated) });
});

// --- Account details, for managers -----------------------------------------------------------
// The Super Admin sets a person's name, email and role. What the person fills in on their own profile (date of birth,
// address, PAN, bank details, picture) can only be changed by that person; managers can only read it.

const accountBody = z.object({
  name: z.string().trim().min(2, 'Enter the full name.').max(100),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  role: roleNameSchema.transform(canonicalRole),
});

const record = (req: { user?: { id: string } }, targetId: string, action: string) =>
  prisma.auditLog.create({ data: { actorId: req.user!.id, targetId, action } });

// Name, email and role: set by the Super Admin, not editable by the employee.
employeesRouter.patch('/:id', requireSuperAdmin, async (req, res) => {
  const parsed = accountBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check the details and try again.' });
  }
  const { name, email, role } = parsed.data;
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) return res.status(404).json({ error: 'Employee not found.' });

  if (email !== user.email) {
    const taken = await prisma.user.findUnique({ where: { email } });
    if (taken) return res.status(409).json({ error: 'An account with this email already exists.' });
  }
  if (isSuperAdmin(role) && !isSuperAdmin(user.role)) return res.status(400).json({ error: ONE_FOUNDER });
  if (!isSuperAdmin(role) && (await isLastFounder(user.role))) return res.status(400).json({ error: 'At least one Founder must remain.' });

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.role.upsert({ where: { nameKey: roleKey(role) }, update: {}, create: { name: role, nameKey: roleKey(role) } });
    return tx.user.update({ where: { id: user.id }, data: { name, email, role: saved.name, ...(email !== user.email && user.inviteRequired ? { inviteTokenHash: null, inviteExpiresAt: null } : {}) } });
  });
  await record(req, user.id, 'edit_account');
  return res.json({ employee: toDto(updated) });
});
