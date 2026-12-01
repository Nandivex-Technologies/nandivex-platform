/** The last 10 digits of a phone number, so +91, spaces and dashes do not let the same number through twice. */
export const phoneKey = (phone: string | null | undefined) => (phone ?? '').replace(/\D/g, '').slice(-10);

/** One mailbox however it is typed: "+tag" parts are ignored, and so are the dots in Gmail addresses. */
export function emailKey(email: string) {
  const [local = '', rawDomain = ''] = email.trim().toLowerCase().split('@');
  const domain = rawDomain === 'googlemail.com' ? 'gmail.com' : rawDomain;
  const base = local.split('+')[0];
  return `${domain === 'gmail.com' ? base.replace(/\./g, '') : base}@${domain}`;
}
