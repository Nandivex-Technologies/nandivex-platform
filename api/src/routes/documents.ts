import { createHash, randomBytes } from 'node:crypto';
import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import type { HrDocument, Prisma, User } from '@prisma/client';
import { z } from 'zod';
import { clearSession, requireAuth, requireHr } from '../auth';
import { getBlob, putBlob } from '../blobStore';
import { prisma } from '../db';
import { readStoredFile, storeFile } from '../fileStore';
import { renderLetter, type Letter } from '../documentPdf';
import { rawBody } from '../rawBody';
import { DEFAULT_TERMS, documentsOf, hasUnsupportedJoiningDocuments, TEMPLATES, templateOf, termsOf, withTerms } from '../documentTemplates';
import { sendDocumentEmail } from '../mail';
import { notify, notifyManagers } from '../notify';
import { canonicalRole, founderWrites, isManagerRole, isSuperAdmin, lettersFor, roleKey, roleNameSchema, SYSTEM_ROLES } from '../roles';

/* HR issues letters independently of portal invitations. Legacy pending offers
   still let existing joiners finish their original sign-in flow. */

const OPEN = ['sent', 'viewed'];

const reference = (d: HrDocument) => `NVX/${templateOf(d.kind)?.code ?? 'DOC'}/${d.createdAt.getFullYear()}/${String(d.number).padStart(4, '0')}`;
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
/** A letter that has reached the person and still counts, so the same kind is not sent to them again. */
const DELIVERED = [...OPEN, 'accepted'];
const today = () => new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }));
const expired = (d: HrDocument) => Boolean(d.respondBy && d.respondBy < today());
const fieldsOf = (d: HrDocument) => d.fields as Record<string, string>;
const checklistError = 'Update and save the draft with the current joining checklist before sending.';

/** What stops a person's two joining letters from being used together, or ''. */
export function mismatch(letters: HrDocument[]) {
  const parts: [string, (d: HrDocument) => string][] = [
    ['names', (d) => d.name], ['roles', (d) => fieldsOf(d).role ?? ''],
    ['joining dates', (d) => fieldsOf(d).joiningDate ?? ''],
  ];
  const differ = parts.filter(([, value]) => new Set(letters.map((d) => value(d).trim().toLowerCase())).size > 1).map(([label]) => label);
  return differ.length ? `The offer and appointment letters have different ${differ.join(', ')}. Edit one so they match.` : '';
}

const dto = (d: HrDocument) => ({
  id: d.id,
  reference: reference(d),
  kind: d.kind,
  label: templateOf(d.kind)?.label ?? d.kind,
  needsResponse: templateOf(d.kind)?.needsResponse ?? false,
  userId: d.userId,
  name: d.name,
  email: d.email,
  fields: fieldsOf(d),
  body: d.body,
  status: d.status,
  expired: OPEN.includes(d.status) && expired(d),
  createdAt: d.createdAt.toISOString(),
  sentAt: d.sentAt?.toISOString() ?? null,
  viewedAt: d.viewedAt?.toISOString() ?? null,
  respondedAt: d.respondedAt?.toISOString() ?? null,
  responseName: d.responseName,
  declineReason: d.declineReason,
  // What must be agreed to before accepting, and when it was.
  terms: termsOf(d.body),
  termsAgreedAt: d.termsAgreedAt?.toISOString() ?? null,
});

const LEGACY_SIGNATURE = 'private/founder-signature.png';
const signatureKey = (id: string) => `private/hr-signatures/${id}.png`;
const mayWriteLetters = (user: User) => isSuperAdmin(user.role) || user.isHr;

async function signerFor(id: string): Promise<Letter['signer']> {
  const user = await prisma.user.findUnique({ where: { id }, select: { name: true, role: true } });
  if (!user) return null;
  const founder = isSuperAdmin(user.role);
  return {
    name: user.name,
    title: founder ? 'Founder, NandiVex Technologies' : 'Human Resources, NandiVex Technologies',
    signature: await getBlob(signatureKey(id)) ?? (founder ? await getBlob(LEGACY_SIGNATURE) : null),
  };
}

const renderPdf = (d: HrDocument, signer: Letter['signer']) => renderLetter({
  reference: reference(d),
  title: templateOf(d.kind)?.title ?? 'Document',
  date: d.sentAt ?? d.createdAt,
  body: d.body,
  signer,
  preview: d.status === 'draft',
});

