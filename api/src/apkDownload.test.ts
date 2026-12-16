import assert from 'node:assert/strict';
import { test } from 'node:test';
import { latestApkUrl, latestReleases } from './apkDownload';

const answer = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

test('gives the APK that latest.json points at', async () => {
  const apkUrl = 'https://updates.nandivex.com/apk/nandi-1.4.0.apk';
  assert.equal(await latestApkUrl(answer({ version: '1.4.0', apkUrl })), apkUrl);
});

test('refuses an address that is not on the update server', async () => {
  for (const apkUrl of ['https://example.com/apk/nandi.apk', 'https://updates.nandivex.com.example.com/apk/x.apk', undefined]) {
    await assert.rejects(latestApkUrl(answer({ apkUrl })), /no usable apkUrl/);
  }
});

test('fails when the update server does', async () => {
  await assert.rejects(latestApkUrl(answer({}, 403)), /answered 403/);
});

test('gives the last three releases with one line for each change', async () => {
  const history = ['1.8.0', '1.7.4', '1.7.3', '1.7.2'].map((version) => ({ version, date: '2026-12-09', notes: '- One.\n- Two.' }));
  const releases = await latestReleases('https://u', 3, answer({ history }));
  assert.deepEqual(releases.map((r) => r.version), ['1.8.0', '1.7.4', '1.7.3']);
  assert.deepEqual(releases[0].notes, ['One.', 'Two.']);
});
