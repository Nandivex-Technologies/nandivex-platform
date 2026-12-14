import assert from 'node:assert/strict';
import { test } from 'node:test';
import { orphanedKeys } from './fileSweeperRules';

const now = new Date('2026-12-14T12:00:00Z');
const old = (key: string) => ({ key, modifiedAt: new Date('2026-12-01T00:00:00Z') });

test('only old, unreferenced files are removed', () => {
  const stored = [old('a'), old('b'), { key: 'just-uploaded', modifiedAt: now }];
  assert.deepEqual(orphanedKeys(stored, new Set(['a']), now), ['b']);
});

test('nothing is removed when the database references nothing', () => {
  assert.deepEqual(orphanedKeys([old('a')], new Set(), now), []);
});

test('nothing is removed when most of a large store looks orphaned', () => {
  const stored = Array.from({ length: 60 }, (_, i) => old(`k${i}`));
  assert.deepEqual(orphanedKeys(stored, new Set(['other']), now), []);
});
