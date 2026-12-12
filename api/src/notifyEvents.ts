import { prisma } from './db';

export type Audience = 'managers' | 'employees';

/** Every notification an admin may switch off. Password and security notices are not listed: they always go out. */
export const NOTIFY_EVENTS: { type: string; audience: Audience; label: string; hint: string }[] = [
  { type: 'task_submitted', audience: 'managers', label: 'Task proof handed in', hint: 'An employee submits proof for a task.' },
  { type: 'task_reply', audience: 'managers', label: 'Task comment', hint: 'Someone comments on a task you gave.' },
  { type: 'issue_new', audience: 'managers', label: 'Issue raised', hint: 'Someone raises a new issue.' },
  { type: 'suggestion_new', audience: 'employees', label: 'Suggestion to answer', hint: 'Someone shares an idea for an area they look after.' },
  { type: 'suggestion_accepted', audience: 'employees', label: 'Suggestion accepted', hint: 'Their idea is accepted.' },
  { type: 'shared_file_added', audience: 'managers', label: 'Shared file added', hint: 'Someone adds a file to Shared storage.' },
  { type: 'shared_file_replaced', audience: 'managers', label: 'Shared file replaced', hint: 'Someone replaces a file in Shared storage.' },
  { type: 'contact_message', audience: 'managers', label: 'Website message', hint: 'Someone writes through the contact form.' },
  { type: 'document_response', audience: 'managers', label: 'Document answered', hint: 'Someone accepts or declines a document sent to them.' },
  { type: 'document_received', audience: 'employees', label: 'Document received', hint: 'A letter or agreement is sent to them.' },
  { type: 'bug_report', audience: 'managers', label: 'App bug report', hint: 'Someone reports a bug from inside an app.' },
  { type: 'product_purchase', audience: 'managers', label: 'App bought', hint: 'Someone pays for Nandi or Vasuki.' },
  { type: 'product_trial', audience: 'managers', label: 'Free trial started', hint: 'Someone starts a free trial of Nandi or Vasuki.' },
  { type: 'employee_added', audience: 'managers', label: 'Employee added', hint: 'A new person is added to the team.' },
  { type: 'employee_removed', audience: 'managers', label: 'Employee removed', hint: 'A person is removed from the team.' },
  { type: 'first_signin', audience: 'managers', label: 'First sign-in', hint: 'A new employee signs in for the first time.' },
  { type: 'announcement', audience: 'employees', label: 'Announcement', hint: 'A new notice is posted for the team.' },
  { type: 'meeting', audience: 'employees', label: 'Meeting', hint: 'A meeting they are in is scheduled, moved or cancelled.' },
  { type: 'standup_reminder', audience: 'employees', label: 'Standup reminder', hint: 'At 6 PM, Monday to Saturday, if they have not written it.' },
  { type: 'meeting_reminder', audience: 'employees', label: 'Meeting reminder', hint: '10 minutes before a meeting they are in.' },
  { type: 'task_due', audience: 'employees', label: 'Task due today', hint: 'At 9 AM on the day a task is due.' },
  { type: 'task_comment', audience: 'employees', label: 'Task comment', hint: 'Someone comments on their task.' },
  { type: 'issue_open', audience: 'employees', label: 'New issue to fix', hint: 'An issue is raised in an area they look after.' },
  { type: 'issue_comment', audience: 'employees', label: 'Issue comment', hint: 'Someone comments on an issue they are part of.' },
  { type: 'issue_edited', audience: 'employees', label: 'Issue edited', hint: 'Someone changes an issue they raised.' },
  { type: 'issue_withdrawn', audience: 'employees', label: 'Issue fix taken back', hint: 'A fix for an issue they raised is withdrawn.' },
  { type: 'issue_fixed', audience: 'employees', label: 'Issue fix to check', hint: 'Someone fixes an issue they raised.' },
  { type: 'issue_sent_back', audience: 'employees', label: 'Issue fix sent back', hint: 'Their fix did not solve it.' },
  { type: 'issue_closed', audience: 'employees', label: 'Issue fix approved', hint: 'Their fix is accepted and the issue closes.' },
  { type: 'task_assigned', audience: 'employees', label: 'Task assigned', hint: 'A task is given to them.' },
  { type: 'task_approved', audience: 'employees', label: 'Task approved', hint: 'Their proof is accepted.' },
  { type: 'task_rejected', audience: 'employees', label: 'Task needs more proof', hint: 'Their proof is sent back.' },
];

const KNOWN = new Set(NOTIFY_EVENTS.map((e) => e.type));
let cache: { at: number; muted: Set<string> } | null = null;
const TTL_MS = 30_000;

/** The notification types that are switched off. Cached briefly so each notification is not a query. */
export async function mutedTypes(): Promise<Set<string>> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.muted;
  const row = await prisma.notificationSettings.findUnique({ where: { id: 1 } });
  cache = { at: Date.now(), muted: new Set(row?.muted ?? []) };
  return cache.muted;
}

export async function getMuted(): Promise<string[]> {
  return [...(await mutedTypes())].filter((t) => KNOWN.has(t));
}

export async function saveMuted(muted: string[]): Promise<string[]> {
  const clean = [...new Set(muted.filter((t) => KNOWN.has(t)))];
  await prisma.notificationSettings.upsert({ where: { id: 1 }, create: { id: 1, muted: clean }, update: { muted: clean } });
  cache = { at: Date.now(), muted: new Set(clean) };
  return clean;
}