export async function pdfOf(d: HrDocument) {
  const issued = d.sentAt && await prisma.hrIssuedPdf.findUnique({ where: { documentId: d.id } });
  if (issued) {
    const bytes = await readStoredFile(issued.storageKey, issued.pdf);
    // A sent letter must never be re-drawn from today's template.
    if (!bytes) throw new Error(`The issued PDF of document ${d.id} is missing from storage.`);
    return bytes;
  }
  if (d.sentAt) return renderPdf(d, {
    name: 'Chandra Prakash Tiwari',
    title: 'Founder, NandiVex Technologies',
    signature: await getBlob(LEGACY_SIGNATURE),
  });
  return renderPdf(d, await signerFor(d.createdById));
}

export const fileName = (d: HrDocument) => `${templateOf(d.kind)?.title ?? 'Document'} - ${d.name}.pdf`.replace(/[^\w .()-]+/g, '').trim();

const audit = (actorId: string, d: HrDocument, action: string) =>
  prisma.auditLog.create({ data: { actorId, targetId: d.userId ?? d.id, action } });

const input = z.object({
  kind: z.string().refine((k) => Boolean(templateOf(k)), 'Choose a document.'),
  // A registered employee, or (without it) the name and address of someone not added yet.
  userId: z.string().uuid('Choose an employee.').nullish(),
  name: z.string().trim().max(100).optional(),
  email: z.string().trim().toLowerCase().max(200).optional(),
  fields: z.record(z.string().max(40), z.string().trim().max(2000)),
  body: z.string().trim().min(40, 'The letter is too short.').max(12000, 'The letter is too long.'),
});

/** Who writes what: the Founder writes for HR and admin people only, HR writes for everyone else. Returns why not,
 *  or null when this person may. */
function refusal(by: User, forHrOrAdmin: boolean) {
  if (isSuperAdmin(by.role)) return forHrOrAdmin ? null : 'The Founder prepares letters for HR and admin roles only. HR prepares the rest.';
  if (!by.isHr) return 'Only HR can prepare letters for employees and interns.';
  return forHrOrAdmin ? 'Only the Founder can handle letters for HR and admin roles.' : null;
}

/** Whether this letter is for an HR or admin role. */
async function founderOnly(d: HrDocument) {
  if (!d.userId) return founderWrites({ role: fieldsOf(d).role ?? '' });
  const person = await prisma.user.findUnique({ where: { id: d.userId }, select: { role: true, isHr: true } });
  return person ? founderWrites(person) : false;
}

/** The checked values to store, or the first problem with them. */
async function read(raw: unknown, by: User, ownId?: string) {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Check the form and try again.' };
  const d = parsed.data;
  const template = templateOf(d.kind)!;
  const missing = template.fields.find((f) => !f.optional && !d.fields[f.key]);
  if (missing) return { error: `Fill in "${missing.label}".` };
  if (/\{\{\w+\}\}/.test(d.body)) return { error: 'The letter still has an empty {{placeholder}}.' };
  if (!termsOf(d.body)) return { error: 'Keep the "Terms and conditions" heading with at least one "•" point under it.' };
  if (hasUnsupportedJoiningDocuments(d.body)) return { error: checklistError };
  let person: { name: string; email: string };
  if (d.userId) {
    const found = await prisma.user.findUnique({ where: { id: d.userId }, select: { name: true, email: true, role: true, isHr: true } });
    if (!found) return { error: 'That employee is not registered on the portal.' };
    const no = refusal(by, founderWrites(found));
    if (no) return { error: no };
    person = found;
    // The role is the one on their account.
    d.fields.role = found.role;
    d.fields.designation = found.role;
  } else {
    if (!d.name || d.name.length < 2) return { error: 'Enter the full name.' };
    if (!z.string().email().safeParse(d.email).success) return { error: 'Enter a valid email address.' };
    if (await prisma.user.findUnique({ where: { email: d.email! }, select: { id: true } })) return { error: 'This email already has an account. Choose the person under registered employees.' };
    person = { name: d.name, email: d.email! };
    // Everything adding the person needs is filled in here, so adding them is only a confirmation.
    const role = roleNameSchema.safeParse(d.fields.role ?? '');
    if (!role.success) return { error: 'Choose a role.' };
    if (isSuperAdmin(role.data)) return { error: 'A Founder account needs no letters.' };
    // Another letter for this address that is already for an HR or admin role keeps the whole set with the Founder.
    const others = await prisma.hrDocument.findMany({ where: { userId: null, email: person.email, status: 'draft', ...(ownId ? { id: { not: ownId } } : {}) } });
    const forHrOrAdmin = founderWrites({ role: role.data }) || (!isSuperAdmin(by.role) && others.some((o) => founderWrites({ role: fieldsOf(o).role ?? '' })));
    const no = refusal(by, forHrOrAdmin);
    if (no) return { error: no };
    d.fields.role = role.data;
    // The role is also the designation printed on the letter.
    d.fields.designation = role.data;
  }
  // HR work does not include writing your own letters.
  if (!isSuperAdmin(by.role) && (d.userId === by.id || person.email === by.email)) return { error: 'Ask the Founder to prepare your own letters.' };
  const who = d.userId ? { userId: d.userId } : { userId: null, email: person.email };
  const same = await prisma.hrDocument.findFirst({ where: { ...who, kind: d.kind, status: { in: ['draft', ...DELIVERED] }, ...(ownId ? { id: { not: ownId } } : {}) } });
  if (same) return { error: same.status === 'draft' ? `There is already a draft of this letter for ${person.name}.` : `${person.name} has already been sent this letter.` };
  const till = d.fields.validTill;
  if (till && Number.isNaN(Date.parse(till))) return { error: 'Choose a valid date.' };
  if (till && new Date(till) < today()) return { error: 'The "open till" date has already passed.' };
  return { data: { kind: d.kind, userId: d.userId ?? null, name: person.name, email: person.email, fields: d.fields, body: d.body, respondBy: till ? new Date(till) : null } };
}

