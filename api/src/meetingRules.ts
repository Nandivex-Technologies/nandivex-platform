// When the portal's own meeting room is open. People may arrive a little early, and meetings often run over.
export const ROOM_OPENS_MS = 15 * 60 * 1000;
export const ROOM_OVERRUN_MS = 2 * 3600 * 1000;

export function roomOpen(startsAt: Date, minutes: number, now = new Date()) {
  const t = now.getTime();
  return t >= startsAt.getTime() - ROOM_OPENS_MS && t <= startsAt.getTime() + minutes * 60_000 + ROOM_OVERRUN_MS;
}

export type Visit = { userId: string; name: string; joinedAt: Date; leftAt: Date | null };
type Invited = { id: string; name: string };
// Everyone still inside when the meeting ends is closed at that moment; that is not walking out.
const AT_END_MS = 5000;

/** Who came, when, how often they left and for how long they stayed; and who was invited but never came. */
export function attendance(visits: Visit[], invited: Invited[], endedAt: Date | null, now = new Date()) {
  const people = new Map<string, Visit[]>();
  for (const v of [...visits].sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime())) people.set(v.userId, [...(people.get(v.userId) ?? []), v]);
  return {
    people: [...people].map(([id, own]) => {
      const stillIn = own.some((v) => !v.leftAt) && !endedAt;
      const walkedOut = own.filter((v) => v.leftAt && (!endedAt || v.leftAt.getTime() < endedAt.getTime() - AT_END_MS));
      const lastLeft = stillIn ? null : new Date(Math.max(...own.map((v) => (v.leftAt ?? endedAt ?? now).getTime())));
      return {
        id,
        name: own[own.length - 1].name,
        joins: own.length,
        left: walkedOut.length,
        firstJoinedAt: own[0].joinedAt.toISOString(),
        lastLeftAt: lastLeft?.toISOString() ?? null,
        seconds: Math.round(own.reduce((sum, v) => sum + Math.max(0, (v.leftAt ?? endedAt ?? now).getTime() - v.joinedAt.getTime()), 0) / 1000),
        visits: own.map((v) => ({ joinedAt: v.joinedAt.toISOString(), leftAt: (v.leftAt ?? endedAt)?.toISOString() ?? null })),
      };
    }),
    missing: invited.filter((p) => !people.has(p.id)).map((p) => ({ id: p.id, name: p.name })),
  };
}
