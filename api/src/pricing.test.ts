import assert from 'node:assert/strict';
import { test } from 'node:test';
import { endOfIndianDay, indianDay, livePrice } from './pricing';
import { normaliseCode, showCode } from './productLicence';

const offer = { pricePaise: 39900, offerPricePaise: 19900, offerEndsAt: endOfIndianDay('2026-12-31') };

test('an offer holds until the end of its last day in India', () => {
  assert.deepEqual(livePrice(offer, Date.parse('2026-12-31T23:59:00+05:30')), { pricePaise: 19900, mrpPaise: 39900, offerEndsAt: offer.offerEndsAt });
});

test('the regular price returns after the last day', () => {
  assert.deepEqual(livePrice(offer, Date.parse('2027-01-01T00:00:00+05:30')), { pricePaise: 39900, mrpPaise: null, offerEndsAt: null });
});

test('no offer, or an offer that is not cheaper, leaves the regular price', () => {
  assert.equal(livePrice({ pricePaise: 19900, offerPricePaise: null, offerEndsAt: null }).pricePaise, 19900);
  assert.equal(livePrice({ ...offer, offerPricePaise: 49900 }, Date.parse('2026-12-01T00:00:00Z')).pricePaise, 39900);
});

test('the day a moment falls on is the Indian day', () => {
  assert.equal(indianDay(endOfIndianDay('2026-12-31')), '2026-12-31');
  assert.equal(indianDay(new Date('2026-12-31T20:00:00Z')), '2027-01-01');
});

test('a typed code is read with or without its own prefix, and not with another one', () => {
  assert.equal(normaliseCode('vasuki abcd-2345 wxyz', 'VASUKI'), 'ABCD2345WXYZ');
  assert.equal(normaliseCode('ABCD2345WXYZ', 'VASUKI'), 'ABCD2345WXYZ');
  assert.equal(normaliseCode('NANDI-ABCD-2345-WXYZ', 'VASUKI'), null);
  assert.equal(showCode('ABCD2345WXYZ', 'VASUKI'), 'VASUKI-ABCD-2345-WXYZ');
});
