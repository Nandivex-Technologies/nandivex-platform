import assert from 'node:assert/strict';
import { test } from 'node:test';
import { roomOpen } from './meetingRules';

const start = new Date('2026-12-14T10:00:00Z');
const at = (iso: string) => roomOpen(start, 30, new Date(iso));

test('the room opens 15 minutes early and stays open 2 hours past the end', () => {
  assert.equal(at('2026-12-14T09:44:59Z'), false);
  assert.equal(at('2026-12-14T09:45:00Z'), true);
  assert.equal(at('2026-12-14T12:30:00Z'), true);
  assert.equal(at('2026-12-14T12:30:01Z'), false);
});