// --- Sending and answering ----------------------------------------------------------------------

/** Emails a draft with its private link and marks it sent. Null, and still a draft, when the email fails. */
async function deliver(doc: HrDocument, email: string, signer?: Letter['signer']) {
  if (hasUnsupportedJoiningDocuments(doc.body)) return null;
  const author = signer ?? await signerFor(doc.createdById);
  if (!author?.signature) return null;
  const token = randomBytes(32).toString('base64url');
  const tokenHash = hash(token);
  const next = { ...doc, email, tokenHash, status: 'sent', sentAt: new Date() };
  const pdf = await renderPdf(next, author);
  const { storageKey } = await storeFile(`hr/${doc.id}`, pdf, 'application/pdf');
  const claimed = await prisma.$transaction(async (tx) => {
    const changed = await tx.hrDocument.updateMany({
      where: { id: doc.id, status: 'draft', body: doc.body, email: doc.email, name: doc.name, respondBy: doc.respondBy },
      data: { email, tokenHash, status: 'sent', sentAt: next.sentAt },
    });
    if (changed.count) await tx.hrIssuedPdf.create({ data: { documentId: doc.id, storageKey, size: pdf.length } });
    return changed.count;
  });
  if (!claimed) return null;
  const template = templateOf(next.kind)!;
  try {
    await sendDocumentEmail({ to: next.email, name: next.name, title: template.title, reference: reference(next), token, needsResponse: template.needsResponse, bring: documentsOf(next.body), pdf, fileName: fileName(next) });
  } catch (err) {
    console.error('document email failed', err);
    await prisma.$transaction(async (tx) => {
      const reverted = await tx.hrDocument.updateMany({
        where: { id: doc.id, tokenHash, status: 'sent' },
        data: { tokenHash: doc.tokenHash, status: 'draft', sentAt: doc.sentAt },
      });
      if (reverted.count) await tx.hrIssuedPdf.deleteMany({ where: { documentId: doc.id } });
    });
    return null;
  }
  if (next.userId) void notify([next.userId], { type: 'document_received', title: `${template.title} sent to you`, body: reference(next), link: '/documents' });
  return next;
}

/** Tells the managers and everyone with HR work. */
async function tellHr(title: string, body: string) {
  const message = { type: 'document_response' as const, title, body, link: '/documents' };
  await notifyManagers(message);
  const hr = await prisma.user.findMany({ where: { isHr: true, offerPending: false }, select: { id: true, role: true } });
  await notify(hr.filter((u) => !isManagerRole(u.role)).map((u) => u.id), message);
}

const answerBody = z.object({
  decision: z.enum(['accepted', 'declined']),
  name: z.string().trim().min(2, 'Type your full name.').max(80),
  reason: z.string().trim().max(500).optional().default(''),
  /** Ticked "I have read and agree to the terms and conditions above". Needed to accept. */
  agreed: z.boolean().optional().default(false),
});

