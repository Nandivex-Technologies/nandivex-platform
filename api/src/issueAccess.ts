import type { Issue, Prisma } from '@prisma/client';
import { prisma } from './db';
import { isManagerRole } from './roles';

/* Who an issue belongs to. The managers decide who looks after each area; only those people get and fix its issues.
   Managers see every issue, and fix one only when its area has nobody (or only the person who raised it). */
type Me = { id: string; role: string };
export type Handler = { id: string; name: string };
export type Handlers = Map<string, Handler[]>;

/** Issues are never assigned to the Super Admin, even if an older setting names them. */
export const notSuperAdmin = { NOT: { role: { equals: 'Founder', mode: 'insensitive' as const } } };

export async function loadHandlers(): Promise<Handlers> {
  const areas = await prisma.issueArea.findMany({ select: { name: true, handlers: { where: notSuperAdmin, select: { id: true, name: true }, orderBy: { name: 'asc' } } } });
  return new Map(areas.map((a) => [a.name, a.handlers]));
}

/** The people who can fix this issue by being named for its area. */
export const handlersOf = (issue: Pick<Issue, 'area' | 'reporterId'>, map: Handlers) =>
  (map.get(issue.area) ?? []).filter((h) => h.id !== issue.reporterId);

export function canFix(issue: Pick<Issue, 'area' | 'reporterId'>, me: Me, map: Handlers) {
  if (issue.reporterId === me.id) return false;
  const named = handlersOf(issue, map);
  return named.length ? named.some((h) => h.id === me.id) : isManagerRole(me.role);
}

/** The issues this person may see: managers all; others the ones they raised, fixed, or look after. */
export function visibleIssues(me: Me, map: Handlers): Prisma.IssueWhereInput {
  if (isManagerRole(me.role)) return {};
  const areas = [...map].filter(([, people]) => people.some((p) => p.id === me.id)).map(([name]) => name);
  return { OR: [{ reporterId: me.id }, { fixerId: me.id }, { area: { in: areas } }] };
}
