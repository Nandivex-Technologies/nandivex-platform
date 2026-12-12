import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireManager, requireSuperAdmin, toDto } from '../auth';
import { decryptField } from '../crypto';
import { prisma } from '../db';
import { sendLoginEmail } from '../mail';
import { templateOf } from '../documentTemplates';
import { fileName, hasSignature, mismatch, pdfOf } from './documents';
import { notify, notifyManagers } from '../notify';
import { deleteBlobs } from '../blobStore';
import { generatePassword, hashPassword, passwordSchema } from '../password';
import { profileDto } from './profile';
import { canonicalRole, founderWrites, isHrRole, isManagerRole, isSuperAdmin, lettersFor, roleKey, roleNameSchema } from '../roles';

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

const createBody = z.object({
  name: z.string().trim().min(2, 'Enter the full name.').max(100),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  role: roleNameSchema.transform(canonicalRole),
  // Left out, one is made here and only the new person sees it, in their email.
  password: passwordSchema.optional(),
});

employeesRouter.post('/', requireSuperAdmin, async (req, res) => {
  const parsed = createBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check the details and try again.' });
  }
  const { name, email, role } = parsed.data;
  const password = parsed.data.password ?? generatePassword();
  if (isSuperAdmin(role)) return res.status(400).json({ error: ONE_FOUNDER });

  if (await prisma.user.findUnique({ where: { email } })) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  // Nobody joins before HR has their letters ready.
  const needed = lettersFor(role);
  const letters = needed.length ? await prisma.hrDocument.findMany({ where: { userId: null, email, status: 'draft', kind: { in: needed } } }) : [];
  const missing = needed.filter((kind) => !letters.some((d) => d.kind === kind));
  if (missing.length) {
    return res.status(400).json({ error: `Prepare the ${missing.map((k) => templateOf(k)!.label.toLowerCase()).join(' and ')} for ${email} first.` });
  }
  // The letters must agree with each other and with the account being made.
  const differ = mismatch(letters);
  if (differ) return res.status(400).json({ error: differ });
  if (letters.some((d) => roleKey((d.fields as Record<string, string>).role ?? '') !== roleKey(role))) {
    return res.status(400).json({ error: 'The letters were prepared for a different role.' });
  }
  const offer = letters.find((d) => d.kind === 'offer');
  if (offer) {
    if (offer.name.trim().toLowerCase() !== name.toLowerCase()) return res.status(400).json({ error: `The letters are made out to ${offer.name}. Use the same name.` });
    if (offer.respondBy && offer.respondBy < new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }))) return res.status(400).json({ error: 'The offer letter\'s "open till" date has passed. Edit the offer letter.' });
    if (!(await hasSignature())) return res.status(409).json({ error: "The Founder's signature is not set up on this server yet." });
  }

  // Reuse the saved role (any capitalisation) or save the new one, so it appears in the list next time.
  const passwordHash = await hashPassword(password);
  const created = await prisma.$transaction(async (tx) => {
    const saved = await tx.role.upsert({ where: { nameKey: roleKey(role) }, update: {}, create: { name: role, nameKey: roleKey(role) } });
    const user = await tx.user.create({ data: { name, email, role: saved.name, passwordHash, mustChangePassword: false, offerPending: Boolean(offer), isHr: isHrRole(saved.name) } });
    if (offer) {
      await tx.hrDocument.updateMany({ where: { id: { in: letters.map((d) => d.id) } }, data: { userId: user.id } });
      await tx.hrDocument.update({ where: { id: offer.id }, data: { status: 'sent', sentAt: new Date() } });
    }
    return user;
  });

  let emailSent = true;
  try {
    const attached = offer ? await prisma.hrDocument.findUniqueOrThrow({ where: { id: offer.id } }) : null;
    await sendLoginEmail({
      to: email, name, role: created.role, password, mustChangePassword: false, reset: false,
      offer: attached ? { title: templateOf(attached.kind)!.title, pdf: await pdfOf(attached), fileName: fileName(attached) } : undefined,
    });
  } catch (err) {
    emailSent = false;
    console.error('Login email failed', err);
    // The offer and the sign-in details travel together: without the email, nothing is created.
    if (offer) {
      await prisma.$transaction([
        prisma.hrDocument.updateMany({ where: { id: { in: letters.map((d) => d.id) } }, data: { userId: null, status: 'draft', sentAt: null } }),
        prisma.user.delete({ where: { id: created.id } }),
      ]);
      return res.status(502).json({ error: 'The email could not be sent, so the account was not created. Please try again.' });
    }
  }
  await notifyManagers({ type: 'employee_added', title: `${created.name} was added`, body: `Role: ${created.role}`, link: `/admin/employees/${created.id}` }, req.user!.id, created.id);
  return res.status(201).json({ employee: toDto(created), emailSent });
});

employeesRouter.post('/:id/reset-password', requireSuperAdmin, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) return res.status(404).json({ error: 'Employee not found.' });
  // Resetting your own password would sign you out with a password only the email knows.
  if (user.id === req.user!.id) return res.status(400).json({ error: 'You cannot reset your own password here.' });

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

employeesRouter.delete('/:id', requireSuperAdmin, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) return res.status(404).json({ error: 'Employee not found.' });
  if (user.id === req.user!.id) return res.status(400).json({ error: 'You cannot remove your own account.' });
  if (await isLastFounder(user.role)) return res.status(400).json({ error: 'At least one Founder must remain.' });
  // Their personal files go with them: the database rows cascade, the stored bytes are removed here.
  const stored = await prisma.storageFile.findMany({ where: { ownerId: user.id }, select: { storageKey: true } });
  await prisma.hrDocument.updateMany({ where: { userId: user.id, status: { in: ['draft', 'sent', 'viewed'] } }, data: { status: 'withdrawn' } });
  await prisma.user.delete({ where: { id: user.id } });
  await deleteBlobs(stored.map((f) => f.storageKey)).catch((err) => console.error('Could not remove stored files', err));
  await notifyManagers({ type: 'employee_removed', title: `${user.name} was removed`, body: `Removed by ${req.user!.name}` }, req.user!.id);
  return res.status(204).end();
});

// --- Everyone's details, for managers -------------------------------------------------------

employeesRouter.get('/:id/profile', async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) return res.status(404).json({ error: 'Employee not found.' });
  const profile = await prisma.profile.findUnique({ where: { userId: user.id } });
  return res.json({ profile: profileDto(user, profile) });
});

employeesRouter.get('/:id/photo', async (req, res) => {
  const photo = await prisma.profilePhoto.findUnique({ where: { userId: req.params.id } });
  if (!photo) return res.status(404).json({ error: 'No picture yet.' });
  res.setHeader('Content-Type', photo.contentType);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  return res.send(Buffer.from(photo.data));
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
    return tx.user.update({ where: { id: user.id }, data: { name, email, role: saved.name } });
  });
  await record(req, user.id, 'edit_account');
  return res.json({ employee: toDto(updated) });
});
