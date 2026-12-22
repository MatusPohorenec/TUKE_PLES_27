// npm test: which answers of the API are worth a mail, who gets which mail and what it says (notify.ts).
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { attendeeMail, createNotifier, failureMail, type Answer, type Confirmation } from './notify.ts';
import type { Group, Mail } from './emailer.ts';

const NOON = Date.UTC(2026, 11, 22, 11, 0, 0); // 12:00 in Košice

const refused = (over: Partial<Answer> = {}): Answer => ({
  registration: true, status: 409, code: 'onboarding_closed', request: 'POST /api/events/ples-2027/attendees',
  reasons: ['Potvrdzovanie účasti je uzavreté.'], guests: ['Skúšobný Hosť'], ...over,
});
const broken = (over: Partial<Answer> = {}): Answer => ({
  registration: false, status: 500, code: 'server_error', request: 'GET /api/events/ples-2027/live',
  reasons: ['Failed to connect to localhost:1433'], guests: [], ...over,
});
const confirmed = (over: Partial<Confirmation> = {}): Confirmation => ({
  id: 1, name: 'Skúšobný Hosť', companion: null, total: { registrations: 5, persons: 8 }, ...over,
});
const group = <T>(entry: T, count = 1, first = NOON, last = first): Group<T> => ({ entry, count, first, last });

test('failureMail: says who could not confirm, why, when (Košice time), how often and how the API answered', () => {
  const mail = failureMail([group(refused({ guests: ['Skúšobný Hosť', 'Iný Hosť'] }), 3, NOON, NOON + 125_000)]);
  assert.equal(mail.subject, 'Ples TUKE 2027: registrácia neprešla (3×)');
  assert.match(mail.html, /22\.\s12\.\s2026, 12:00:00\s–\s12:02:05 \(3×\)/);
  assert.match(mail.html, /Skúšobný Hosť, Iný Hosť/);
  assert.match(mail.html, /Potvrdzovanie účasti je uzavreté\./);
  assert.match(mail.html, /409 onboarding_closed · POST \/api\/events\/ples-2027\/attendees/);
});

test('failureMail: the subject adds up everything in the mail', () => {
  assert.equal(failureMail([group(broken(), 7), group(broken({ status: 503, code: 'database_down' }), 2)]).subject, 'Ples TUKE 2027: chyba servera (9×)');
  assert.equal(failureMail([group(broken())]).subject, 'Ples TUKE 2027: chyba servera');
});

test('failureMail: text that came with a request is shown as text, never as HTML', () => {
  const mail = failureMail([group(refused({ request: 'GET /api/<img/src=x>', reasons: ['<i>&"'], guests: ['<a href="x">Hosť</a>'] }))]);
  assert.doesNotMatch(mail.html, /<img|<i>|<a/);
  assert.match(mail.html, /\/api\/&lt;img\/src=x&gt;/);
  assert.match(mail.html, /&lt;i&gt;&amp;&quot;/);
  assert.match(mail.html, /&lt;a href=&quot;x&quot;&gt;Hosť&lt;\/a&gt;/);
});

test('attendeeMail: who confirmed, alone or with a companion, and the running total', () => {
  const alone = attendeeMail([group(confirmed())]);
  assert.equal(alone.subject, 'Ples TUKE 2027: nová registrácia (1 osoba)');
  assert.match(alone.html, /22\.\s12\.\s2026, 12:00 – Skúšobný Hosť</);
  assert.match(alone.html, /5 registrácií, 8 osôb/);
  const pair = attendeeMail([group(confirmed({ companion: 'Skúšobný Doprovod', total: { registrations: 2, persons: 3 } }))]);
  assert.equal(pair.subject, 'Ples TUKE 2027: nová registrácia (2 osoby)');
  assert.match(pair.html, /Skúšobný Hosť s doprovodom \(Skúšobný Doprovod\)/);
  assert.match(pair.html, /2 registrácie, 3 osoby/);
});

