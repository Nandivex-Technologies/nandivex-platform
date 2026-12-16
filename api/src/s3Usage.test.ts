import assert from 'node:assert/strict';
import { test } from 'node:test';
import { categorise, kindOf, lastBackup, type Stored } from './s3Usage';

const object = (key: string, size: number, at = '2026-01-01T00:00:00Z'): Stored => ({ key, size, at: new Date(at) });

test('sorts every file into what it is', () => {
  const kind = (bucket: string, key: string) => kindOf(bucket, key, 'mine-123456789012').join(' / ');
  assert.equal(kind('mine-123456789012', 'app-data/tasks/a'), 'portal / Task files');
  assert.equal(kind('mine-123456789012', 'storage/a'), 'portal / Company storage');
  assert.equal(kind('mine-123456789012', 'db-backups/nandirank/n'), 'backups / NandiRank');
  assert.equal(kind('vasuki-updates-123456789012', 'apk/v.apk'), 'apps / Vasuki');
  assert.equal(kind('ultron-app-updates-123456789012', 'cfn/x.zip'), 'deploy / ultron-app-updates');
  assert.equal(kind('parakh-production-files-123456789012', 'certificates/c'), 'certificates / NandiRank');
  assert.equal(kind('parakh-production-files-123456789012', 'web-deploy/w'), 'deploy / parakh-production-files');
  assert.equal(kind('parakh-staging-web-123456789012', 'index.html'), 'deploy / parakh-staging-web');
  assert.equal(kind('age-prediction-code-123456789012-us-east-1', 'code.zip'), 'deploy / age-prediction-code');
  assert.equal(kind('something', 'x'), 'other / something');
});

test('lists the releases of an app, newest first by number', () => {
  const [apps] = categorise([
    { name: 'nira-updates-123456789012', objects: [object('apk/nandi-1.9.0.apk', 1), object('latest.json', 1), object('apk/nandi-1.10.0.apk', 2)] },
  ], 'mine');
  assert.equal(apps.items[0].name, 'Nandi');
  assert.deepEqual(apps.items[0].versions?.map((v) => v.version), ['1.10.0', '1.9.0']);
});

test('keeps Nira and Nandi apart in the one bucket they used', () => {
  const [apps] = categorise([
    { name: 'nira-updates-123456789012', objects: [object('apk/nira-1.2.2.apk', 1), object('apk/nandi-1.7.4.apk', 2)] },
  ], 'mine');
  assert.deepEqual(apps.items.map((i) => [i.name, i.versions?.map((v) => v.version)]), [['Nandi', ['1.7.4']], ['Nira', ['1.2.2']]]);
});

test('adds the buckets up as one store, the biggest kind first', () => {
  const result = categorise([
    { name: 'mine', objects: [object('storage/a', 10), object('storage/b', 1)] },
    { name: 'vasuki-updates-123456789012', objects: [object('apk/v', 50)] },
  ], 'mine');
  assert.deepEqual(result, [
    { id: 'apps', files: 1, bytes: 50, items: [{ name: 'Vasuki', files: 1, bytes: 50 }] },
    { id: 'portal', files: 2, bytes: 11, items: [{ name: 'Company storage', files: 2, bytes: 11 }] },
  ]);
});

test('finds the newest backup of one app', () => {
  const files = [object('db-backups/portal/old', 2), object('db-backups/portal/new', 3, '2026-02-01T00:00:00Z'), object('db-backups/nandirank/n', 4)];
  assert.deepEqual(lastBackup(files, 'portal'), { at: '2026-02-01T00:00:00.000Z', bytes: 3 });
  assert.equal(lastBackup([], 'portal'), null);
});
