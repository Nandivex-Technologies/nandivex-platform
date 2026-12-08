import { Router } from 'express';
import { requireAuth, requireManager } from '../auth';
import { prisma } from '../db';
import { canHaveTasks } from '../roles';

/* How the team is doing on tasks, one row per person. */
export const reportsRouter = Router();
reportsRouter.use(requireAuth, requireManager);

// Due dates are whole days in India.
const istDay = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);

reportsRouter.get('/tasks', async (req, res) => {
  const days = Number(req.query.days) || 0;
  const since = days > 0 ? new Date(Date.now() - Math.min(days, 3650) * 86_400_000) : null;
  const [users, tasks] = await Promise.all([
    prisma.user.findMany({ select: { id: true, name: true, role: true }, orderBy: { name: 'asc' } }),
    prisma.task.findMany({
      where: { scheduledAt: null, ...(since ? { createdAt: { gte: since } } : {}) },
      select: { assigneeId: true, status: true, dueDate: true, submissions: { select: { submittedAt: true, decision: true }, orderBy: { attempt: 'asc' } } },
    }),
  ]);
  const today = istDay(new Date());
  const people = users.filter((u) => canHaveTasks(u.role)).map((u) => {
    const row = { id: u.id, name: u.name, role: u.role, total: 0, open: 0, review: 0, approved: 0, onTime: 0, late: 0, overdue: 0, sentBack: 0 };
    for (const t of tasks) {
      if (t.assigneeId !== u.id) continue;
      row.total += 1;
      row.sentBack += t.submissions.filter((s) => s.decision === 'REJECTED').length;
      const due = t.dueDate?.toISOString().slice(0, 10);
      if (t.status === 'APPROVED') {
        row.approved += 1;
        const handedIn = t.submissions.at(-1)?.submittedAt;
        if (due && handedIn && istDay(handedIn) > due) row.late += 1;
        else row.onTime += 1;
      } else if (t.status === 'SUBMITTED') {
        row.review += 1;
      } else {
        row.open += 1;
        if (due && due < today) row.overdue += 1;
      }
    }
    return row;
  });
  res.json({ people });
});
