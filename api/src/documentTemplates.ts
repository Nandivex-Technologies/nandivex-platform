/* The HR documents the company sends. {{designation}} is the person's role; it is not asked for separately.
   The web app fills the {{placeholders}} from the form, and the sender can
   change the wording of each letter before it goes out. */

export interface Field {
  key: string;
  label: string;
  type: 'text' | 'date' | 'textarea' | 'select';
  default?: string;
  /** The choices of a 'select' field. */
  options?: string[];
  /** May be left empty; a line that holds only this value is then left out. */
  optional?: boolean;
}

export interface Template {
  kind: string;
  label: string;
  /** Short code used in the reference number. */
  code: string;
  title: string;
  /** Whether the person is asked to accept or decline. */
  needsResponse: boolean;
  fields: Field[];
  /** Documents the person may be asked to bring on joining. The sender picks which; {{documents}} in the body is where they go. */
  documents?: { key: string; label: string }[];
  body: string;
}

const UNPAID = 'There is no salary or stipend for the first two (2) months from your joining date, as set out in the company rules and terms. Compensation after this period will be as confirmed to you in writing.';

/** What the joiner may be asked to bring. The sender chooses which ones, if any. */
export const DOCUMENT_OPTIONS = [
  { key: 'identity', label: 'Government photo identity and address proof (for example, Aadhaar)' },
  { key: 'pan', label: 'PAN card' },
  { key: 'education', label: 'Educational certificates and mark sheets' },
  { key: 'previous', label: 'Relieving letter and recent salary slips from your previous employer, if any' },
  { key: 'photos', label: 'Two passport-size photographs' },
  { key: 'bank', label: 'Bank account details (a cancelled cheque or passbook copy)' },
];
export const DOCUMENTS_HEADING = 'Documents to bring on joining';

const location: Field = { key: 'location', label: 'Work location', type: 'select', default: 'Remote', options: ['Remote', 'Hybrid', 'On-site'] };

const reportingTo: Field = { key: 'reportingTo', label: 'Reporting to', type: 'text', default: 'Chandra Prakash Tiwari, Founder' };
const responsibilities: Field = { key: 'responsibilities', label: 'Responsibilities (one on each line, optional)', type: 'textarea', optional: true };
const address: Field = { key: 'address', label: 'Candidate address (optional)', type: 'textarea', optional: true };
const compensation: Field = { key: 'compensation', label: 'Compensation (add the CTC here if it is decided)', type: 'textarea', default: UNPAID };
const probation: Field = { key: 'probation', label: 'Probation period', type: 'text', default: '3 months' };
const noticePeriod: Field = { key: 'noticePeriod', label: 'Notice period', type: 'text', default: '30 days' };

/* The PDF draws three or more "Label: value" lines in a row as a table, a short line before text as a heading,
   and lines starting with "•" as a list. */
