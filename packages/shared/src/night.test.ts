/// <reference types="node" />
// npm test: the ball night as a state machine (night.ts): the state from the stored values, the steps between states.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NIGHT, NIGHT_ACTIONS, NIGHT_STATES, nightState, nightStep, type NightState } from './night.ts';
import { SHOW_STATES } from './constants.ts';

test('nightState: the stored status and show give the night state', () => {
  for (const show of SHOW_STATES) {
    assert.equal(nightState('draft', show), 'off');
    assert.equal(nightState('live', show), 'ball');
    assert.equal(nightState('closed', show), 'after');
  }
  assert.equal(nightState('open', 'waiting'), 'before');
  assert.equal(nightState('open', 'off'), 'before');
  assert.equal(nightState('open', 'started'), 'rehearsal');
});

test('nightStep: the start opens the ball and starts the show in one step', () => {
  assert.deepEqual(nightStep('before', 'start'), { to: 'ball', status: 'live', show: 'started' });
});

test('nightStep: no start from a rehearsal, nothing the table does not list', () => {
  assert.equal(nightStep('rehearsal', 'start'), null); // „Pripraviť znova" first, else no wall plays the ceremony
  assert.equal(nightStep('before', 'close'), null);
  assert.equal(nightStep('off', 'start'), null);
  assert.equal(nightStep('after', 'start'), null);
  assert.equal(nightStep('ball', 'rehearse'), null);
  assert.equal(nightStep('ball', 'start'), null);
});

test('every step lands in the state it names', () => {
  // the show each state keeps in the database
  const stored: Record<NightState, 'waiting' | 'started'> = { off: 'waiting', before: 'waiting', rehearsal: 'started', ball: 'started', after: 'started' };
  for (const from of NIGHT_STATES) {
    for (const action of NIGHT_ACTIONS) {
      const step = nightStep(from, action);
      if (step) assert.equal(nightState(step.status, step.show ?? stored[from]), step.to, `${from} --${action}-->`);
    }
  }
});

test('every state can be corrected to every other', () => {
  for (const start of NIGHT_STATES) {
    const seen = new Set<NightState>([start]);
    const queue: NightState[] = [start];
    while (queue.length) {
      const state = queue.shift()!;
      for (const step of Object.values(NIGHT[state])) {
        if (step && !seen.has(step.to)) { seen.add(step.to); queue.push(step.to); }
      }
    }
    assert.deepEqual([...seen].sort(), [...NIGHT_STATES].sort(), `from ${start}`);
  }
});
