// npm test: where a page of the open venue sends the guest instead of showing itself (redirect.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redirectOf } from './redirect.ts';

const ball = { onboarding: true, allowed: false };

test('before the ball the bare address goes to the onboarding, the admin preview stays on the wall', () => {
  assert.equal(redirectOf({ ...ball, state: 'onboarding', page: '/' }), '/onboarding');
  assert.equal(redirectOf({ ...ball, state: 'onboarding', page: '/', allowed: true }), null);
  assert.equal(redirectOf({ ...ball, state: 'onboarding', page: '/onboarding', allowed: true }), null);
});

test('from the start of the ball, and after it, the onboarding goes to the guests\' form', () => {
  assert.equal(redirectOf({ ...ball, state: 'open', page: '/onboarding', allowed: true }), '/zapoj-sa');
  assert.equal(redirectOf({ ...ball, state: 'open', page: '/', allowed: true }), null);
  assert.equal(redirectOf({ ...ball, state: 'open', page: '/zapoj-sa', allowed: true }), null);
});

test('a switched-off venue and a venue without onboarding redirect nothing', () => {
  for (const page of ['/', '/onboarding']) assert.equal(redirectOf({ ...ball, state: 'off', page }), null);
  for (const state of ['off', 'onboarding', 'open'] as const) {
    for (const page of ['/', '/onboarding']) assert.equal(redirectOf({ state, page, onboarding: false, allowed: state === 'open' }), null, `${state} ${page}`);
  }
});