test('attendeeMail: registrations that came together share a mail, the total is the newest one', () => {
  const mail = attendeeMail([
    group(confirmed({ id: 1, name: 'Prvý Hosť', companion: 'Prvý Doprovod', total: { registrations: 1, persons: 2 } })),
    group(confirmed({ id: 2, name: 'Druhý Hosť', total: { registrations: 2, persons: 3 } }), 1, NOON + 60_000),
    group(confirmed({ id: 3, name: 'Tretí Hosť', companion: 'Tretí Doprovod', total: { registrations: 3, persons: 5 } }), 1, NOON + 120_000),
  ]);
  assert.equal(mail.subject, 'Ples TUKE 2027: 3 nové registrácie (5 osôb)');
  assert.match(mail.html, /12:00 – Prvý Hosť s doprovodom .*12:01 – Druhý Hosť<.*12:02 – Tretí Hosť s doprovodom /);
  assert.match(mail.html, /3 registrácie, 5 osôb/);
});

test('attendeeMail: without a total (the count failed) the mail still goes out', () => {
  const mail = attendeeMail([group(confirmed({ total: null }))]);
  assert.equal(mail.subject, 'Ples TUKE 2027: nová registrácia (1 osoba)');
  assert.doesNotMatch(mail.html, /Spolu/);
});

test('attendeeMail: names are shown as text, never as HTML, and never in the subject', () => {
  const mail = attendeeMail([group(confirmed({ name: '<b>Hosť</b>', companion: '<img src=x>' }))]);
  assert.doesNotMatch(mail.html, /<b>|<img/);
  assert.match(mail.html, /&lt;b&gt;Hosť&lt;\/b&gt; s doprovodom \(&lt;img src=x&gt;\)/);
  assert.doesNotMatch(mail.subject, /Hosť/);
});

test('attendeeMail: links the whole list in /admin when the address of the web is known', () => {
  assert.match(attendeeMail([group(confirmed())], 'https://ples.example.com').html, /href="https:\/\/ples\.example\.com\/admin\/"/);
  assert.doesNotMatch(attendeeMail([group(confirmed())]).html, /href/);
});

test('attendeeMail: the picture of the ball comes from the web, its text stays where a mail program hides pictures', () => {
  const { html } = attendeeMail([group(confirmed())], 'https://ples.example.com');
  assert.match(html, /<td bgcolor="#06103a"[^>]*><img src="https:\/\/ples\.example\.com\/mail\/hlavicka\.jpg" alt="Ples TUKE 2027" width="600" height="150"/);
  assert.ok(html.indexOf('<img') < html.indexOf('Potvrdená účasť'), 'above the text');
  assert.doesNotMatch(attendeeMail([group(confirmed())]).html, /<img/); // the address of the web is not known
  assert.doesNotMatch(failureMail([group(refused())]).html, /<img/);
});

const settle = () => new Promise(resolve => { setImmediate(resolve); });
const ENV = {
  EMAILER_URL: 'http://emailer.example.com', EMAILER_ACCOUNT: 'test',
  NOTIFY_ERRORS_TO: 'errors@example.com', NOTIFY_ATTENDEES_TO: 'attendees@example.com',
};

function notifying(t: TestContext, env: Record<string, string>) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: NOON });
  const mails: Mail[] = [];
  const notifier = createNotifier(env, async (_config, mail) => { mails.push(mail); });
  const tick = async (ms: number) => { t.mock.timers.tick(ms); await settle(); };
  return { notifier, mails, tick, to: () => mails.map(m => m.to) };
}

test('createNotifier: a failure goes to the errors address only, a registration to the attendees address only', async t => {
  const n = notifying(t, ENV);
  n.notifier.failure(refused());
  await n.tick(10_000);
  assert.deepEqual(n.to(), ['errors@example.com']);
  n.notifier.attendee(confirmed());
  await n.tick(0);
  assert.deepEqual(n.to(), ['errors@example.com', 'attendees@example.com']);
  await n.tick(3_600_000);
  assert.equal(n.mails.length, 2);
});

test('createNotifier: an outage polled by many pages is one mail with a count, the next one 10 minutes later', async t => {
  const n = notifying(t, ENV);
  for (let i = 0; i < 500; i++) n.notifier.failure(broken({ request: `GET /api/events/ples-2027/${i % 2 ? 'live' : 'summary'}` }));
  await n.tick(10_000);
  for (let i = 0; i < 90; i++) n.notifier.failure(broken());
  await n.tick(599_999);
  assert.deepEqual(n.mails.map(m => m.subject), ['Ples TUKE 2027: chyba servera (500×)']);
  await n.tick(1);
  assert.equal(n.mails[1]!.subject, 'Ples TUKE 2027: chyba servera (90×)');
});

