import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emailKey, phoneKey } from './trialKeys';

test('phone formatting does not change the key', () => {
  const same = ['9876543210', '+919876543210', '+91 98765-43210', '(98765) 43210', '098765 43210'];
  for (const p of same) assert.equal(phoneKey(p), '9876543210', p);
});

test('different numbers get different keys', () => {
  assert.notEqual(phoneKey('9876543210'), phoneKey('9876543211'));
});

test('a value with no digits has an empty key', () => {
  assert.equal(phoneKey('abcdef'), '');
  assert.equal(phoneKey(null), '');
});

test('gmail dots, plus tags and googlemail are one mailbox', () => {
  const same = ['jitin@gmail.com', 'Ji.tin@gmail.com', 'jitin+trial2@gmail.com', 'jitin@googlemail.com'];
  for (const e of same) assert.equal(emailKey(e), 'jitin@gmail.com', e);
});

test('dots still matter on other domains, plus tags do not', () => {
  assert.notEqual(emailKey('a.b@nandivex.com'), emailKey('ab@nandivex.com'));
  assert.equal(emailKey('a+x@nandivex.com'), emailKey('a@nandivex.com'));
});
