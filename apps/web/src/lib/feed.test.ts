// npm test: which event the guests' feed keeps when a (possibly older) summary arrives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventFromSummary } from './feed.ts';

test('eventFromSummary: the summary sets the event only while none is known', () => {
  const waiting = { show: 'waiting' };
  const started = { show: 'started' };
  // first load: nothing known yet, the summary's event is taken
  assert.equal(eventFromSummary(null, waiting), waiting);
  // after the start the feed said started; a summary cached from before the admin's PATCH must not push it back
  assert.equal(eventFromSummary(started, waiting), started);
});
