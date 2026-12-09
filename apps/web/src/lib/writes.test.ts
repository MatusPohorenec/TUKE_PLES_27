// npm test: a periodic reload must not put back on screen what a write has just replaced (writes.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeGuard } from './writes.ts';

test('writeGuard: a reload that started before a write is dropped', () => {
  const guard = writeGuard();
  const fresh = guard.read();
  guard.wrote();
  assert.equal(fresh(), false);
});

test('writeGuard: a reload that started after the last write is kept, and so is one with no write meanwhile', () => {
  const guard = writeGuard();
  guard.wrote();
  const afterWrite = guard.read();
  assert.equal(afterWrite(), true);
  const quiet = guard.read();
  assert.equal(quiet(), true);
});

test('writeGuard: each write drops every reload still on its way', () => {
  const guard = writeGuard();
  const first = guard.read();
  const second = guard.read();
  guard.wrote();
  const third = guard.read();
  guard.wrote();
  assert.deepEqual([first(), second(), third()], [false, false, false]);
});
