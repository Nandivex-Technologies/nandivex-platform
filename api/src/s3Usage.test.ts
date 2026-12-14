import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lastBackup, summarise, type Stored } from './s3Usage';

const object = (key: string, size: number, at = '2026-01-01T00:00:00Z'): Stored => ({ key, size, at: new Date(at) });

test('says how much each bucket holds and whose it is', () => {
  const files = [object('storage/a', 10), object('db-backups/portal/p', 2), object('db-backups/nandirank/n', 4)];
  assert.deepEqual(summarise('mine', files, 'mine', 'rank'), { name: 'mine', files: 3, bytes: 16, parts: { portal: 12, nandirank: 4 } });
  assert.deepEqual(summarise('rank', [object('certificates/c', 7), object('web-deploy/w', 1)], 'mine', 'rank').parts, { nandirank: 7, shared: 1 });
  assert.deepEqual(summarise('parakh-tfstate-1', [object('x', 5)], 'mine', 'rank').parts, { nandirank: 5 });
  assert.deepEqual(summarise('vasuki-updates-1', [object('x', 5)], 'mine', 'rank').parts, { other: 5 });
});

test('finds the newest backup of one app', () => {
  const files = [object('db-backups/portal/old', 2), object('db-backups/portal/new', 3, '2026-02-01T00:00:00Z'), object('db-backups/nandirank/n', 4)];
  assert.deepEqual(lastBackup(files, 'portal'), { at: '2026-02-01T00:00:00.000Z', bytes: 3 });
  assert.equal(lastBackup([], 'portal'), null);
});
