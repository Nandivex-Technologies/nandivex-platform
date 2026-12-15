/** The ID people use for a task, e.g. TASK-0007. The UUID stays the key behind the scenes. */
export const taskCode = (number: number) => `TASK-${String(number).padStart(4, '0')}`;

/** "TASK-0007", "task 7", "#7" or just "7" give 7; anything else gives null. */
export const parseTaskNumber = (q: string): number | null => {
  const m = /^(?:task[\s-]*|#)?(\d{1,9})$/i.exec(q.trim());
  return m ? Number(m[1]) : null;
};
