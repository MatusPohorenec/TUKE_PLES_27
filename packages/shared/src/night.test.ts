/// <reference types="node" />
// npm test: the ball night as a state machine (night.ts): the state from the stored values and the start time, the
// steps between states, the opening that turns into the ball by itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CEREMONY_SECONDS, NIGHT, NIGHT_ACTIONS, NIGHT_AUTO, NIGHT_STATES, nightMatches, nightState, nightStep, type NightState,
} from './night.ts';
import { SHOW_STATES, type ShowState } from './constants.ts';

const NOW = Date.parse('2027-01-23T19:00:00Z');
const ago = (seconds: number) => new Date(NOW - seconds * 1000).toISOString();

test('nightState: off, before the ball, the day of the ball, after the ball', () => {
  for (const show of SHOW_STATES) {
    const startedAt = show === 'started' ? ago(10) : null;
    assert.equal(nightState('draft', show, startedAt, NOW), 'off');
    assert.equal(nightState('open', show, startedAt, NOW), 'before');
    assert.equal(nightState('closed', show, startedAt, NOW), 'after');
  }
  assert.equal(nightState('live', 'waiting', null, NOW), 'day');
});

test('nightState: the opening runs CEREMONY_SECONDS from its start, then the ball runs', () => {
  assert.equal(CEREMONY_SECONDS, 370);
  assert.equal(nightState('live', 'started', ago(10), NOW), 'ceremony');
  assert.equal(nightState('live', 'started', new Date(NOW - 10_000), NOW), 'ceremony'); // a Date from the database
  assert.equal(nightState('live', 'started', ago(369), NOW), 'ceremony');
  assert.equal(nightState('live', 'started', ago(371), NOW), 'ball');
  assert.equal(nightState('live', 'started', null, NOW), 'ball'); // no start time: nothing to wait for
  assert.equal(nightState('live', 'off', null, NOW), 'ball');
});

test('nightState: a shorter opening (local smoke tests)', () => {
  assert.equal(nightState('live', 'started', ago(2), NOW, 3000), 'ceremony');
  assert.equal(nightState('live', 'started', ago(4), NOW, 3000), 'ball');
});

test('nightStep: the day of the ball, then the opening', () => {
  assert.deepEqual(nightStep('before', 'day'), { to: 'day', status: 'live', show: 'waiting' });
  assert.deepEqual(nightStep('day', 'start'), { to: 'ceremony', status: 'live', show: 'started' });
});

test('nightStep: the corrections', () => {
  assert.deepEqual(nightStep('ceremony', 'rewind'), { to: 'day', status: 'live', show: 'waiting' });
  assert.deepEqual(nightStep('ball', 'rewind'), { to: 'day', status: 'live', show: 'waiting' });
  assert.deepEqual(nightStep('day', 'reset'), { to: 'before', status: 'open', show: 'waiting' });
  assert.deepEqual(nightStep('after', 'reset'), { to: 'before', status: 'open', show: 'waiting' });
  assert.deepEqual(nightStep('after', 'reopen'), { to: 'ball', status: 'live' }); // the show stays started: no ceremony
});

test('nightStep: nothing the table does not list', () => {
  assert.equal(nightStep('before', 'start'), null); // the day of the ball first: the screen waits in the waiting picture
  assert.equal(nightStep('ceremony', 'close'), null);
  assert.equal(nightStep('day', 'close'), null);
  assert.equal(nightStep('after', 'start'), null);
  assert.equal(nightStep('ball', 'start'), null);
});

test('no step leads to off', () => {
  for (const from of NIGHT_STATES) {
    for (const action of NIGHT_ACTIONS) assert.notEqual(nightStep(from, action)?.to, 'off', `${from} --${action}-->`);
  }
});

test('every step lands in the state it names', () => {
  // what each state keeps in the database: its show and how long ago it started
  const stored: Record<NightState, { show: ShowState; ago: number | null }> = {
    off: { show: 'off', ago: null },
    before: { show: 'waiting', ago: null },
    day: { show: 'waiting', ago: null },
    ceremony: { show: 'started', ago: 10 },
    ball: { show: 'started', ago: 3600 },
    after: { show: 'started', ago: 3600 },
  };
  for (const from of NIGHT_STATES) {
    for (const action of NIGHT_ACTIONS) {
      const step = nightStep(from, action);
      if (!step) continue;
      // the API: show started → the start time is now, waiting → cleared, no show in the step → both kept
      const kept = stored[from];
      const startedAt = step.show === 'started' ? ago(0) : step.show === 'waiting' || kept.ago === null ? null : ago(kept.ago);
      assert.equal(nightState(step.status, step.show ?? kept.show, startedAt, NOW), step.to, `${from} --${action}-->`);
    }
  }
});

test('every state of the night reaches every other (the steps and the end of the opening)', () => {
  const next = (state: NightState): NightState[] => [
    ...Object.values(NIGHT[state]).map(step => step!.to),
    ...(NIGHT_AUTO[state] ? [NIGHT_AUTO[state]!] : []),
  ];
  const flow = NIGHT_STATES.filter(state => state !== 'off');
  for (const start of NIGHT_STATES) {
    const seen = new Set<NightState>([start]);
    const queue: NightState[] = [start];
    while (queue.length) {
      for (const to of next(queue.shift()!)) if (!seen.has(to)) { seen.add(to); queue.push(to); }
    }
    assert.deepEqual([...seen].sort(), [...(start === 'off' ? NIGHT_STATES : flow)].sort(), `from ${start}`);
  }
});

test('nightMatches: a page that still shows the opening after its end saw the same stored state', () => {
  for (const state of NIGHT_STATES) assert.equal(nightMatches(state, state), true);
  assert.equal(nightMatches('ceremony', 'ball'), true);
  assert.equal(nightMatches('ball', 'ceremony'), false); // a new opening: a step changed the stored values
  assert.equal(nightMatches('day', 'ball'), false);
  assert.equal(nightMatches('before', 'day'), false);
});
