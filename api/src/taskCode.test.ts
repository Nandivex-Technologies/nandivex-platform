import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseTaskNumber, taskCode } from './taskCode';

test('task codes are padded to four digits', () => {
  assert.equal(taskCode(1), 'TASK-0001');
  assert.equal(taskCode(42), 'TASK-0042');
  assert.equal(taskCode(12345), 'TASK-12345');
});

test('a task number is read from the code or a short form', () => {
  assert.equal(parseTaskNumber('TASK-0007'), 7);
  assert.equal(parseTaskNumber('task 7'), 7);
  assert.equal(parseTaskNumber('  Task-12 '), 12);
  assert.equal(parseTaskNumber('#9'), 9);
  assert.equal(parseTaskNumber('7'), 7);
  assert.equal(parseTaskNumber(' 0012 '), 12);
  assert.equal(parseTaskNumber('iss-0007'), null);
  assert.equal(parseTaskNumber('task'), null);
  assert.equal(parseTaskNumber('deploy task 7'), null);
});
