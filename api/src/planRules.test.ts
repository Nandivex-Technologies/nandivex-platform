import assert from 'node:assert/strict';
import { test } from 'node:test';
import { purchaseBlock, trialBlock, type HeldCode } from './planRules';

const now = Date.parse('2026-12-04T12:00:00+05:30');
const later = new Date('2027-01-03T12:00:00+05:30');
const earlier = new Date('2026-12-01T12:00:00+05:30');
const code = (paid: boolean, validUntil: Date | null, revoked = false): HeldCode => ({ paid, validUntil, revoked });

test('a new person can take the trial or pay', () => {
  assert.equal(trialBlock('Nandi', [], now), null);
  assert.equal(purchaseBlock('Nandi', [], now), null);
});

test('while a free plan runs, paying is allowed and another free one is not', () => {
  assert.equal(purchaseBlock('Nandi', [code(false, later)], now), null);
  assert.match(trialBlock('Nandi', [code(false, later)], now) ?? '', /already used/);
});

test('the free plan stays used after it ends', () => {
  assert.match(trialBlock('Nandi', [code(false, earlier)], now) ?? '', /already used/);
});

test('while a paid plan runs, neither is allowed', () => {
  assert.match(purchaseBlock('Nandi', [code(true, later)], now) ?? '', /valid till 3 January 2027. You can buy again after it ends/);
  assert.match(trialBlock('Nandi', [code(true, later)], now) ?? '', /active Nandi plan/);
  assert.match(purchaseBlock('Nandi', [code(true, null)], now) ?? '', /active Nandi plan\.$/);
});

test('an ended or revoked paid plan can be bought again', () => {
  assert.equal(purchaseBlock('Nandi', [code(true, earlier), code(true, later, true)], now), null);
});
