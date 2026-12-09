// npm test: the pure logic of the ceremonial opening (phase, sentence lookup, photo slot length).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARCHIVE } from '@ples/shared/constants';
import {
  showPhase, sentenceFor, milestoneSentence, photoSlotSeconds, parseManifest, keepClips, sentenceMinimum, yearHolds, soundHint, voiceWait,
  wallView, startedAtLabel, finaleSeconds, SENTENCE_PAD, type ShowManifest,
} from './show.ts';

test('wallView: the waiting picture (and so the ceremony) on the flat map unless ?view keeps one view', () => {
  assert.equal(wallView({ known: false, waiting: false, fixed: null, cycle: '2d' }), null); // no scene before the event
  assert.equal(wallView({ known: false, waiting: false, fixed: '3d', cycle: '2d' }), null);
  // waiting: no ?view → the map, whatever view the cycle was on; ?view=2d → the map; ?view=3d → the globe
  assert.equal(wallView({ known: true, waiting: true, fixed: null, cycle: '3d' }), '2d');
  assert.equal(wallView({ known: true, waiting: true, fixed: null, cycle: '2d' }), '2d');
  assert.equal(wallView({ known: true, waiting: true, fixed: '2d', cycle: '3d' }), '2d');
  assert.equal(wallView({ known: true, waiting: true, fixed: '3d', cycle: '2d' }), '3d');
  // not waiting: ?view, else the cycle's view
  assert.equal(wallView({ known: true, waiting: false, fixed: '2d', cycle: '3d' }), '2d');
  assert.equal(wallView({ known: true, waiting: false, fixed: '3d', cycle: '2d' }), '3d');
  assert.equal(wallView({ known: true, waiting: false, fixed: null, cycle: '3d' }), '3d');
  assert.equal(wallView({ known: true, waiting: false, fixed: null, cycle: '2d' }), '2d');
});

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

test('photoSlotSeconds: the sentence from the fly-in on, a pause, the fly-out and the gap; at least the normal time', () => {
  const close = (got: number, want: number) => assert.ok(Math.abs(got - want) < 1e-9, `${got} ≠ ${want}`);
  assert.equal(photoSlotSeconds(null), ARCHIVE.photoSeconds); // no sentence: the normal time
  close(photoSlotSeconds({ file: 'x', seconds: 3.95 }), 6); // 3.95 + 0.6 + 0.8 + 0.5 = 5.85 → 6 (was 7.05)
  close(photoSlotSeconds({ file: 'x', seconds: 7.12 }), 9.02); // 7.12 + 0.6 + 0.8 + 0.5 (was 10.22)
  assert.equal(photoSlotSeconds({ file: 'x', seconds: 1 }), ARCHIVE.photoSeconds); // a short clip: the normal time
});

test('parseManifest', () => {
  assert.equal(parseManifest(null), null);
  assert.equal(parseManifest('x'), null);
  assert.equal(parseManifest([1]), null);
  assert.deepEqual(parseManifest({}), { music: [], milestones: {}, photos: {} });
  assert.deepEqual(parseManifest({ music: { file: 'm.mp3', seconds: 200 }, milestones: [], photos: 'no' }),
    { music: [{ file: 'm.mp3', seconds: 200 }], milestones: {}, photos: {} });
  const m = parseManifest({
    music: [{ file: 'a.mp3', seconds: 100 }, { file: '', seconds: 3 }, { file: 'b.mp3', seconds: 'x' }],
    milestones: { 1966: { file: 'm.mp3', seconds: 4, text: 'T' }, 1969: { file: 'n.mp3' }, 1972: null },
    photos: { p1: { file: 'p.mp3', seconds: 5, caption: 'C', text: 'T' }, p2: { file: 'q.mp3', seconds: 5 } },
  });
  assert.deepEqual(m, {
    music: [{ file: 'a.mp3', seconds: 100 }],
    milestones: { 1966: { file: 'm.mp3', seconds: 4, text: 'T' } },
    photos: { p1: { file: 'p.mp3', seconds: 5, caption: 'C', text: 'T' } },
  });
});

test('keepClips: only decoded clips, with their decoded length, at most two tracks', () => {
  const m: ShowManifest = {
    music: [{ file: 'm1', seconds: 100 }, { file: 'bad', seconds: 50 }, { file: 'm2', seconds: 100 }, { file: 'm3', seconds: 100 }],
    milestones: { '1966': { file: 'a', seconds: 4, text: 't' }, '1969': { file: 'bad', seconds: 4, text: 't' } },
    photos: { p1: { file: 'p1', seconds: 5, caption: 'C', text: 't' }, p2: { file: 'bad', seconds: 5, caption: 'C', text: 't' } },
  };
  const k = keepClips(m, f => (f === 'bad' ? null : f === 'a' ? 4.5 : 10));
  assert.deepEqual(k.music.map(c => c.file), ['m1', 'm2']);
  assert.deepEqual(Object.keys(k.milestones), ['1966']);
  assert.equal(k.milestones['1966']!.seconds, 4.5);
  assert.deepEqual(Object.keys(k.photos), ['p1']);
  assert.equal(k.photos.p1!.caption, 'C');
  assert.deepEqual(keepClips(m, () => null), { music: [], milestones: {}, photos: {} });
});

