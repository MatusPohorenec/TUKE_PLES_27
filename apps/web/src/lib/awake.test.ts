// npm test: the screen in the hall stays awake, also after the page was hidden for a moment.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepAwake, type AwakeDoc, type WakeLocker } from './awake.ts';

function fakeDoc(visible = true) {
  const fns = new Set<() => void>();
  const doc = {
    visibilityState: (visible ? 'visible' : 'hidden') as DocumentVisibilityState,
    addEventListener: (_: 'visibilitychange', fn: () => void) => { fns.add(fn); },
    removeEventListener: (_: 'visibilitychange', fn: () => void) => { fns.delete(fn); },
  };
  const set = (state: DocumentVisibilityState) => { doc.visibilityState = state; fns.forEach(fn => fn()); };
  return { doc: doc as AwakeDoc, set, listeners: () => fns.size };
}

function fakeLocker() {
  const asked: number[] = [];
  let released = 0;
  const locker: WakeLocker = {
    request: async () => { asked.push(asked.length + 1); return { release: async () => { released++; } }; },
  };
  return { locker, asked: () => asked.length, released: () => released };
}

const settle = () => new Promise(r => setTimeout(r, 0));

test('keepAwake: asks for the screen lock at once while the page is visible', async () => {
  const { doc } = fakeDoc();
  const l = fakeLocker();
  keepAwake(doc, l.locker);
  await settle();
  assert.equal(l.asked(), 1);
});

test('keepAwake: asks again each time the page is visible after being hidden (the browser drops the lock)', async () => {
  const { doc, set } = fakeDoc();
  const l = fakeLocker();
  keepAwake(doc, l.locker);
  set('hidden');
  set('visible');
  await settle();
  assert.equal(l.asked(), 2);
  set('hidden');
  set('visible');
  await settle();
  assert.equal(l.asked(), 3);
});

test('keepAwake: never asks while the page is hidden', async () => {
  const { doc, set } = fakeDoc(false);
  const l = fakeLocker();
  keepAwake(doc, l.locker);
  set('hidden');
  await settle();
  assert.equal(l.asked(), 0);
  set('visible');
  await settle();
  assert.equal(l.asked(), 1);
});

test('keepAwake: the cleanup releases the lock and stops listening', async () => {
  const { doc, set, listeners } = fakeDoc();
  const l = fakeLocker();
  const stop = keepAwake(doc, l.locker);
  await settle();
  stop();
  await settle();
  assert.equal(l.released(), 1);
  assert.equal(listeners(), 0);
  set('visible');
  await settle();
  assert.equal(l.asked(), 1);
});

test('keepAwake: a lock granted after the cleanup is released at once', async () => {
  const { doc } = fakeDoc();
  const l = fakeLocker();
  const stop = keepAwake(doc, l.locker);
  stop(); // before the request resolved
  await settle();
  assert.equal(l.released(), 1);
});

test('keepAwake: without the Wake Lock API nothing happens', () => {
  const { doc, listeners } = fakeDoc();
  const stop = keepAwake(doc, undefined);
  assert.equal(listeners(), 0);
  stop();
});