test('createNotifier: the same answer to several guests is one entry with every name and reason once', async t => {
  const n = notifying(t, ENV);
  for (const [name, reason] of [['Prvý Hosť', 'x'], ['Druhý Hosť', 'x'], ['Prvý Hosť', 'y']] as const) {
    n.notifier.failure(refused({ status: 500, code: 'server_error', guests: [name], reasons: [reason] }));
  }
  await n.tick(10_000);
  assert.match(n.mails[0]!.html, /Prvý Hosť, Druhý Hosť<br>x<br>y<br>/);
  assert.equal(n.mails[0]!.html.match(/<li/g)?.length, 1);
});

test('createNotifier: thousands of invented names stay a short mail', async t => {
  const n = notifying(t, ENV);
  for (let i = 0; i < 5_000; i++) n.notifier.failure(refused({ guests: [`Hosť ${i} ${'x'.repeat(100)}`], reasons: [`${i} ${'y'.repeat(2_000)}`] }));
  await n.tick(10_000);
  assert.equal(n.mails[0]!.subject, 'Ples TUKE 2027: registrácia neprešla (5000×)');
  assert.match(n.mails[0]!.html, /Hosť 49 x+, …</);
  assert.ok(n.mails[0]!.html.length < 20_000, `${n.mails[0]!.html.length} characters`);
});

test('createNotifier: a registration that did not go through never waits behind a mail about the server', async t => {
  const n = notifying(t, ENV);
  n.notifier.failure(broken());
  await n.tick(10_000);
  n.notifier.failure(refused({ status: 500, code: 'server_error' }));
  n.notifier.failure(broken());
  await n.tick(10_000);
  assert.deepEqual(n.mails.map(m => m.subject), ['Ples TUKE 2027: chyba servera', 'Ples TUKE 2027: registrácia neprešla']);
});

test('createNotifier: a registration is mailed at once, those of the next minute share the next mail', async t => {
  const n = notifying(t, ENV);
  n.notifier.attendee(confirmed({ id: 1 }));
  await n.tick(0);
  n.notifier.attendee(confirmed({ id: 2 }));
  n.notifier.attendee(confirmed({ id: 3 }));
  await n.tick(59_999);
  assert.equal(n.mails.length, 1);
  await n.tick(1);
  assert.deepEqual(n.mails.map(m => m.subject), ['Ples TUKE 2027: nová registrácia (1 osoba)', 'Ples TUKE 2027: 2 nové registrácie (2 osoby)']);
});

test('createNotifier: every registration that did not go through is reported, whatever the reason', async t => {
  const n = notifying(t, ENV);
  for (const status of [400, 404, 409, 429, 500, 503]) n.notifier.failure(refused({ status }));
  await n.tick(10_000);
  assert.deepEqual(n.mails.map(m => m.subject), ['Ples TUKE 2027: registrácia neprešla (6×)']);
});

test('createNotifier: elsewhere only errors of the server, not the refusals of everyday use', async t => {
  const n = notifying(t, ENV);
  // a wrong admin password, an undo that came too late, lights while closed, too many lights
  for (const status of [400, 401, 403, 404, 409, 429]) n.notifier.failure(broken({ status }));
  await n.tick(3_600_000);
  assert.equal(n.mails.length, 0);
  for (const status of [500, 502, 503]) n.notifier.failure(broken({ status }));
  await n.tick(10_000);
  assert.deepEqual(n.mails.map(m => m.subject), ['Ples TUKE 2027: chyba servera (3×)']);
});

test('createNotifier: each kind is on only with its address, and nothing is without the emailer', async t => {
  const n = notifying(t, { ...ENV, NOTIFY_ATTENDEES_TO: '' });
  assert.deepEqual(n.notifier.on, { errors: true, attendees: false });
  n.notifier.attendee(confirmed());
  await n.tick(3_600_000);
  assert.deepEqual(n.mails, []);
  assert.deepEqual(createNotifier({ ...ENV, EMAILER_URL: '' }).on, { errors: false, attendees: false });
  assert.deepEqual(createNotifier({}).on, { errors: false, attendees: false });
});
