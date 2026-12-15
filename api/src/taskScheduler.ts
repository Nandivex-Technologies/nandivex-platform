import { prisma } from './db';
import { sendPush } from './push';
import { sendReminders } from './reminders';
import { taskCode } from './taskCode';

export function taskAssignmentNotification(task: { id: string; number: number; title: string }) {
  return { type: 'task_assigned', title: 'New task for you', body: `${taskCode(task.number)} · ${task.title}`, link: `/tasks/${task.id}` };
}

// The transition and notification commit together, including when multiple API instances poll.
export async function releaseDueTasks(now = new Date()) {
  return prisma.$transaction(async (db) => {
    const due = await db.$queryRaw<{ id: string; number: number; title: string; assigneeId: string; createdById: string | null; updatedAt: Date }[]>`
      SELECT "id", "number", "title", "assigneeId", "createdById", "updatedAt"
      FROM "Task"
      WHERE "scheduleReady" = true AND "scheduledAt" <= CAST(${now.toISOString()} AS timestamp)
      ORDER BY "scheduledAt", "id"
      LIMIT 50
      FOR UPDATE SKIP LOCKED
    `;
    for (const task of due) {
      await db.task.update({
        where: { id: task.id },
        data: { scheduledAt: null, assignedAt: now, updatedAt: new Date(Math.max(now.getTime(), task.updatedAt.getTime() + 1)) },
      });
    }
    const notifications = due.filter((task) => task.assigneeId !== task.createdById);
    if (notifications.length) {
      await db.notification.createMany({
        data: notifications.map((task) => ({ userId: task.assigneeId, ...taskAssignmentNotification(task) })),
      });
    }
    return { count: due.length, notifications };
  }, { timeout: 15_000 }).then(({ count, notifications }) => {
    // Phone alerts go out only after the transaction has committed.
    for (const task of notifications) void sendPush([task.assigneeId], taskAssignmentNotification(task));
    return count;
  });
}

export function startTaskScheduler() {
  let running: Promise<void> | undefined;
  function tick() {
    if (running) return;
    running = releaseDueTasks().then(() => {}).catch((err) => {
      console.error('Could not release scheduled tasks', err);
    }).then(() => sendReminders()).catch((err) => {
      console.error('Could not send reminders', err);
    }).finally(() => { running = undefined; });
  }
  const timer = setInterval(tick, 10_000).unref();
  tick();
  return () => {
    clearInterval(timer);
    return running;
  };
}
