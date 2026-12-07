import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dueReminders } from './reminderRules';

const at = (ist: string) => dueReminders(new Date(`${ist}+05:30`));

test('standup reminder runs from 6 PM on working days only', () => {
  assert.equal(at('2026-12-07T17:59:00').standup, false);
  assert.equal(at('2026-12-07T18:00:00').standup, true);
  assert.equal(at('2026-12-07T22:00:00').standup, false);
  assert.equal(at('2026-12-06T18:00:00').standup, false); // Sunday
});

test('task reminder runs from 9 AM, on the India date', () => {
  assert.equal(at('2026-12-07T08:59:00').tasks, false);
  assert.equal(at('2026-12-07T09:00:00').tasks, true);
  assert.equal(at('2026-12-07T00:30:00').day, '2026-12-07');
});
