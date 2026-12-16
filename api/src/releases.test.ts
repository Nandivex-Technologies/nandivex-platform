import assert from 'node:assert/strict';
import { test } from 'node:test';

// releases.ts reads the config, which insists on these.
process.env.DATABASE_URL ??= 'postgresql://x:x@localhost:5432/x';
process.env.JWT_SECRET ??= 'a'.repeat(48);
process.env.DATA_ENCRYPTION_KEY ??= 'a'.repeat(64);

const release = (version: string) => ({ version, date: '2026-12-09', notes: '- One.\n- Two.' });
const latest = { version: '1.10.0', apkUrl: 'https://u/apk/nandi-1.10.0.apk', history: ['1.10.0', '1.9.0', '1.8.0', '1.7.4'].map(release) };
const staged = (version: string) => ({ version, notes: '- New.', apkUrl: `https://u/apk/nandi-${version}.apk` });

const server = (staging: unknown) => (async (url: string, init?: RequestInit) => {
  if (init?.method === 'HEAD') return new Response(null);
  if (url.endsWith('latest.json')) return new Response(JSON.stringify(latest));
  return staging ? new Response(JSON.stringify(staging)) : new Response('', { status: 403 });
}) as typeof fetch;

test('lists three released versions with their APKs, and nothing to test without a staged build', async () => {
  const { releaseBoard } = await import('./releases');
  const board = await releaseBoard('https://u', server(null));
  assert.deepEqual(board.releases.map((r) => r.version), ['1.10.0', '1.9.0', '1.8.0']);
  assert.equal(board.releases[1].apkUrl, 'https://u/apk/nandi-1.9.0.apk');
  assert.deepEqual(board.releases[0].notes, ['One.', 'Two.']);
  assert.equal(board.testing, null);
});

test('shows only a newer staged build, by number', async () => {
  const { releaseBoard } = await import('./releases');
  assert.equal((await releaseBoard('https://u', server(staged('1.11.0')))).testing?.version, '1.11.0');
  assert.equal((await releaseBoard('https://u', server(staged('1.10.0')))).testing, null);
  assert.equal((await releaseBoard('https://u', server(staged('1.9.1')))).testing, null);
});

test('releases exactly the build that was shown', async () => {
  const { publishRelease } = await import('./releases');
  const written: string[] = [];
  const put = async (_bucket: string, body: string) => void written.push(body);
  await assert.rejects(publishRelease('https://u', 'b', '1.11.0', server(staged('1.12.0')), put), /not waiting/);
  assert.equal(written.length, 0);
  await publishRelease('https://u', 'b', '1.11.0', server(staged('1.11.0')), put);
  assert.equal(JSON.parse(written[0]).version, '1.11.0');
});

test('deletes only the build waiting for a test', async () => {
  const { discardBuild } = await import('./releases');
  const removed: string[] = [];
  const remove = async (_bucket: string, key: string) => void removed.push(key);
  await assert.rejects(discardBuild('https://u', 'b', '1.10.0', server(staged('1.11.0')), remove), /not waiting/);
  await assert.rejects(discardBuild('https://u', 'b', '1.11.0', server(null), remove), /not waiting/);
  assert.equal(removed.length, 0);
  await discardBuild('https://u', 'b', '1.11.0', server(staged('1.11.0')), remove);
  assert.deepEqual(removed, ['staging.json', 'apk/nandi-1.11.0.apk']);
});
