// npm test: „Pridať do kalendára" on /onboarding: the calendar file, Google's link and which of them comes first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BALL_INFO } from '@ples/shared/constants';
import { BALL_ENTRY, BALL_FILE, BALL_ICS, GOOGLE_LINK } from '@ples/shared/calendar';
import { calendarLinks, savedHint } from './calendar.ts';

const file = readFileSync(new URL(`../../public${BALL_FILE}`, import.meta.url));
const lines = file.toString('utf8').split('\r\n');
/** The properties of the file as a calendar reads them: folded lines joined, escaped characters back. */
const properties = Object.fromEntries(file.toString('utf8').replace(/\r\n[ \t]/g, '').trimEnd().split('\r\n').map(line => {
  const colon = line.indexOf(':');
  return [line.slice(0, colon), line.slice(colon + 1).replace(/\\([nN,;\\])/g, (_, ch: string) => (/n/i.test(ch) ? '\n' : ch))];
}));

test('BALL_ENTRY: from the arrival to 5 in the morning in Košice, in UTC', () => {
  assert.equal(BALL_ENTRY.start, '20270123T171500Z');
  assert.equal(BALL_ENTRY.end, '20270124T040000Z');
});

test('BALL_ENTRY: says what the card on the page says, with plain spaces', () => {
  const plain = (text: string) => text.replaceAll('\u00a0', ' ');
  for (const text of [BALL_INFO.arrival, BALL_INFO.place, BALL_INFO.address, BALL_INFO.dressCode, BALL_INFO.dressCodeHint]) {
    assert.ok(BALL_ENTRY.text.includes(plain(text)), text);
  }
  assert.equal(BALL_ENTRY.place, 'DoubleTree by Hilton Košice, Hlavná 1, Košice');
  assert.doesNotMatch(Object.values(BALL_ENTRY).join(), /\u00a0/);
});

test('the calendar file on the web is the one in the guests\' mail, byte for byte', () => {
  assert.equal(file.toString('utf8'), BALL_ICS);
});

test('the calendar file says the same as BALL_ENTRY', () => {
  assert.deepEqual({
    title: properties.SUMMARY, start: properties.DTSTART, end: properties.DTEND, place: properties.LOCATION, text: properties.DESCRIPTION,
  }, BALL_ENTRY);
});

test('the calendar file is iCalendar as RFC 5545 wants it: CRLF, lines of at most 75 bytes, one event with an id', () => {
  assert.doesNotMatch(file.toString('utf8').replaceAll('\r\n', ''), /[\r\n]/);
  assert.equal(file.toString('utf8').charCodeAt(0), 'B'.charCodeAt(0)); // no byte order mark
  assert.deepEqual(lines.filter(line => Buffer.byteLength(line) > 75), []);
  assert.deepEqual(lines.slice(0, 2), ['BEGIN:VCALENDAR', 'VERSION:2.0']);
  assert.deepEqual(lines.slice(-3), ['END:VEVENT', 'END:VCALENDAR', '']);
  assert.equal(lines.filter(line => line === 'BEGIN:VEVENT').length, 1);
  assert.match(properties.UID!, /@srdcom\.tuke\.sk$/);
  assert.match(properties.DTSTAMP!, /^\d{8}T\d{6}Z$/);
  assert.match(properties.SEQUENCE!, /^\d+$/); // one more with every change: adding the file again then updates the entry
  assert.ok(properties.PRODID);
});

const PHONES = {
  android: 'Mozilla/5.0 (Linux; Android 15; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
};
const CHROME_ON_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/142.0.7444.77 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15';

test('calendarLinks: one button on a phone or tablet, to Google Calendar on Android, the file on an iPhone or iPad', () => {
  assert.deepEqual(calendarLinks(PHONES.android, 5), [{ label: 'Pridať do kalendára', href: GOOGLE_LINK }]);
  for (const userAgent of [PHONES.iphone, CHROME_ON_IPHONE, MAC]) { // iPadOS says it is a Mac, only its touch screen tells
    assert.deepEqual(calendarLinks(userAgent, 5), [{ label: 'Pridať do kalendára', href: BALL_FILE }], userAgent);
  }
});

test('calendarLinks: a computer does not tell which calendar its owner uses, so Google is beside the file', () => {
  for (const [userAgent, touchPoints] of [[PHONES.windows, 0], [PHONES.windows, 10], [MAC, 0]] as const) {
    assert.deepEqual(calendarLinks(userAgent, touchPoints),
      [{ label: 'Pridať do kalendára', href: BALL_FILE }, { label: 'Google Kalendár', href: GOOGLE_LINK }], userAgent);
  }
});

test('GOOGLE_LINK: the same entry, spaces as %20 (Google\'s iPhone app shows a + as a plus)', () => {
  assert.doesNotMatch(GOOGLE_LINK, /\+/);
  assert.match(GOOGLE_LINK, /^https:\/\/calendar\.google\.com\/calendar\/render\?/);
  assert.deepEqual(Object.fromEntries(new URL(GOOGLE_LINK).searchParams), {
    action: 'TEMPLATE', text: BALL_ENTRY.title, dates: `${BALL_ENTRY.start}/${BALL_ENTRY.end}`, ctz: 'Europe/Bratislava',
    location: BALL_ENTRY.place, details: BALL_ENTRY.text,
  });
});

test('savedHint: an iPhone or iPad that already has the ball offers only to delete it, the page says why', () => {
  const says = (device: string) => `Ponúka ${device} len vymazanie udalosti? Ples\u00a0už v\u00a0kalendári máš.`;
  assert.equal(savedHint(PHONES.iphone, 5), says('iPhone'));
  assert.equal(savedHint(CHROME_ON_IPHONE, 5), says('iPhone')); // the same view of the system
  assert.equal(savedHint(MAC, 5), says('iPad')); // iPadOS says it is a Mac, only its touch screen tells
});

test('savedHint: nothing on devices without that view', () => {
  assert.equal(savedHint(MAC, 0), null);
  assert.equal(savedHint(PHONES.android, 5), null);
  assert.equal(savedHint(PHONES.windows, 10), null); // a laptop with a touch screen
});
