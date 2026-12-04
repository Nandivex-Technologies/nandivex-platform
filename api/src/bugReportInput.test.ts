import assert from 'node:assert/strict';
import test from 'node:test';
import { bugReportInput } from './bugReportInput';

const good = { title: 'Mic stops', details: 'The mic stops after one question.', email: ' Person@Example.com ' };

test('a short form is enough, and the email is tidied', () => {
  const parsed = bugReportInput.parse(good);
  assert.equal(parsed.email, 'person@example.com');
  assert.equal(parsed.activationCode, '');
});

test('refuses a report without a usable summary, details or email', () => {
  assert.equal(bugReportInput.safeParse({ ...good, title: 'x' }).success, false);
  assert.equal(bugReportInput.safeParse({ ...good, details: 'short' }).success, false);
  assert.equal(bugReportInput.safeParse({ ...good, email: 'not-an-email' }).success, false);
});

test('refuses oversized text', () => {
  assert.equal(bugReportInput.safeParse({ ...good, details: 'a'.repeat(4001) }).success, false);
});
