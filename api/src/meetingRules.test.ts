import { isMeetingApprover } from './roles';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { entryDenied, meetingVisibility, attendance, pollView, meetingEnded, meetingStarted, ROOM_OPENS_MS } from './meetingRules';

const start = new Date('2026-12-14T10:00:00Z');
const meeting = { startsAt: start, status: 'approved', link: null, minutes: 30, endedAt: null };

test('normal and early admission retain their opening times', () => {
  const early = new Date(start.getTime() - ROOM_OPENS_MS);
  assert.match(entryDenied(meeting, true, early, early.getTime() - 1)!, /join at/);
  assert.equal(entryDenied(meeting, true, early, early.getTime()), null);
  assert.match(entryDenied(meeting, true, start, start.getTime() - 1)!, /join at/);
  assert.equal(entryDenied(meeting, true, start, start.getTime()), null);
});

test('founders, co-founders and admins need no approval for a meeting', () => {
  for (const role of ['Founder', 'Co-Founder', 'admin']) assert.equal(isMeetingApprover(role), true, role);
  assert.equal(isMeetingApprover('Developer'), false);
});

test('attendance counts joins and walk-outs, not the end of the meeting, and names who never came', () => {
  const t = (m: number) => new Date(Date.UTC(2026, 0, 1, 10, m));
  const visit = (userId: string, from: number, to: number | null) => ({ userId, name: userId, joinedAt: t(from), leftAt: to === null ? null : t(to) });
  const report = attendance([visit('a', 12, 30), visit('a', 0, 10), visit('b', 5, null)], [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }], t(0), t(30));
  const [a, b] = report.people;
  assert.deepEqual([a.joins, a.left, a.seconds, a.firstJoinedAt], [2, 1, 28 * 60, t(0).toISOString()]);
  assert.deepEqual([b.joins, b.left, b.seconds], [1, 0, 25 * 60]);
  assert.deepEqual(report.missing, [{ id: 'c', name: 'C' }]);
});

test('a refresh within a minute is not counted as leaving, and lateness is from the start time', () => {
  const t = (s: number) => new Date(Date.UTC(2026, 0, 1, 10, 0, s));
  const visit = (from: number, to: number) => ({ userId: 'a', name: 'a', joinedAt: t(from), leftAt: t(to) });
  const [a] = attendance([visit(600, 900), visit(930, 1200)], [], t(0), t(1200)).people;
  assert.deepEqual([a.joins, a.left, a.seconds, a.lateMinutes], [1, 0, 600, 10]);
});

test('a poll counts the answers and shows a person only their own choice', () => {
  const poll = { id: 'p', question: 'Friday?', options: ['Yes', 'No'], createdName: 'A', createdAt: start, closedAt: null, votes: [{ userId: 'u1', option: 1 }, { userId: 'u2', option: 1 }] };
  const seen = pollView(poll, 'u1', false);
  assert.deepEqual(seen.options, [{ text: 'Yes', votes: 0 }, { text: 'No', votes: 2 }]);
  assert.equal(seen.total, 2);
  assert.equal(seen.mine, 1);
  assert.equal(seen.open, true);
  assert.equal(pollView(poll, 'u3', false).mine, null);
  assert.equal(pollView(poll, 'u1', true).open, false);
  assert.equal(pollView({ ...poll, closedAt: start }, 'u1', false).open, false);
});

test('approved meetings require an invitation except for organisers and reviewers', () => {
  assert.deepEqual(meetingVisibility({ id: 'me', role: 'Employee' }), {
    OR: [{ createdById: 'me' }, { status: 'approved', attendees: { some: { userId: 'me' } } }],
  });
  assert.deepEqual(meetingVisibility({ id: 'manager', role: 'Admin' }), {});
});

test('only invitees and validated guests can return until the host ends the meeting', () => {
  const later = start.getTime() + 48 * 3600_000;
  const empty = { ...meeting, removedIds: ['me'], locked: true, visits: [] };
  assert.equal(meetingEnded(empty, later), false);
  assert.equal(entryDenied(empty, true, start, later), null);
  assert.match(entryDenied(empty, false, start, later)!, /not invited/);
  assert.match(entryDenied({ ...empty, status: 'pending' }, true, start, later)!, /not approved/);
  const ended = { ...empty, endedAt: new Date(later) };
  assert.equal(meetingEnded(ended, later), true);
  assert.match(entryDenied(ended, true, start, later)!, /ended/);
  assert.equal(meetingEnded({ ...meeting, link: 'https://example.org' }, later), true);
});

test('an approved meeting cannot be edited once its time comes', () => {
  const at = start.getTime();
  assert.equal(meetingStarted(meeting, at - 1), false);
  assert.equal(meetingStarted(meeting, at), true);
  // One still waiting for approval can be given a new time.
  assert.equal(meetingStarted({ ...meeting, status: 'pending' }, at + 1), false);
});
