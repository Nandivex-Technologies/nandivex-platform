import type { Prisma } from '@prisma/client';
import { isMeetingApprover } from './roles';

export function meetingVisibility(me: { id: string; role: string }): Prisma.MeetingWhereInput {
  if (isMeetingApprover(me.role)) return {};
  return { OR: [
    { createdById: me.id },
    { status: 'approved', attendees: { some: { userId: me.id } } },
  ] };
}

export const ROOM_OPENS_MS = 15 * 60 * 1000;

type MeetingState = { status: string; endedAt: Date | null; startsAt: Date; link: string | null };

// The caller verifies the guest key or checks membership in the invitation list.
export function entryDenied(m: MeetingState, invited: boolean, opensAt: Date, now = Date.now()) {
  if (m.status !== 'approved') return 'This meeting is not approved yet.';
  if (!invited) return 'You are not invited to this meeting.';
  if (m.endedAt) return 'This meeting has ended.';
  if (now < opensAt.getTime()) {
    const time = opensAt.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }).toUpperCase();
    return 'You can join at ' + time + ' IST.';
  }
  return null;
}

export function meetingEnded(m: MeetingState & { minutes: number }, now = Date.now()) {
  if (m.endedAt) return true;
  if (!m.link && m.status === 'approved') return false;
  return m.startsAt.getTime() + m.minutes * 60_000 < now;
}

/** An approved meeting whose time has come can no longer be edited. It can still be cancelled. */
export function meetingStarted(m: MeetingState, now = Date.now()) {
  return m.status === 'approved' && m.startsAt.getTime() <= now;
}

export type Visit = { userId: string; name: string; joinedAt: Date; leftAt: Date | null };
type Invited = { id: string; name: string };
// Everyone still inside when the meeting ends is closed at that moment; that is not walking out.
const AT_END_MS = 5000;
const REJOIN_MS = 60_000;

/** Who came, when, how often they left and for how long they stayed; and who was invited but never came. */
export function attendance(visits: Visit[], invited: Invited[], startsAt: Date, endedAt: Date | null, now = new Date()) {
  const people = new Map<string, Visit[]>();
  for (const v of [...visits].sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime())) {
    const own = people.get(v.userId) ?? [];
    const last = own[own.length - 1];
    // Back within a minute is a refresh or a dropped line, not leaving: it stays one visit.
    if (last && (!last.leftAt || v.joinedAt.getTime() - last.leftAt.getTime() <= REJOIN_MS)) {
      last.leftAt = !v.leftAt ? null : !last.leftAt || v.leftAt > last.leftAt ? v.leftAt : last.leftAt;
    } else own.push({ ...v });
    people.set(v.userId, own);
  }
  return {
    people: [...people].map(([id, own]) => {
      const stillIn = own.some((v) => !v.leftAt) && !endedAt;
      const walkedOut = own.filter((v) => v.leftAt && (!endedAt || v.leftAt.getTime() < endedAt.getTime() - AT_END_MS));
      const lastLeft = stillIn ? null : new Date(Math.max(...own.map((v) => (v.leftAt ?? endedAt ?? now).getTime())));
      return {
        id,
        name: own[own.length - 1].name,
        joins: own.length,
        lateMinutes: Math.max(0, Math.floor((own[0].joinedAt.getTime() - startsAt.getTime()) / 60_000)),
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

type Poll = { id: string; question: string; options: string[]; createdName: string; createdAt: Date; closedAt: Date | null; votes: { userId: string; option: number }[] };

/** A poll as one person sees it: how many chose each answer and which one was theirs. Who chose what is not told. */
export function pollView(poll: Poll, meId: string, meetingEnded: boolean) {
  return {
    id: poll.id, question: poll.question, by: poll.createdName, askedAt: poll.createdAt.toISOString(),
    open: !poll.closedAt && !meetingEnded,
    options: poll.options.map((text, i) => ({ text, votes: poll.votes.filter((v) => v.option === i).length })),
    total: poll.votes.length,
    mine: poll.votes.find((v) => v.userId === meId)?.option ?? null,
  };
}