/** Records an answer. For a new joiner's offer it also sends the appointment letter, or removes the account. */
async function answer(doc: HrDocument, { decision, name, reason, agreed }: z.infer<typeof answerBody>) {
  const template = templateOf(doc.kind)!;
  if (!template.needsResponse) return { error: 'This document does not need an answer.' };
  if (expired(doc)) return { error: 'The date to answer has passed. Please write to NandiVex.' };
  const terms = decision === 'accepted' ? termsOf(doc.body) : '';
  if (terms && !agreed) return { error: 'Tick the box to agree to the terms and conditions.' };
  // Only an unanswered document changes, so two clicks cannot record two answers.
  const { count } = await prisma.hrDocument.updateMany({
    where: { id: doc.id, status: { in: OPEN } },
    data: { status: decision, respondedAt: new Date(), responseName: name, declineReason: decision === 'declined' && reason ? reason : null, ...(terms ? { termsText: terms, termsAgreedAt: new Date() } : {}) },
  });
  if (count === 0) return { error: 'This document has already been answered.' };

  // Only someone still waiting to join is affected. An existing employee's answer changes nothing else.
  const joiner = doc.userId && doc.kind === 'offer' ? await prisma.user.findFirst({ where: { id: doc.userId, offerPending: true } }) : null;
  if (!joiner || isSuperAdmin(joiner.role)) {
    void tellHr(`${doc.name} ${decision} the ${template.label.toLowerCase()}`, reference(doc));
    return { removed: false };
  }

  if (decision === 'declined') {
    // Keep the account and its existing records while ending access.
    await prisma.$transaction([
      prisma.hrDocument.updateMany({ where: { userId: joiner.id, status: { in: ['draft', ...OPEN] } }, data: { status: 'withdrawn' } }),
      prisma.user.update({ where: { id: joiner.id }, data: { deactivatedAt: new Date(), sessionVersion: { increment: 1 } } }),
      prisma.passwordResetToken.deleteMany({ where: { userId: joiner.id } }),
    ]);
    void tellHr(`${joiner.name} declined the offer`, `${joiner.email}. Their portal access was deactivated.${reason ? ` Reason: ${reason}` : ''}`);
    return { removed: true };
  }

  await prisma.user.update({ where: { id: joiner.id }, data: { offerPending: false } });
  const next = await prisma.hrDocument.findFirst({ where: { userId: joiner.id, kind: 'appointment', status: 'draft' } });
  const sent = next ? await deliver(next, joiner.email) : null;
  const todo = !next ? 'There is no appointment letter yet. Prepare and send one from Documents.' : !sent ? 'The appointment letter could not be emailed. Send it from Documents.' : reference(doc);
  void tellHr(`${joiner.name} accepted the offer`, todo);
  return { removed: false };
}

// --- Signed-in people --------------------------------------------------------------------------

export const documentsRouter = Router();
documentsRouter.use(requireAuth);

/** A person's own documents. Drafts stay private. */
const mine = (u: User): Prisma.HrDocumentWhereInput => ({
  status: { notIn: ['draft', 'withdrawn'] },
  userId: u.id,
});

documentsRouter.get('/mine', async (req, res) => {
  const rows = await prisma.hrDocument.findMany({ where: mine(req.user!), orderBy: { createdAt: 'desc' } });
  res.json({ documents: rows.map(dto) });
});

documentsRouter.get('/:id/pdf', async (req, res) => {
  const id = String(req.params.id);
  const me = req.user!;
  const where: Prisma.HrDocumentWhereInput = !me.offerPending && (isManagerRole(me.role) || me.isHr) ? { id } : { AND: [{ id }, mine(me)] };
  const doc = await prisma.hrDocument.findFirst({ where });
  if (!doc) return res.status(404).json({ error: 'Not found.' });
  res.type('application/pdf').set({ 'Cache-Control': 'no-store', 'Content-Disposition': `inline; filename="${fileName(doc)}"` }).send(await pdfOf(doc));
});

// Answering from inside the portal: the new joiner's popup, and "Documents" for everyone else.
documentsRouter.post('/:id/respond', async (req, res) => {
  const parsed = answerBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check the form and try again.' });
  const doc = await prisma.hrDocument.findFirst({ where: { AND: [{ id: String(req.params.id) }, mine(req.user!)] } });
  if (!doc) return res.status(404).json({ error: 'Not found.' });
  const result = await answer(doc, parsed.data);
  if ('error' in result) return res.status(409).json({ error: result.error });
  if (result.removed) clearSession(res);
  res.json({ removed: result.removed });
});

documentsRouter.use(requireHr);

documentsRouter.get('/signature', async (req, res) => {
  if (!mayWriteLetters(req.user!)) return res.status(403).json({ error: 'Only HR and the Super Admin can manage a letter signature.' });
  const signer = await signerFor(req.user!.id);
  if (!signer?.signature) return res.status(404).json({ error: 'No signature uploaded.' });
  return res.type('png').set('Cache-Control', 'private, no-store').send(signer.signature);
});