export const TEMPLATES: Template[] = [
  {
    kind: 'offer',
    label: 'Offer letter',
    code: 'OFR',
    title: 'Offer of Employment',
    needsResponse: true,
    fields: [
      reportingTo,
      { key: 'joiningDate', label: 'Joining date', type: 'date' },
      location,
      { key: 'validTill', label: 'Offer open till', type: 'date' },
      probation,
      noticePeriod,
      compensation,
      responsibilities,
      address,
    ],
    documents: DOCUMENT_OPTIONS,
    body: `To,
{{name}}
{{address}}

Subject: Offer of Employment – {{designation}}

Dear {{name}},

Congratulations! We are delighted to offer you the position of {{designation}} at NandiVex Technologies. We were glad to get to know you, and we are confident that you will make a strong contribution to what we are building.

Key terms of your offer
Role: {{designation}}
Reporting to: {{reportingTo}}
Work location: {{location}}
Joining date: {{joiningDate}}
Compensation: {{compensation}}
Probation: {{probation}}
Notice period: {{noticePeriod}}

{{responsibilities}}

Terms and conditions
• Confidentiality: keep all company, client and user information confidential, during and after your time with us, and share it only with written permission.
• Ownership of work: code, designs, documents, inventions and other work you create for the company belong to NandiVex Technologies.
• Conduct: behave professionally and respectfully. Harassment, discrimination or dishonesty will not be accepted.
• Hours and availability: be available during the working hours agreed with your reporting manager, join scheduled meetings and keep your work updated, including when working remotely.
• Systems and data security: use company accounts, devices and data only for company work, protect your passwords and report any suspected breach at once.
• No conflicting work: do not take up other employment, freelance or competing work without written permission.
• Probation: you will be on probation for {{probation}}. Confirmation is given in writing after a review, and the company may extend the period in writing.
• Compensation: your pay, including any initial unpaid period, is as stated in the key terms above.
• Notice and handover: either side may end the employment with {{noticePeriod}} written notice. On leaving, hand over your work and return all company property and access.
• Misconduct: the company may end the employment without notice for misconduct or a serious breach of these terms.
• Policies: follow the company's rules and policies as updated from time to time.

{{documents}}

Acceptance of this offer
This offer is open till {{validTill}} and lapses if it is not accepted by then. To accept, please read this letter on the NandiVex portal or through the link in the email that carried it, agree to the terms and conditions, and choose Accept. The offer is subject to verification of the information and documents you provide.

We look forward to welcoming you to the team.`,
  },
  {
    kind: 'appointment',
    label: 'Appointment letter',
    code: 'APT',
    title: 'Letter of Appointment',
    needsResponse: true,
    fields: [
      reportingTo,
      { key: 'joiningDate', label: 'Date of joining', type: 'date' },
      location,
      probation,
      noticePeriod,
      compensation,
      responsibilities,
      address,
    ],
    body: `To,
{{name}}
{{address}}

Subject: Letter of Appointment – {{designation}}

Dear {{name}},

We are pleased to appoint you as {{designation}} at NandiVex Technologies with effect from {{joiningDate}}, on the terms set out below.

Key terms of your appointment
Role: {{designation}}
Reporting to: {{reportingTo}}
Work location: {{location}}
Date of joining: {{joiningDate}}
Compensation: {{compensation}}
Probation: {{probation}}
Notice period: {{noticePeriod}}

Duties
You will carry out the work assigned to you with care, honesty and professionalism, and report to {{reportingTo}}, or to any other person the company names.

{{responsibilities}}

Place of work
Your work location is {{location}}. The company may change it when the work requires.

Terms and conditions
• Confidentiality: keep all company, client and user information confidential, during and after your time with us, and share it only with written permission.
• Ownership of work: code, designs, documents, inventions and other work you create for the company belong to NandiVex Technologies.
• Conduct: behave professionally and respectfully. Harassment, discrimination or dishonesty will not be accepted.
• Hours and availability: be available during the working hours agreed with your reporting manager, join scheduled meetings and keep your work updated, including when working remotely.
• Systems and data security: use company accounts, devices and data only for company work, protect your passwords and report any suspected breach at once.
• No conflicting work: do not take up other employment, freelance or competing work without written permission.
• Probation: you will be on probation for {{probation}}. Confirmation is given in writing after a review, and the company may extend the period in writing.
• Compensation: your pay, including any initial unpaid period, is as stated in the key terms above.
• Notice and handover: either side may end the employment with {{noticePeriod}} written notice. On leaving, hand over your work and return all company property and access.
• Misconduct: the company may end the employment without notice for misconduct or a serious breach of these terms.
• Policies: follow the company's rules and policies as updated from time to time.

General
This appointment is based on the information and documents you have provided, and is governed by the laws of India.

Acceptance
Please accept this letter on the NandiVex portal, or through the link in the email that carried it. Accepting it confirms that you agree to the terms and conditions above.

We are glad to have you with us and wish you a long and rewarding journey at NandiVex.`,
  },
];

/** The rules in a letter: the lines under "Terms and conditions", up to the next blank line. Accepting the letter
 *  means agreeing to exactly this text. */
export function termsOf(body: string) {
  const lines = body.replace(/\r/g, '').split('\n');
  const start = lines.findIndex((l) => l.trim().toLowerCase() === 'terms and conditions');
  if (start < 0) return '';
  const end = lines.findIndex((l, i) => i > start && !l.trim());
  const rules = lines.slice(start + 1, end < 0 ? undefined : end).join('\n').trim();
  return rules.includes('•') ? rules : '';
}

/** The documents a letter asks the person to bring: the "•" lines under the "Documents to bring on joining" heading. */
export function documentsOf(body: string) {
  const lines = body.replace(/\r/g, '').split('\n');
  const start = lines.findIndex((l) => l.trim().toLowerCase() === DOCUMENTS_HEADING.toLowerCase());
  if (start < 0) return [] as string[];
  const end = lines.findIndex((l, i) => i > start && !l.trim());
  return lines.slice(start + 1, end < 0 ? undefined : end).map((l) => l.trim()).filter((l) => l.startsWith('•')).map((l) => l.slice(1).trim());
}

/** The built-in terms and conditions, used until the company saves its own in the settings. */
export const DEFAULT_TERMS = termsOf(TEMPLATES[0].body);

/** The letter with its terms and conditions (the lines under that heading) swapped for these. */
export function withTerms(body: string, terms: string) {
  const lines = body.split('\n');
  const start = lines.findIndex((l) => l.trim().toLowerCase() === 'terms and conditions');
  if (start < 0) return body;
  const end = lines.findIndex((l, i) => i > start && !l.trim());
  return [...lines.slice(0, start + 1), terms, ...(end < 0 ? [] : lines.slice(end))].join('\n');
}

export const templateOf = (kind: string) => TEMPLATES.find((t) => t.kind === kind);
