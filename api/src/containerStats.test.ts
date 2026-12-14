import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseContainers, restartProblem, type Container } from './containerStats';

test('joins what exists with what it uses, and ignores what is not a line of it', () => {
  const found = parseContainers([
    '{"name":"a","state":"running","status":"Up 2 hours","size":"12kB (virtual 450MB)"}',
    '{"name":"b","state":"exited","status":"Exited (1) 3 minutes ago"}',
    '{"name":"a","cpu":"12.50%","memory":"96.5MiB / 1.797GiB"}',
    '{"folder":"rank","bytes":2048}',
    '{"name":"/a","limit":419430400,"restart":"unless-stopped"}',
    'not json',
    '',
  ].join('\n'));
  assert.deepEqual(found, {
    containers: [
      { name: 'a', up: true, status: 'Up 2 hours', cpu: 12.5, memory: Math.round(96.5 * 1024 * 1024), disk: 450_000_000, limit: 419430400, restart: 'unless-stopped' },
      { name: 'b', up: false, status: 'Exited (1) 3 minutes ago', cpu: 0, memory: 0, disk: 0, limit: 0, restart: '' },
    ],
    folders: { rank: 2048 },
  });
});

test('allows a restart only when everything running comes back by itself', () => {
  const now = Date.parse('2026-01-01T00:00:30Z');
  const running = (name: string, restart: string) => ({ name, up: true, restart }) as Container;
  const report = (...containers: Container[]) => ({ at: '2026-01-01T00:00:00Z', containers });
  assert.equal(restartProblem(report(running('a', 'always'), running('b', 'unless-stopped')), 3600, now), null);
  assert.match(restartProblem(report(running('a', 'no')), 3600, now)!, /a\./);
  assert.match(restartProblem(report(running('a', 'always')), 60, now)!, /10 minutes/);
  assert.match(restartProblem(report(running('a', 'always')), 3600, now + 120_000)!, /not reporting/);
  assert.match(restartProblem(null, 3600, now)!, /not reporting/);
});
