/* When the daily reminders are due, in India time. */
export const STANDUP_FROM = 18; // 6 PM, Monday to Saturday
export const STANDUP_UNTIL = 22; // a server started late at night does not send it
export const TASK_DUE_FROM = 9;
export const TASK_DUE_UNTIL = 18;
export const MEETING_LEAD_MS = 10 * 60 * 1000;

export function dueReminders(now: Date) {
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  const hour = ist.getUTCHours();
  return {
    day: ist.toISOString().slice(0, 10),
    standup: ist.getUTCDay() !== 0 && hour >= STANDUP_FROM && hour < STANDUP_UNTIL,
    tasks: hour >= TASK_DUE_FROM && hour < TASK_DUE_UNTIL,
  };
}
