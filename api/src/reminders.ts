import { prisma } from './db';
import { roomsOn } from './meetingRoom';
import { notify } from './notify';
import { taskCode } from './taskCode';
import { dueReminders, MEETING_LEAD_MS } from './reminderRules';

/* Standup, meeting and task-due reminders. Each one is claimed in ReminderSent before it is sent,
   so it goes out once, even across restarts or more than one API instance. */

/** True the first time this key is claimed. */
const claim = async (key: string) => (await prisma.reminderSent.createMany({ data: [{ key }], skipDuplicates: true })).count > 0;

async function remindStandup(day: string) {
  if (!(await claim(`standup:${day}`))) return;
  const people = await prisma.user.findMany({
    where: { status: 'ACTIVE', NOT: { role: { equals: 'Founder', mode: 'insensitive' } }, dailyUpdates: { none: { date: new Date(`${day}T00:00:00Z`) } } },
    select: { id: true },
  });
  await notify(people.map((p) => p.id), { type: 'standup_reminder', title: "Write today's standup", body: 'You have not written it yet.', link: '/standup/write' });
}

async function remindTasks(day: string) {
  if (!(await claim(`tasks:${day}`))) return;
  const tasks = await prisma.task.findMany({
    where: { dueDate: new Date(`${day}T00:00:00Z`), scheduledAt: null, status: { in: ['PENDING', 'REJECTED'] } },
    select: { id: true, number: true, title: true, assigneeId: true },
  });
  for (const t of tasks) await notify([t.assigneeId], { type: 'task_due', title: 'A task is due today', body: `${taskCode(t.number)} · ${t.title}`, link: `/tasks/${t.id}` });
}

async function remindMeetings(now: Date) {
  const soon = await prisma.meeting.findMany({
    where: { status: 'approved', startsAt: { gt: now, lte: new Date(now.getTime() + MEETING_LEAD_MS) } },
    include: { attendees: { select: { userId: true } } },
  });
  for (const m of soon) {
    // The time is part of the key: a meeting that is moved reminds again.
    if (!(await claim(`meeting:${m.id}:${m.startsAt.toISOString()}`))) continue;
    const minutes = Math.max(1, Math.round((m.startsAt.getTime() - now.getTime()) / 60_000));
    await notify(m.attendees.map((a) => a.userId), { type: 'meeting_reminder', title: `Meeting in ${minutes} min`, body: m.title, link: roomsOn && !m.link ? `/meetings/${m.id}/room` : '/meetings' });
  }
}

export async function sendReminders(now = new Date()) {
  const due = dueReminders(now);
  if (due.standup) await remindStandup(due.day);
  if (due.tasks) await remindTasks(due.day);
  await remindMeetings(now);
}