const SIGNATURE_LIMIT = 512 * 1024;
const PNG_HEADER = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
documentsRouter.put('/signature', express.raw({ type: 'image/png', limit: SIGNATURE_LIMIT }), async (req, res) => {
  if (!mayWriteLetters(req.user!)) return res.status(403).json({ error: 'Only HR and the Super Admin can manage a letter signature.' });
  const png = rawBody(req);
  if (!png || png.length < 33 || !png.subarray(0, PNG_HEADER.length).equals(PNG_HEADER)) {
    return res.status(400).json({ error: 'Upload a PNG signature image.' });
  }
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  if (width < 1 || height < 1 || width > 2400 || height > 1200) {
    return res.status(400).json({ error: 'Use a signature image up to 2400 × 1200 pixels.' });
  }
  const me = req.user!;
  // Confirm that the letter renderer can embed the upload before saving it.
  try {
    await renderLetter({ reference: 'SIGNATURE CHECK', title: 'Signature preview', date: new Date(), body: '', preview: true, signer: { name: me.name, title: '', signature: png } });
  } catch {
    return res.status(400).json({ error: 'This PNG could not be read. Export the signature again and retry.' });
  }
  await putBlob(signatureKey(me.id), png, 'image/png');
  await prisma.auditLog.create({ data: { actorId: me.id, targetId: me.id, action: 'document_signature_upload' } });
  return res.json({ ok: true });
});

documentsRouter.get('/people', async (req, res) => {
  const [people, saved, presets] = await Promise.all([
    prisma.user.findMany({ select: { id: true, name: true, email: true, role: true, isHr: true }, orderBy: { name: 'asc' } }),
    prisma.role.findMany({ orderBy: { name: 'asc' } }),
    prisma.hrRoleResponsibilities.findMany({ select: { roleName: true }, orderBy: { roleName: 'asc' } }),
  ]);
  // Who this person may write for, and the roles they may give a new joiner.
  const boss = isSuperAdmin(req.user!.role);
  const names = [...(boss ? ['Co-Founder', 'Admin', 'HR'] : []), ...presets.map((r) => r.roleName), ...saved.map((r) => r.name)];
  const roles = [...new Map(names.map((r) => [roleKey(r), r])).values()]
    .filter((role) => !isSuperAdmin(role) && !refusal(req.user!, founderWrites({ role })));
  const mayWrite = people.filter((p) => p.id !== req.user!.id && !isSuperAdmin(p.role) && !refusal(req.user!, founderWrites(p)));
  res.json({ people: mayWrite.map(({ id, name, email, role }) => ({ id, name, email, role })), roles });
});

// People whose letters are prepared but who are not added yet, for the "Add employee" form.
documentsRouter.get('/joiners', async (_req, res) => {
  const drafts = await prisma.hrDocument.findMany({ where: { userId: null, status: 'draft', kind: { in: ['offer', 'appointment'] } }, orderBy: { createdAt: 'desc' } });
  const joiners = new Map<string, { email: string; name: string; role: string; joiningDate: string; kinds: string[] }>();
  for (const d of drafts) {
    const entry = joiners.get(d.email) ?? { email: d.email, name: d.name, role: '', joiningDate: '', kinds: [] };
    entry.kinds.push(d.kind);
    // The offer decides the details when the two letters differ.
    const f = fieldsOf(d);
    const lead = d.kind === 'offer';
    if (f.role && (lead || !entry.role)) entry.role = f.role;
    if (f.joiningDate && (lead || !entry.joiningDate)) entry.joiningDate = f.joiningDate;
    joiners.set(d.email, entry);
  }
  const taken = new Set((await prisma.user.findMany({ where: { email: { in: [...joiners.keys()] } }, select: { email: true } })).map((u) => u.email));
  // What is still to be done before each person can be added.
  const list = [...joiners.values()].filter((j) => !taken.has(j.email)).map((j) => {
    const letters = drafts.filter((d) => d.email === j.email);
    const late = letters.some((d) => d.kind === 'offer' && expired(d));
    return {
      ...j,
      missing: j.role ? lettersFor(j.role).filter((kind) => !j.kinds.includes(kind)) : [],
      problem: late ? 'The offer letter\'s "open till" date has passed. Edit the offer letter.' : mismatch(letters),
    };
  });
  res.json({ joiners: list });
});

const savedTerms = async () => (await prisma.hrSettings.findUnique({ where: { id: 1 } }))?.terms ?? null;

// New letters start from these terms. A letter keeps the terms it was written with, so changing them here never touches a draft or a sent letter.
documentsRouter.get('/templates', async (_req, res) => {
  const terms = await savedTerms();
  res.json({ templates: terms ? TEMPLATES.map((t) => ({ ...t, body: withTerms(t.body, terms) })) : TEMPLATES });
});

documentsRouter.get('/terms', async (_req, res) => {
  const saved = await savedTerms();
  res.json({ terms: saved ?? DEFAULT_TERMS, custom: Boolean(saved), builtIn: DEFAULT_TERMS });
});

