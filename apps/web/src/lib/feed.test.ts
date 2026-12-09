// npm test: which event the guests' feed keeps when a (possibly older) summary arrives, and which failures of the feed
// are a state of the event rather than an outage (feed.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventFromSummary, switchedOff } from './feed.ts';

test('eventFromSummary: the summary sets the event only while none is known', () => {
  const waiting = { show: 'waiting' };
  const started = { show: 'started' };
  // first load: nothing known yet, the summary's event is taken
  assert.equal(eventFromSummary(null, waiting), waiting);
  // after the start the feed said started; a summary cached from before the admin's PATCH must not push it back
  assert.equal(eventFromSummary(started, waiting), started);
});

test('switchedOff: a 404 from /live or /summary is a switched-off event, polled at the normal pace', () => {
  assert.equal(switchedOff({ status: 404, code: 'event_not_found' }), true);
});

test('switchedOff: offline, server errors, rate limits and anything else are outages that back off', () => {
  for (const err of [{ status: 0 }, { status: 503 }, { status: 500 }, { status: 429 }, new Error('x'), undefined, null, '404']) {
    assert.equal(switchedOff(err), false, String(JSON.stringify(err)));
  }
});
