// npm test: the pure logic of the ceremonial opening (phase, sentence lookup, photo slot length).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { showPhase, sentenceFor, milestoneSentence, photoSlotSeconds, type ShowManifest } from './show.ts';

test('showPhase', () => {
  assert.equal(showPhase({ show: 'off', status: 'live', sawWaiting: true }), 'normal');
  assert.equal(showPhase({ show: 'waiting', status: 'live', sawWaiting: false }), 'waiting');
  assert.equal(showPhase({ show: 'waiting', status: 'open', sawWaiting: false }), 'waiting');
  assert.equal(showPhase({ show: 'waiting', status: 'closed', sawWaiting: false }), 'normal');
  assert.equal(showPhase({ show: 'started', status: 'live', sawWaiting: true }), 'ceremony');
  assert.equal(showPhase({ show: 'started', status: 'live', sawWaiting: false }), 'normal');
  assert.equal(showPhase({ show: 'started', status: 'closed', sawWaiting: true }), 'normal');
});

const manifest: ShowManifest = {
  music: [{ file: 'm.mp3', seconds: 100 }],
  milestones: { '1966': { file: 'a.mp3', seconds: 4, text: 't' } },
  photos: { p1: { file: 'p1.mp3', seconds: 5, caption: 'Cap', text: 't' } },
};

test('sentenceFor', () => {
  assert.deepEqual(sentenceFor(manifest, { id: 'p1', caption: 'Cap' }), { file: 'p1.mp3', seconds: 5, caption: 'Cap', text: 't' });
  assert.equal(sentenceFor(manifest, { id: 'p1', caption: 'Other' }), null);
  assert.equal(sentenceFor(manifest, { id: 'zz', caption: 'Cap' }), null);
  assert.equal(sentenceFor(null, { id: 'p1', caption: 'Cap' }), null);
});

test('milestoneSentence', () => {
  assert.equal(milestoneSentence(manifest, 1966)?.file, 'a.mp3');
  assert.equal(milestoneSentence(manifest, 1967), null);
  assert.equal(milestoneSentence(null, 1966), null);
});

test('photoSlotSeconds', () => {
  assert.equal(photoSlotSeconds(null), 6);
  assert.equal(photoSlotSeconds({ file: 'x', seconds: 2 }), 6);
  assert.ok(Math.abs(photoSlotSeconds({ file: 'x', seconds: 7 }) - 10.1) < 1e-9);
});