const termsBody = z.object({ terms: z.string().trim().min(1, 'Write the terms.').max(6000, 'Keep the terms under 6000 characters.') });

documentsRouter.put('/terms', async (req, res) => {
  if (!req.user!.isHr && !isSuperAdmin(req.user!.role)) return res.status(403).json({ error: 'Only HR or the Super Admin can update company terms.' });
  const parsed = termsBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  // One block of lines: a blank line would end the terms early.
  const terms = parsed.data.terms.replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
  if (!terms.split('\n').every((l) => l.startsWith('•'))) return res.status(400).json({ error: 'Start every line with •, one term on each line.' });
  const stray = [...terms.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).find((k) => !['probation', 'noticePeriod'].includes(k));
  if (stray) return res.status(400).json({ error: `{{${stray}}} cannot be used here. Only {{probation}} and {{noticePeriod}} can.` });
  await prisma.hrSettings.upsert({ where: { id: 1 }, create: { id: 1, terms, updatedById: req.user!.id }, update: { terms, updatedById: req.user!.id } });
  res.json({ terms, custom: true, builtIn: DEFAULT_TERMS });
});

documentsRouter.delete('/terms', async (req, res) => {
  if (!req.user!.isHr && !isSuperAdmin(req.user!.role)) return res.status(403).json({ error: 'Only HR or the Super Admin can update company terms.' });
  await prisma.hrSettings.upsert({ where: { id: 1 }, create: { id: 1, terms: null, updatedById: req.user!.id }, update: { terms: null, updatedById: req.user!.id } });
  res.json({ terms: DEFAULT_TERMS, custom: false, builtIn: DEFAULT_TERMS });
});

documentsRouter.get('/role-responsibilities', async (req, res) => {
  if (!mayWriteLetters(req.user!)) return res.status(403).json({ error: 'Only HR or the Super Admin can manage role responsibilities.' });
  const [roles, configured] = await Promise.all([
    prisma.role.findMany({ select: { name: true } }),
    prisma.hrRoleResponsibilities.findMany(),
  ]);
  const presets = new Map(configured.map((preset) => [preset.roleKey, preset]));
  const names = new Map([...configured.map((preset) => preset.roleName), ...roles.map((role) => role.name), ...SYSTEM_ROLES, 'HR']
    .filter((role) => !isSuperAdmin(role))
    .map((role) => [roleKey(role), role]));
  res.json({ roles: [...names.values()].sort((a, b) => a.localeCompare(b)).map((role) => ({
    role,
    responsibilities: presets.get(roleKey(role))?.responsibilities ?? '',
  })) });
});

const responsibilitiesBody = z.object({
  role: roleNameSchema.transform(canonicalRole),
  responsibilities: z.string()
    .transform((value) => value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).join('\n'))
    .pipe(z.string().max(2000, 'Keep responsibilities under 2,000 characters.')),
});

documentsRouter.put('/role-responsibilities', async (req, res) => {
  if (!mayWriteLetters(req.user!)) return res.status(403).json({ error: 'Only HR or the Super Admin can manage role responsibilities.' });
  const parsed = responsibilitiesBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { role, responsibilities } = parsed.data;
  if (isSuperAdmin(role)) return res.status(400).json({ error: 'This role does not use HR letters.' });
  const key = roleKey(role);
  const known = await prisma.role.findUnique({ where: { nameKey: key }, select: { name: true } });
  const roleName = known?.name ?? role;
  if (responsibilities) {
    const preset = { roleName, responsibilities, updatedById: req.user!.id };
    await prisma.hrRoleResponsibilities.upsert({ where: { roleKey: key }, create: { roleKey: key, ...preset }, update: preset });
  } else {
    await prisma.hrRoleResponsibilities.deleteMany({ where: { roleKey: key } });
  }
  res.json({ role: roleName, responsibilities });
});

documentsRouter.get('/', async (req, res) => {
  const rows = await prisma.hrDocument.findMany({ orderBy: { createdAt: 'desc' }, take: 1000 });
  // Marks the letters this person can only read.
  const boss = isSuperAdmin(req.user!.role);
  const users = await prisma.user.findMany({ select: { id: true, name: true, role: true, isHr: true, offerPending: true } });
  const preparers = new Map(users.map((user) => [user.id, user.name]));
  const guarded = new Set(users.filter(founderWrites).map((u) => u.id));
  const pending = new Set(users.filter((u) => u.offerPending).map((u) => u.id));
  res.json({ documents: rows.map((d) => {
    const no = refusal(req.user!, d.userId ? guarded.has(d.userId) : founderWrites({ role: fieldsOf(d).role ?? '' }));
    // locked: may not write or send it. The Founder can still withdraw or delete any letter.
    // waiting: an appointment letter that goes out by itself once the offer is accepted.
    const waiting = d.kind === 'appointment' && d.status === 'draft' && Boolean(d.userId && pending.has(d.userId));
    return { ...dto(d), preparer: preparers.get(d.createdById), locked: Boolean(no), removable: boss || !no, waiting };
  }) });
});

