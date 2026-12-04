import assert from 'node:assert/strict';
import { test } from 'node:test';
import { latestApkUrl } from './nandiDownload';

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
