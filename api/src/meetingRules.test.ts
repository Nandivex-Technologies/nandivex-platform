import { isMeetingApprover } from './roles';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { entryDenied, meetingVisibility, attendance, pollView, roomOpen } from './meetingRules';

const start = new Date('2026-12-14T10:00:00Z');
const at = (iso: string) => roomOpen(start, 30, new Date(iso));

test('the room opens 15 minutes early and stays open 2 hours past the end', () => {
  assert.equal(at('2026-12-14T09:44:59Z'), false);
  assert.equal(at('2026-12-14T09:45:00Z'), true);
  assert.equal(at('2026-12-14T12:30:00Z'), true);
  assert.equal(at('2026-12-14T12:30:01Z'), false);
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

test('removal overrides prior visits and lock state until the person is invited back', () => {
  for (const locked of [true, false]) {
    const room = { locked, removedIds: ['me'], visits: [{ userId: 'me' }] };
    assert.match(entryDenied(room, 'me', false)!, /removed/);
    assert.match(entryDenied(room, 'me', true)!, /removed/);
    assert.equal(entryDenied({ ...room, removedIds: [] }, 'me', false), null);
    assert.equal(Boolean(entryDenied(room, 'first-time', false)), locked);
  }
});
