// npm test: what the guest form says once a light or a photo was sent (the wall holds guests back until the opening ends).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CEREMONY_SECONDS } from '@ples/shared/constants';
import { lightSentCopy, photoSentCopy, waitsForOpening } from './sent.ts';

const T = Date.parse('2027-01-23T19:30:00Z');
const ago = (s: number) => new Date(T - s * 1000).toISOString();

test('waitsForOpening: guests wait for the end of the opening on the day of the ball and while it runs', () => {
  assert.equal(waitsForOpening('waiting', null, T), true); // Deň plesu: the wall shows the waiting picture
  assert.equal(waitsForOpening('started', ago(60), T), true); // the opening runs
  assert.equal(waitsForOpening('started', ago(CEREMONY_SECONDS - 1), T), true);
  assert.equal(waitsForOpening('started', ago(CEREMONY_SECONDS), T), false); // the ball: the API switches at the same moment
  assert.equal(waitsForOpening('started', null, T), false); // started without a time counts as the ball (nightState)
  assert.equal(waitsForOpening('off', null, T), false); // the lobby, or a ball without the opening
  assert.equal(waitsForOpening(undefined, undefined, T), false); // an API from before the opening
});

test('lightSentCopy: the light flies at once during the ball, after the opening on the day of the ball', () => {
  assert.deepEqual(lightSentCopy(1, false), { title: 'Tvoje svetlo letí na stenu', text: 'Pozri sa na zemeguľu, o pár sekúnd sa rozsvieti.' });
  assert.deepEqual(lightSentCopy(3, false), { title: 'Tvoje svetlá letia na stenu', text: 'Pozri sa na zemeguľu, o pár sekúnd sa rozsvietia.' });
  assert.deepEqual(lightSentCopy(1, true), { title: 'Tvoje svetlo je pripravené', text: 'Na stene sa rozsvieti po slávnostnom otvorení plesu.' });
  assert.deepEqual(lightSentCopy(2, true), { title: 'Tvoje svetlá sú pripravené', text: 'Na stene sa rozsvietia po slávnostnom otvorení plesu.' });
});

test('photoSentCopy: soon or once approved during the ball, after the opening on the day of the ball', () => {
  assert.deepEqual(photoSentCopy({ approved: true, place: true, waits: false }), { title: 'Fotka letí na stenu', text: 'O chvíľu sa objaví na stene pri svojom svetle.' });
  assert.deepEqual(photoSentCopy({ approved: true, place: false, waits: false }), { title: 'Fotka letí na stenu', text: 'O chvíľu sa objaví na stene.' });
  assert.deepEqual(photoSentCopy({ approved: false, place: true, waits: false }), { title: 'Fotka čaká na schválenie', text: 'Keď ju organizátori schvália, objaví sa na stene pri svojom svetle.' });
  assert.deepEqual(photoSentCopy({ approved: true, place: true, waits: true }), { title: 'Fotka je pripravená', text: 'Na stene sa objaví pri svojom svetle po slávnostnom otvorení plesu.' });
  assert.deepEqual(photoSentCopy({ approved: true, place: false, waits: true }), { title: 'Fotka je pripravená', text: 'Na stene sa objaví po slávnostnom otvorení plesu.' });
  assert.deepEqual(photoSentCopy({ approved: false, place: false, waits: true }), { title: 'Fotka čaká na schválenie', text: 'Keď ju organizátori schvália, objaví sa na stene po slávnostnom otvorení plesu.' });
});
