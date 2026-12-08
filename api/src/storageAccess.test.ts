import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canAdd, canChange, canView } from './storageAccess';

const employee = { id: 'e1', role: 'Developer' };
const other = { id: 'e2', role: 'Designer' };
const admin = { id: 'a1', role: 'Admin' };
const founder = { id: 'f1', role: 'Founder' };

const mine = { scope: 'PERSONAL', ownerId: 'e1', createdById: 'e1' } as const;
const shared = { scope: 'SHARED', ownerId: null, createdById: 'e1' } as const;

test('an employee sees and controls their own personal storage', () => {
  assert.equal(canView(employee, mine), true);
  assert.equal(canAdd(employee, mine), true);
  assert.equal(canChange(employee, mine), true);
});

test('another employee cannot see someone elses personal storage', () => {
  assert.equal(canView(other, mine), false);
  assert.equal(canAdd(other, mine), false);
  assert.equal(canChange(other, mine), false);
});

test('only the Super Admin can look at personal storage, and not change it', () => {
  assert.equal(canView(founder, mine), true);
  assert.equal(canAdd(founder, mine), false);
  assert.equal(canChange(founder, mine), false);
  for (const m of [admin, { id: 'c1', role: 'co-founder' }]) assert.equal(canView(m, mine), false);
});

test('everyone sees and adds to shared storage', () => {
  for (const u of [employee, other, admin]) {
    assert.equal(canView(u, shared), true);
    assert.equal(canAdd(u, shared), true);
  }
});

test('in shared storage only the adder or the Super Admin may change an item', () => {
  assert.equal(canChange(employee, shared), true);
  assert.equal(canChange(other, shared), false);
  assert.equal(canChange(admin, shared), false);
  assert.equal(canChange(founder, shared), true);
});
