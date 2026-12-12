import { isMeetingApprover } from './roles';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attendance, roomOpen } from './meetingRules';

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
  const report = attendance([visit('a', 12, 30), visit('a', 0, 10), visit('b', 5, null)], [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }], t(30));
  const [a, b] = report.people;
  assert.deepEqual([a.joins, a.left, a.seconds, a.firstJoinedAt], [2, 1, 28 * 60, t(0).toISOString()]);
  assert.deepEqual([b.joins, b.left, b.seconds], [1, 0, 25 * 60]);
  assert.deepEqual(report.missing, [{ id: 'c', name: 'C' }]);
});
