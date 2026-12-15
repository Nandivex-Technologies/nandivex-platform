import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canAdd, canChange, canCopy, canView, freeName } from './storageAccess';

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

test('copying is allowed from shared and your own space, never from someone elses', () => {
  assert.equal(canCopy(other, shared), true);
  assert.equal(canCopy(employee, mine), true);
  assert.equal(canCopy(founder, mine), false);
});

test('a copy gets the next free name, keeping the extension', () => {
  assert.equal(freeName('a.pdf', new Set(), true), 'a.pdf');
  assert.equal(freeName('A.pdf', new Set(['a.pdf', 'a (2).pdf']), true), 'A (3).pdf');
  assert.equal(freeName('v1.2 notes', new Set(['v1.2 notes']), false), 'v1.2 notes (2)');
  assert.equal(freeName('.env', new Set(['.env']), true), '.env (2)');
  assert.equal(freeName('x'.repeat(120), new Set(['x'.repeat(120)]), false).length, 120);
});
