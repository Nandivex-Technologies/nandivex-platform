import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planOf, plansOf } from './plans';
import { endOfIndianDay } from './pricing';
import type { Product } from './products';

const nandi = { key: 'nandi' } as Product; // products.ts reads the server's environment, which a test does not have
const vasuki = { key: 'vasuki' } as Product;

const base = { pricePaise: 19900, validDays: 30, offerPricePaise: 9900, offerEndsAt: endOfIndianDay('2026-12-31') };
const before = Date.parse('2026-12-08T00:00:00Z');
const after = Date.parse('2027-01-02T00:00:00Z');

test('Nandi sells 1, 3, 6 and 12 months at the offer prices while the offer runs', () => {
  assert.deepEqual(plansOf(nandi, base, before).map((p) => [p.months, p.validDays, p.pricePaise]), [[1, 30, 9900], [3, 90, 26900], [6, 180, 49900], [12, 365, 89900]]);
});

test('after the offer the regular prices apply', () => {
  assert.deepEqual(plansOf(nandi, base, after).map((p) => [p.months, p.pricePaise, p.mrpPaise]), [[1, 19900, null], [3, 54900, null], [6, 99900, null], [12, 179900, null]]);
});

test('other products sell only their one period', () => {
  assert.equal(plansOf(vasuki, base, after).length, 1);
  assert.equal(planOf(nandi, base, 5, after), undefined);
});
