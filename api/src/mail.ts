import nodemailer from 'nodemailer';
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { config, primaryWebUrl } from './config';

const transport =
  config.MAIL_TRANSPORT === 'ses'
    ? nodemailer.createTransport({ SES: { sesClient: new SESv2Client({ region: config.AWS_REGION }), SendEmailCommand } })
    : nodemailer.createTransport({
        host: config.SMTP_HOST,
        port: config.SMTP_PORT,
        secure: config.SMTP_SECURE === 'true',
        auth: config.SMTP_USER ? { user: config.SMTP_USER, pass: config.SMTP_PASS } : undefined,
      });

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const COMPANY = 'NandiVex Technologies';
const HELP_EMAIL = config.MAIL_REPLY_TO;
const webBase = () => primaryWebUrl;
const firstNameOf = (name: string) => name.trim().split(/\s+/)[0] || name;

interface Shell {
  subject: string;
  preheader: string;
  heading: string;
  /** Greeting line plus the opening paragraph, already escaped. */
  introHtml: string;
  /** Optional block between the intro and the button, already escaped. */
  cardHtml?: string;
  button: { label: string; url: string };
  /** Closing note under the button, already escaped. */
  noteHtml: string;
}

/** The one company layout every email uses. */
function renderShell(s: Shell): string {
  // A small square icon plus the name as real text: it still reads when a mail app blocks images.
  const iconUrl = `${webBase()}/brand/email-icon.png`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(s.subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f1f9;font-family:Inter,'Segoe UI',Arial,Helvetica,sans-serif;color:#1b1426">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#f4f1f9">${esc(s.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1f9"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 4px 20px">
  <table role="presentation" cellpadding="0" cellspacing="0"><tr>
    <td style="vertical-align:middle"><img src="${esc(iconUrl)}" width="40" height="40" alt="" style="display:block;border:0;border-radius:10px"></td>
    <td style="vertical-align:middle;padding-left:12px;font-size:18px;font-weight:700;letter-spacing:-.01em;color:#1b1426">NandiVex <span style="color:#7a3ce0">Technologies</span></td>
  </tr></table>
</td></tr>
<tr><td style="background:#ffffff;border:1px solid #e6def2;border-radius:16px;overflow:hidden">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
  <tr><td style="height:4px;background:#7a3ce0;font-size:0;line-height:0">&nbsp;</td></tr>
  <tr><td style="padding:32px 32px 8px">
    <h1 style="margin:0 0 14px;font-size:22px;line-height:1.3;font-weight:700;color:#1b1426">${esc(s.heading)}</h1>
    ${s.introHtml}
  </td></tr>
  ${s.cardHtml ? `<tr><td style="padding:20px 32px 4px">${s.cardHtml}</td></tr>` : ''}
  <tr><td align="left" style="padding:24px 32px 8px">
    <a href="${esc(s.button.url)}" style="display:inline-block;background:#7a3ce0;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;line-height:1;padding:14px 28px;border-radius:999px">${esc(s.button.label)}</a>
  </td></tr>
  <tr><td style="padding:12px 32px 4px;font-size:12px;line-height:1.6;color:#655c75">Button not working? Copy this link into your browser:<br><a href="${esc(s.button.url)}" style="color:#7a3ce0;text-decoration:underline;word-break:break-all">${esc(s.button.url)}</a></td></tr>
  <tr><td style="padding:20px 32px 32px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #eee8f6"><tr><td style="padding-top:18px;font-size:13px;line-height:1.65;color:#3d3450">${s.noteHtml}</td></tr></table>
  </td></tr>
  </table>
</td></tr>
<tr><td align="center" style="padding:22px 12px 0;font-size:12px;line-height:1.7;color:#8a8199">
  <strong style="color:#655c75">${COMPANY}</strong><br>
  Need help? Write to <a href="mailto:${HELP_EMAIL}" style="color:#7a3ce0;text-decoration:none">${HELP_EMAIL}</a><br>
  This is an automated message.
</td></tr>
</table></td></tr></table></body></html>`;
}

const intro = (firstName: string, paragraph: string) =>
  `<p style="margin:0 0 6px;font-size:15px;line-height:1.65">Hello ${esc(firstName)},</p><p style="margin:0;font-size:15px;line-height:1.65;color:#3d3450">${paragraph}</p>`;

async function send(to: string, subject: string, text: string, html: string, from: string = config.MAIL_FROM, attachments?: { filename: string; content: Buffer; contentType: string }[]): Promise<void> {
  await transport.sendMail({
    attachments,
    from,
    replyTo: config.MAIL_REPLY_TO,
    to,
    subject,
    text,
    html,
    headers: { 'X-Auto-Response-Suppress': 'All' },
  });
}

export async function sendPortalInvite(m: { to: string; name: string; token: string }): Promise<void> {
  const url = `${webBase()}/accept-invite?token=${encodeURIComponent(m.token)}`;
  const subject = `Your ${COMPANY} portal invitation`;
  const lead = 'Set a password to activate your portal account. This link can be used once and expires after 48 hours.';
  await send(m.to, subject, `Hello ${firstNameOf(m.name)},\n\n${lead}\n\n${url}`, renderShell({
    subject,
    preheader: 'Set your portal password',
    heading: 'Set up your portal access',
    introHtml: intro(firstNameOf(m.name), lead),
    button: { label: 'Set password', url },
    noteHtml: 'If your link expires, ask your portal admin for another invitation.',
  }));
}

interface LoginEmail {
  to: string;
  name: string;
  role: string;
  password: string;
  mustChangePassword: boolean;
  /** true when this is a reset rather than a brand new account. */
  reset: boolean;
  /** A new joiner's offer letter, sent in the same email. */
  offer?: { title: string; pdf: Buffer; fileName: string };
}

/** Sends the sign-in details. Throws if the mail server rejects it, so the caller can tell the admin. */
export async function sendLoginEmail(m: LoginEmail): Promise<void> {
  const loginUrl = `${webBase()}/`;
  const firstName = firstNameOf(m.name);

  const subject = m.reset ? `Your ${COMPANY} password has been reset` : `Welcome to ${COMPANY}: your account details`;
  const heading = m.reset ? 'Your password has been reset' : `Welcome to ${COMPANY}`;
  const lead = m.reset
    ? 'An administrator has set a new password for your account. Use the details below to sign in.'
    : `Your account has been created and you have been added as ${m.role}. Use the details below to sign in.`;
  const leadHtml = m.reset ? esc(lead) : `Your account has been created and you have been added as <strong>${esc(m.role)}</strong>. Use the details below to sign in.`;
  const offerNote = m.offer ? `Your ${m.offer.title.toLowerCase()} is attached. Sign in to accept or decline it.` : '';
  const change = m.mustChangePassword
    ? 'For your security, you will be asked to choose a new password the first time you sign in.'
    : 'Please keep this password private and do not share it with anyone.';

  const text = [
    `Hello ${firstName},`,
    '',
    lead,
    ...(offerNote ? ['', offerNote] : []),
    '',
    'SIGN-IN DETAILS',
    `Sign-in page: ${loginUrl}`,
    `Email:        ${m.to}`,
    `Password:     ${m.password}`,
    '',
    change,
    'Nobody at NandiVex will ever ask you for this password. If you were not expecting this email, please let us know.',
    '',
    `Need help? Write to ${HELP_EMAIL}.`,
    '',
    'Regards,',
    COMPANY,
    '',
    '--',
    'This is an automated message.',
  ].join('\n');

  const card = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8f5fd;border:1px solid #e6def2;border-radius:12px">
      <tr><td style="padding:16px 18px 4px;font-size:11px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:#7a3ce0">Your sign-in details</td></tr>
      <tr><td style="padding:8px 18px 0;font-size:13px;color:#655c75">Email</td></tr>
      <tr><td style="padding:2px 18px 10px;font-size:15px;font-weight:600;color:#1b1426">${esc(m.to)}</td></tr>
      <tr><td style="padding:0 18px;font-size:13px;color:#655c75">Password</td></tr>
      <tr><td style="padding:2px 18px 18px;font-family:Consolas,'Courier New',monospace;font-size:16px;font-weight:700;letter-spacing:.02em;color:#1b1426">${esc(m.password)}</td></tr>
    </table>`;

  const html = renderShell({
    subject,
    preheader: `Sign in at ${webBase().replace(/^https?:\/\//, '')} with the details in this email.`,
    heading,
    introHtml: intro(firstName, offerNote ? `${leadHtml}<br><br>${esc(offerNote)}` : leadHtml),
    cardHtml: card,
    button: { label: 'Sign in to your account', url: loginUrl },
    noteHtml: `${esc(change)}<br>Nobody at NandiVex will ever ask you for this password. If you were not expecting this email, please let us know.`,
  });

  if (!m.offer) return send(m.to, subject, text, html);
  await send(m.to, subject, text, html, config.MAIL_FROM_DOCUMENTS, [{ filename: m.offer.fileName, content: m.offer.pdf, contentType: 'application/pdf' }]);
}

interface ResetLinkEmail {
  to: string;
  name: string;
  token: string;
  minutes: number;
}

/** Sends the "Forgot password" link. */
export async function sendResetLinkEmail(m: ResetLinkEmail): Promise<void> {
  const url = `${webBase()}/reset-password?token=${encodeURIComponent(m.token)}`;
  const firstName = firstNameOf(m.name);
  const subject = `Reset your ${COMPANY} password`;
  const lead = `We received a request to reset the password for your account. Use the button below to choose a new one. The link works once and expires in ${m.minutes} minutes.`;

  const text = [
    `Hello ${firstName},`,
    '',
    lead,
    '',
    `Reset your password: ${url}`,
    '',
    'If you did not ask for this, you can ignore this email. Your password will not change.',
    'Nobody at NandiVex will ever ask you for your password or this link.',
    '',
    `Need help? Write to ${HELP_EMAIL}.`,
    '',
    'Regards,',
    COMPANY,
    '',
    '--',
    'This is an automated message.',
  ].join('\n');

  const html = renderShell({
    subject,
    preheader: `This link expires in ${m.minutes} minutes.`,
    heading: 'Reset your password',
    introHtml: intro(firstName, esc(lead)),
    button: { label: 'Choose a new password', url },
    noteHtml: 'If you did not ask for this, you can ignore this email. Your password will not change.<br>Nobody at NandiVex will ever ask you for your password or this link.',
  });

  await send(m.to, subject, text, html);
}

interface ProductCodeEmail {
  /** The app the code is for. */
  product: 'Nandi' | 'Vasuki';
  to: string;
  name: string;
  display: string;
  downloadUrl: string;
  validUntil: Date | null;
  renewed?: boolean;
  trial?: boolean;
  /** Given free by a manager, so nothing was bought. */
  free?: boolean;
}

/** Sends an app's activation code: after a payment (new or renewed), for a trial, or when a manager gives free access. */
export async function sendProductCodeEmail(m: ProductCodeEmail): Promise<void> {
  const app = m.product;
  const firstName = firstNameOf(m.name);
  const until = m.validUntil ? m.validUntil.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '';
  const subject = m.free ? `Your ${app} free access code` : m.trial ? `Your ${app} free trial code` : m.renewed ? `Your ${app} access is renewed` : `Your ${app} activation code`;
  const lead = m.free
    ? `You have been given free access to ${app}. Install the app, open it and type the activation code below once. The code works on one phone.`
    : m.trial
    ? `Welcome to ${app}. Install the app, open it and type the activation code below once to start your 1-day free trial. The code works on one phone.`
    : m.renewed
    ? `Thank you. Your ${app} access has been extended. Your activation code stays the same, so there is nothing to do on your phone.`
    : `Thank you for buying ${app}. Install the app, open it and type the activation code below once. The code works on one phone.`;
  const note = m.free
    ? `Your free access ends on the date above. To keep using ${app} afterwards, buy it on nandivex.com and enter this same code to extend it. Questions? Write to ${HELP_EMAIL}.`
    : m.trial
    ? `Your trial lasts 1 day from now. To keep using ${app} afterwards, buy it on nandivex.com and enter this same code to extend it. Questions? Write to ${HELP_EMAIL}.`
    : `This is a one-time payment, it does not renew by itself. To keep using ${app} after the paid-until date, buy again on nandivex.com and enter this code to renew it. Questions? Write to ${HELP_EMAIL}.`;

  const text = [
    `Hello ${firstName},`,
    '',
    lead,
    '',
    `ACTIVATION CODE: ${m.display}`,
    ...(until ? [`${m.free ? 'Free access until' : m.trial ? 'Trial ends' : 'Paid until'}: ${until}`] : []),
    `Download the app: ${m.downloadUrl}`,
    '',
    `${app} is an Android app and has no PC version yet. Open this email on your Android phone, tap the download link, install the app and type the code once.`,
    '',
    note,
    '',
    'Regards,',
    COMPANY,
    '',
    '--',
    'This is an automated message.',
  ].join('\n');

  const card = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8f5fd;border:1px solid #e6def2;border-radius:12px">
      <tr><td style="padding:16px 18px 4px;font-size:11px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:#7a3ce0">Your activation code</td></tr>
      <tr><td style="padding:6px 18px ${until ? '4px' : '18px'};font-family:Consolas,'Courier New',monospace;font-size:22px;font-weight:700;letter-spacing:.04em;color:#1b1426">${esc(m.display)}</td></tr>
      ${until ? `<tr><td style="padding:0 18px 18px;font-size:13px;color:#655c75">${m.free ? 'Free access until' : m.trial ? 'Trial ends' : 'Paid until'} ${esc(until)}</td></tr>` : ''}
    </table>`;

  const html = renderShell({
    subject,
    preheader: `Your ${app} activation code is ${m.display}.`,
    heading: `Your ${app} activation code`,
    introHtml: intro(firstName, esc(lead)),
    cardHtml: card,
    button: { label: `Download ${app}`, url: m.downloadUrl },
    noteHtml: `${esc(`${app} is an Android app and has no PC version yet. Open this email on your Android phone, tap Download ${app}, install the app and type the code once.`)}<br><br>${esc(note)}`,
  });

  // The billing address, under the name of the app that was bought.
  await send(m.to, subject, text, html, config.MAIL_FROM_BILLING.replace(/^[^<]*</, `${app} <`));
}

interface DocumentEmail {
  to: string;
  name: string;
  /** The document's heading, e.g. "Offer of Employment". */
  title: string;
  reference: string;
  /** Secret that opens the document without signing in. */
  token: string;
  needsResponse: boolean;
  /** Documents the person is asked to bring on joining, if the letter lists any. */
  bring?: string[];
  pdf: Buffer;
  fileName: string;
}

/** Sends an HR document as a PDF with a link to read (and accept) it. Throws if the mail server rejects it. */
export async function sendDocumentEmail(m: DocumentEmail): Promise<void> {
  const url = `${webBase()}/document/${m.token}`;
  const firstName = firstNameOf(m.name);
  const subject = `${m.title} from ${COMPANY} (${m.reference})`;
  const lead = m.needsResponse
    ? `Please find your ${m.title.toLowerCase()} attached. Read it, then accept or decline it using the button below.`
    : `Please find your ${m.title.toLowerCase()} attached. You can also open it using the button below.`;
  const bring = m.bring ?? [];
  const note = 'This link is personal to you, so please do not forward this email. If you were not expecting it, let us know.';

  const text = [`Hello ${firstName},`, '', lead, '', `Open your document: ${url}`, ...(bring.length ? ['', 'Please keep these ready to bring on your joining day:', ...bring.map((b) => `- ${b}`)] : []), '', note, '', `Need help? Write to ${HELP_EMAIL}.`, '', 'Regards,', COMPANY].join('\n');
  const html = renderShell({
    subject,
    preheader: lead,
    heading: m.title,
    introHtml: intro(firstName, esc(lead)) + (bring.length ? `<p style="margin:16px 0 6px;font-weight:600">Please keep these ready to bring on your joining day:</p><ul style="margin:0;padding-left:20px">${bring.map((b) => `<li style="margin:3px 0">${esc(b)}</li>`).join('')}</ul>` : ''),
    button: { label: m.needsResponse ? 'Read and respond' : 'Open document', url },
    noteHtml: esc(note),
  });

  await transport.sendMail({
    from: config.MAIL_FROM_DOCUMENTS,
    replyTo: config.MAIL_REPLY_TO,
    to: m.to,
    subject,
    text,
    html,
    attachments: [{ filename: m.fileName, content: m.pdf, contentType: 'application/pdf' }],
  });
}