// The letter as it would come out, drawn from what is in the editor. Nothing is saved or sent.
documentsRouter.post('/preview', async (req, res) => {
  if (!mayWriteLetters(req.user!)) return res.status(403).json({ error: 'Only HR and the Super Admin can draft letters.' });
  const parsed = z.object({
    kind: z.string().refine((k) => Boolean(templateOf(k)), 'Choose a document.'),
    body: z.string().trim().min(1, 'Write the letter first.').max(12000, 'The letter is too long.'),
    draftId: z.uuid().optional(),
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check the form and try again.' });
  const { kind, body, draftId } = parsed.data;
  let authorId = req.user!.id;
  if (draftId) {
    const draft = await prisma.hrDocument.findFirst({ where: { id: draftId, status: 'draft' } });
    if (!draft) return res.status(404).json({ error: 'Draft not found.' });
    const no = refusal(req.user!, await founderOnly(draft));
    if (no) return res.status(403).json({ error: no });
    authorId = draft.createdById;
  }
  const template = templateOf(kind)!;
  const pdf = await renderLetter({
    reference: `NVX/${template.code}/${new Date().getFullYear()}/PREVIEW`,
    title: template.title,
    date: new Date(),
    body,
    signer: await signerFor(authorId),
    preview: true,
  });
  res.type('application/pdf').set({ 'Cache-Control': 'no-store', 'Content-Disposition': 'inline; filename="Preview.pdf"' }).send(pdf);
});

documentsRouter.post('/', async (req, res) => {
  const result = await read(req.body, req.user!);
  if (!result.data) return res.status(400).json({ error: result.error });
  const saved = await prisma.hrDocument.create({ data: { ...result.data, createdById: req.user!.id } });
  await audit(req.user!.id, saved, 'document_create');
  res.status(201).json({ document: dto(saved) });
});

documentsRouter.put('/:id', async (req, res) => {
  const existing = await prisma.hrDocument.findUnique({ where: { id: String(req.params.id) } });
  if (!existing) return res.status(404).json({ error: 'Not found.' });
  if (existing.status !== 'draft') return res.status(409).json({ error: 'A sent document cannot be changed. Withdraw it and make a new one.' });
  const no = refusal(req.user!, await founderOnly(existing));
  if (no) return res.status(403).json({ error: no });
  const result = await read(req.body, req.user!, existing.id);
  if (!result.data) return res.status(400).json({ error: result.error });
  const saved = await prisma.hrDocument.updateMany({ where: { id: existing.id, status: 'draft' }, data: result.data });
  if (!saved.count) return res.status(409).json({ error: 'This letter is no longer a draft. Refresh the list.' });
  res.json({ document: dto(await prisma.hrDocument.findUniqueOrThrow({ where: { id: existing.id } })) });
});

documentsRouter.post('/:id/send', async (req, res) => {
  const existing = await prisma.hrDocument.findUnique({ where: { id: String(req.params.id) } });
  if (!existing) return res.status(404).json({ error: 'Not found.' });
  if (existing.status !== 'draft') return res.status(409).json({ error: 'This document has already been sent.' });
  if (hasUnsupportedJoiningDocuments(existing.body)) return res.status(409).json({ error: checklistError });
  const no = refusal(req.user!, await founderOnly(existing));
  if (no) return res.status(403).json({ error: no });
  if (expired(existing)) return res.status(400).json({ error: 'The "open till" date has passed. Change it before sending.' });
  const signer = await signerFor(existing.createdById);
  if (!signer?.signature) {
    return res.status(409).json({ error: signer ? `${signer.name} must upload their signature before this letter can be sent.` : 'The draft author is unavailable. Prepare a new draft with your own account.' });
  }
  const person = existing.userId ? await prisma.user.findUnique({ where: { id: existing.userId } }) : null;
  if (!person && existing.kind !== 'offer') return res.status(409).json({ error: 'Add the person before issuing their appointment letter.' });
  if (!isManagerRole(req.user!.role) && (person?.id === req.user!.id || existing.email === req.user!.email)) return res.status(403).json({ error: 'Ask an admin to send your own letters.' });
  if (existing.kind === 'appointment' && person?.offerPending) {
    return res.status(409).json({ error: `This goes out by itself when ${person.name} accepts the offer.` });
  }
  const recipient = person ? { userId: person.id } : { userId: null, email: existing.email };
  if (await prisma.hrDocument.findFirst({ where: { ...recipient, kind: existing.kind, status: { in: DELIVERED } } })) {
    return res.status(409).json({ error: `${existing.name} has already been sent this letter.` });
  }
  const next = await deliver(existing, person?.email ?? existing.email, signer);
  if (!next) return res.status(502).json({ error: 'The letter could not be sent. Refresh and retry if it is still a draft.' });
  await audit(req.user!.id, next, 'document_send');
  res.json({ document: dto(next) });
});

documentsRouter.post('/:id/withdraw', async (req, res) => {
  const existing = await prisma.hrDocument.findUnique({ where: { id: String(req.params.id) } });
  if (!existing) return res.status(404).json({ error: 'Not found.' });
  if (!OPEN.includes(existing.status)) return res.status(409).json({ error: 'Only a sent document with no answer can be withdrawn.' });
  const no = isSuperAdmin(req.user!.role) ? null : refusal(req.user!, await founderOnly(existing));
  if (no) return res.status(403).json({ error: no });
  const saved = await prisma.hrDocument.updateMany({ where: { id: existing.id, status: { in: OPEN } }, data: { status: 'withdrawn' } });
  if (!saved.count) return res.status(409).json({ error: 'This letter already has an answer or was withdrawn.' });
  await audit(req.user!.id, existing, 'document_withdraw');
  res.json({ document: dto(await prisma.hrDocument.findUniqueOrThrow({ where: { id: existing.id } })) });
});

documentsRouter.delete('/:id', async (req, res) => {
  const existing = await prisma.hrDocument.findUnique({ where: { id: String(req.params.id) } });
  if (!existing) return res.status(404).json({ error: 'Not found.' });
  if (existing.status !== 'draft') return res.status(409).json({ error: 'Only a draft can be deleted. Sent documents are kept as a record.' });
  const no = isSuperAdmin(req.user!.role) ? null : refusal(req.user!, await founderOnly(existing));
  if (no) return res.status(403).json({ error: no });
  const deleted = await prisma.hrDocument.deleteMany({ where: { id: existing.id, status: 'draft' } });
  if (!deleted.count) return res.status(409).json({ error: 'This letter is no longer a draft. Refresh the list.' });
  await audit(req.user!.id, existing, 'document_delete');
  res.status(204).end();
});

// --- The emailed link: no sign-in, the secret in the link is the key ----------------------------

export const documentLinkRouter = Router();
documentLinkRouter.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' } }));

async function byToken(token: string) {
  const doc = await prisma.hrDocument.findUnique({ where: { tokenHash: hash(token) } });
  return doc && doc.status !== 'draft' && doc.status !== 'withdrawn' ? doc : null;
}
const GONE = 'This link is no longer valid. Ask NandiVex to send the document again.';

const publicDto = (d: HrDocument) => {
  const { reference: ref, label, needsResponse, name, body, status, expired: late, respondedAt, responseName, terms } = dto(d);
  return { reference: ref, label, needsResponse, name, body, status, expired: late, respondedAt, responseName, terms };
};

documentLinkRouter.get('/:token', async (req, res) => {
  let doc = await byToken(String(req.params.token));
  if (!doc) return res.status(404).json({ error: GONE });
  if (doc.status === 'sent') {
    await prisma.hrDocument.updateMany({ where: { id: doc.id, status: 'sent', tokenHash: doc.tokenHash }, data: { status: 'viewed', viewedAt: new Date() } });
    doc = await byToken(String(req.params.token));
    if (!doc) return res.status(404).json({ error: GONE });
  }
  res.set('Cache-Control', 'no-store').json({ document: publicDto(doc) });
});

documentLinkRouter.get('/:token/pdf', async (req, res) => {
  const doc = await byToken(String(req.params.token));
  if (!doc) return res.status(404).json({ error: GONE });
  res.type('application/pdf').set({ 'Cache-Control': 'no-store', 'Content-Disposition': `inline; filename="${fileName(doc)}"` }).send(await pdfOf(doc));
});

documentLinkRouter.post('/:token/respond', async (req, res) => {
  const parsed = answerBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check the form and try again.' });
  const doc = await byToken(String(req.params.token));
  if (!doc) return res.status(404).json({ error: GONE });
  const result = await answer(doc, parsed.data);
  if ('error' in result) return res.status(409).json({ error: result.error });
  res.json({ document: publicDto(await prisma.hrDocument.findUniqueOrThrow({ where: { id: doc.id } })) });
});