test('sentenceMinimum: milestone years with a sentence only', () => {
  const m: ShowManifest = {
    music: [],
    milestones: { '1966': { file: 'a', seconds: 4, text: 't' }, '1967': { file: 'b', seconds: 3, text: 't' } },
    photos: {},
  };
  assert.deepEqual([...sentenceMinimum(m)], [[1966, 4 + SENTENCE_PAD]]); // 1967 is no milestone
  assert.equal(sentenceMinimum({ music: [], milestones: {}, photos: {} }).size, 0);
});

test('yearHolds: the slots of the first three photos of each year', () => {
  const photos = [{ year: 1970, s: 6 }, { year: 1972, s: 8 }, { year: 1972, s: 6 }, { year: 1972, s: 7 }, { year: 1972, s: 100 }];
  assert.deepEqual([...yearHolds(photos, p => p.s)], [[1970, 6], [1972, 21]]);
  assert.deepEqual([...yearHolds(photos, () => 6)], [[1970, 6], [1972, 18]]);
  assert.equal(yearHolds([], () => 6).size, 0);
});

test('soundHint: until unlocked and loaded; failed files say so', () => {
  assert.equal(soundHint({ running: false, files: 'loading' }), 'Zvuk: klikni na stenu');
  assert.equal(soundHint({ running: true, files: 'loading' }), 'Zvuk: načítava sa…');
  assert.equal(soundHint({ running: false, files: 'ready' }), 'Zvuk: klikni na stenu');
  assert.equal(soundHint({ running: true, files: 'ready' }), null);
  assert.equal(soundHint({ running: true, files: 'failed' }), 'Zvuk: súbory sa nenačítali');
  assert.equal(soundHint({ running: false, files: 'failed' }), 'Zvuk: súbory sa nenačítali');
});

test('parseManifest: the intro only when it has a file and a length', () => {
  const intro = { file: 'intro.mp3', seconds: 12.5, text: 'Úvod.' };
  assert.deepEqual(parseManifest({ intro })?.intro, intro);
  assert.deepEqual(parseManifest({ intro: { file: 'intro.mp3', seconds: 9 } })?.intro, { file: 'intro.mp3', seconds: 9, text: '' });
  for (const bad of [null, 'intro.mp3', { file: '', seconds: 3 }, { file: 'intro.mp3' }, { file: 'intro.mp3', seconds: 0 }, { seconds: 4 }]) {
    const m = parseManifest({ intro: bad, music: [] })!;
    assert.equal('intro' in m, false, JSON.stringify(bad));
  }
  assert.equal('intro' in parseManifest({})!, false);
});

test('keepClips: the intro stays only when it has decoded, with its decoded length', () => {
  const m: ShowManifest = { music: [], intro: { file: 'intro.mp3', seconds: 12, text: 'Úvod.' }, milestones: {}, photos: {} };
  assert.deepEqual(keepClips(m, f => (f === 'intro.mp3' ? 12.4 : null)).intro, { file: 'intro.mp3', seconds: 12.4, text: 'Úvod.' });
  assert.equal('intro' in keepClips(m, () => null), false);
  assert.equal('intro' in keepClips({ music: [], milestones: {}, photos: {} }, () => 3), false);
});

test('finaleSeconds: the flight of the guests when any fly in, and with the music also when none do', () => {
  const flight = 7.82; // GUEST_FINALE_SECONDS
  assert.equal(finaleSeconds(3, false, flight), flight); // a silent ceremony waits while its guests fly in …
  assert.equal(finaleSeconds(0, false, flight), 0); // … and with nobody to fly in it ends at once
  // with the music the empty finale lasts as long: the music fades where it was fitted, after its final chord
  // (production 2026-12-09, no guest lights: the fade began 7.8 s early)
  assert.equal(finaleSeconds(0, true, flight), flight);
  assert.equal(finaleSeconds(5, true, flight), flight);
});

test('voiceWait: the time left of the sentence speaking at the end, at most the longest sentence', () => {
  const m: ShowManifest = {
    music: [{ file: 'm.mp3', seconds: 276.6 }], // the music is no sentence
    intro: { file: 'intro.mp3', seconds: 17.76, text: 't' },
    milestones: { '2027': { file: 'm2027.mp3', seconds: 14.96, text: 't' } },
    photos: { p1: { file: 'p1.mp3', seconds: 7.12, caption: 'C', text: 't' } },
  };
  assert.equal(voiceWait(3.2, m), 3.2);
  assert.equal(voiceWait(40, m), 17.76); // never longer than anything spoken can last
  assert.equal(voiceWait(40, { music: m.music, milestones: m.milestones, photos: m.photos }), 14.96);
  assert.equal(voiceWait(40, { music: m.music, milestones: {}, photos: m.photos }), 7.12);
  for (const none of [0, -1, Number.NaN]) assert.equal(voiceWait(none, m), 0);
  assert.equal(voiceWait(3, null), 0); // no ceremony with sound: nothing was spoken
  assert.equal(voiceWait(3, { music: m.music, milestones: {}, photos: {} }), 0);
});

test('startedAtLabel: the time today, the date as well on another day', () => {
  const now = new Date(2026, 11, 9, 20, 0);
  assert.equal(startedAtLabel(new Date(2026, 11, 9, 14, 32).toISOString(), now), 'o 14:32');
  assert.equal(startedAtLabel(new Date(2026, 11, 8, 14, 32).toISOString(), now), '8. 12. o 14:32');
  assert.equal(startedAtLabel(new Date(2025, 11, 9, 14, 32).toISOString(), now), '9. 12. o 14:32'); // same day and month, another year
});
