// npm test: the mail a guest gets for a confirmed attendance, how many may leave in a day, and the loop that sends what
// waits in the database (guestmail.ts).
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { BALL_ENTRY, BALL_ICS, BALL_INFO } from '@ples/shared';
import { NotTaken } from './emailer.ts';
import { createGuestMails, guestMail, outbox, within, type Guest } from './guestmail.ts';

const WEB = 'https://ples.example.com';
const guest = (over: Partial<Guest> = {}): Guest => ({ id: 1, name: 'Skúšobný Hosť', companion: null, email: 'guest@example.com', ...over });
/** The mail as a person reads it: no tags, plain spaces. */
const text = (html: string) => html.replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/(?:\s|&nbsp;)+/g, ' ');

test('guestMail: goes to the guest and confirms who is coming, the name only in the text', () => {
  const alone = guestMail(guest({ name: 'prof. Ing. Skúšobný Hosť, PhD.' }), WEB);
  assert.equal(alone.to, 'guest@example.com');
  assert.equal(alone.subject, 'Ples TUKE 2027: potvrdenie účasti');
  assert.match(text(alone.html), /Potvrdzujeme účasť: prof\. Ing\. Skúšobný Hosť, PhD\. /);
  const pair = guestMail(guest({ companion: 'Skúšobný Doprovod' }), WEB);
  assert.match(text(pair.html), /Potvrdzujeme účasť: Skúšobný Hosť s doprovodom \(Skúšobný Doprovod\)/);
});

test('guestMail: carries the basics of the ball that the page shows', () => {
  const { html } = guestMail(guest(), WEB);
  for (const fact of [BALL_INFO.date, BALL_INFO.arrival, BALL_INFO.place, BALL_INFO.address, BALL_INFO.dressCode, BALL_INFO.dressCodeHint]) {
    assert.ok(html.includes(fact), fact);
  }
  assert.ok(html.includes(`href="${BALL_INFO.mapUrl.replaceAll('&', '&amp;')}"`), 'the map');
});

test('guestMail: three ways into a calendar: Google\'s link for Android, the file on the web for iOS, the file in the mail for Outlook', () => {
  const { html, file } = guestMail(guest(), WEB);
  assert.match(html, /<a href="https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE&amp;[^"]*"[^>]*>Android<\/a>/);
  assert.match(html, /<a href="https:\/\/ples\.example\.com\/ples-tuke-2027\.ics"[^>]*>iOS<\/a>/);
  assert.match(text(html), /V Outlooku otvorte prílohu Ples TUKE 2027\.ics\./);
  assert.deepEqual(file, { name: 'Ples TUKE 2027.ics', type: 'text/calendar', content: BALL_ICS });
  // the same evening in both that the mail itself carries (npm test compares the file on the web with BALL_ICS)
  assert.ok(html.includes(encodeURIComponent(`${BALL_ENTRY.start}/${BALL_ENTRY.end}`)), 'Google');
  assert.ok(file!.content.includes(`\r\nDTSTART:${BALL_ENTRY.start}\r\nDTEND:${BALL_ENTRY.end}\r\n`), 'the file');
  // the address of the web is not known: Google and the file in the mail work without it
  const bare = guestMail(guest());
  assert.match(bare.html, /href="https:\/\/calendar\.google\.com/);
  assert.doesNotMatch(bare.html, /iOS|\.ics"/);
  assert.deepEqual(bare.file, file);
});

test('guestMail: the picture comes from the web', () => {
  const { html } = guestMail(guest(), WEB);
  // Outlook on a computer keeps a frame as high as the picture while it hides it, so there the letter comes first
  const outlook = html.replace(/<!--\[if !mso\]>.*?<!--<!\[endif\]-->/, '');
  assert.match(outlook, /Dobrý deň.*<img src="https:\/\/ples\.example\.com\/mail\/potvrdenie\.jpg" [^>]*width="600" height="932"/);
  const others = html.replaceAll(/<!--\[if mso\]>.*?<!\[endif\]-->/g, '');
  assert.match(others, /<img src="https:\/\/ples\.example\.com\/mail\/potvrdenie\.jpg" [^>]*width="600" style=.*Dobrý deň/);
  for (const seen of [outlook, others]) assert.equal(seen.match(/<img /g)?.length, 1);
  assert.doesNotMatch(guestMail(guest()).html, /<img/);
});

test('guestMail: asks for an answer only where somebody reads it', () => {
  const answered = guestMail(guest(), WEB, 'organisers@example.com');
  assert.equal(answered.replyTo, 'organisers@example.com');
  assert.match(text(answered.html), /odpovedzte na tento e-mail/);
  const automatic = guestMail(guest(), WEB);
  assert.equal(automatic.replyTo, undefined);
  assert.match(text(automatic.html), /neodpovedajte/);
});

test('guestMail: anybody may type anything as a name, so it never becomes HTML, a link or a number to call', () => {
  const said = (name: string, companion: string | null = null) => text(guestMail(guest({ name, companion }), WEB).html);
  // a mail program would turn www.evil.example into a link
  assert.match(said('Ján www.evil.example'), /Potvrdzujeme účasť: Ján www\. evil\. example /);
  assert.match(said('Dr.h.c. Ján Novák'), /Potvrdzujeme účasť: Dr\. h\. c\. Ján Novák /);
  assert.match(said("Zoë O'Neil-Nováková / Eva & Ján + deti"), /Zoë O'Neil-Nováková \/ Eva &amp; Ján \+ deti/);
  assert.match(said('Seán O´Brien (hosť)'), /Seán O´Brien \(hosť\)/); // the apostrophe of a Slovak keyboard
  for (const name of ['<b>Hosť</b>', 'Hosť https://evil.example', 'volajte 0900 123 456', 'evil@example.com', 'Hosť „výhra"!']) {
    for (const mail of [said(name), said('Skúšobný Hosť', name)]) {
      assert.match(mail, /Vašu účasť na plese potvrdzujeme/, name);
      assert.doesNotMatch(mail, /Hosť|evil|0900/, name);
    }
  }
});

test('within: so many mails a day in all and to one address, the rest waits', () => {
  const to = (...addresses: string[]) => addresses.map((email, i) => guest({ id: i + 1, email }));
  const ids = (list: Guest[]) => list.map(g => g.id);
  const limits = { all: 4, address: 2 };
  assert.deepEqual(within(to('a@x.sk', 'b@x.sk'), [], limits), { now: to('a@x.sk', 'b@x.sk'), held: 0 });
  // one address in any spelling
  const one = within(to('a@x.sk', 'A@x.sk', 'a@X.sk', 'b@x.sk'), [], limits);
  assert.deepEqual([ids(one.now), one.held], [[1, 2, 4], 1]);
  // what has left within the day counts too
  const later = within(to('a@x.sk', 'b@x.sk', 'c@x.sk'), ['a@x.sk', 'a@x.sk'], limits);
  assert.deepEqual([ids(later.now), later.held], [[2, 3], 1]);
  const full = within(to('a@x.sk'), ['b@x.sk', 'c@x.sk', 'd@x.sk', 'e@x.sk'], limits);
  assert.deepEqual([ids(full.now), full.held], [[], 1]);
});

test('createGuestMails: on with the emailer, quiet without it', () => {
  const off = createGuestMails({ EMAILER_URL: 'http://emailer.example.com' });
  assert.equal(off.on, false);
  off.look();
  assert.equal(createGuestMails({ EMAILER_URL: 'http://emailer.example.com', EMAILER_ACCOUNT: 'test' }).on, true);
});

const MIN = 60_000;
/** Lets the promises of a round settle (setImmediate stays real when setTimeout is mocked). */
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(resolve => { setImmediate(resolve); }); };

/** An outbox over a table of our own; `send` and `record` may be told to fail. */
function sending(t: TestContext, rows: Guest[]) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const s = {
    rows: rows.map(row => ({ ...row, mailed: false })),
    held: 0,
    sent: [] as string[],
    retries: [] as number[],
    problems: [] as string[],
    reads: 0,
    read: async () => {},
    send: async (_guest: Guest) => {},
    record: async (_guest: Guest) => {},
    look: () => {},
    tick: async (ms: number) => { t.mock.timers.tick(ms); await settle(); },
  };
  s.look = outbox({
    waiting: async () => {
      s.reads++;
      await s.read();
      return { now: s.rows.filter(row => !row.mailed).map(({ mailed: _, ...row }) => row), held: s.held };
    },
    send: async g => { await s.send(g); s.sent.push(g.email); },
    taken: async g => {
      await s.record(g);
      for (const row of s.rows) if (row.id === g.id && row.email === g.email) row.mailed = true;
    },
    onProblem: (err, retryMs) => { s.problems.push((err as Error).message); s.retries.push(retryMs / MIN); },
  });
  return s;
}
const three = () => [1, 2, 3].map(id => guest({ id, email: `g${id}@example.com` }));

test('outbox: sends what waits, the oldest first and each once, then rests', async t => {
  const s = sending(t, three());
  s.look();
  await settle();
  assert.deepEqual(s.sent, ['g1@example.com', 'g2@example.com', 'g3@example.com']);
  await s.tick(24 * 60 * MIN);
  assert.deepEqual([s.sent.length, s.reads, s.problems], [3, 1, []]);
});

test('outbox: a guest who confirms while mails are on their way gets one too, nobody gets two', async t => {
  const s = sending(t, three());
  let release = () => {};
  s.send = async g => { if (g.id === 2) await new Promise<void>(resolve => { release = resolve; }); };
  s.look();
  await settle();
  s.rows.push({ ...guest({ id: 4, email: 'g4@example.com' }), mailed: false });
  s.look();
  s.look();
  await settle();
  assert.deepEqual(s.sent, ['g1@example.com']);
  release();
  await settle();
  assert.deepEqual(s.sent, ['g1@example.com', 'g2@example.com', 'g3@example.com', 'g4@example.com']);
  assert.equal(s.reads, 2);
});

test('outbox: with the emailer down it waits 1, 2, 4 … at most 60 minutes, a new guest makes it try at once', async t => {
  const s = sending(t, three());
  let tries = 0;
  s.send = async () => { tries++; throw new Error('fetch failed'); };
  s.look();
  await settle();
  assert.equal(tries, 1); // the others would only wait for the same failure
  for (const minutes of [1, 2, 4, 8, 16, 32, 60, 60]) await s.tick(minutes * MIN);
  assert.equal(tries, 9);
  assert.deepEqual(s.retries, [1, 2, 4, 8, 16, 32, 60, 60, 60]);
  s.send = async () => {};
  s.look();
  await settle();
  assert.equal(s.sent.length, 3);
  // well again: the next failure starts from a minute
  s.rows.push({ ...guest({ id: 4, email: 'g4@example.com' }), mailed: false });
  s.send = async () => { throw new Error('fetch failed'); };
  s.look();
  await settle();
  assert.equal(s.retries.at(-1), 1);
});

test('outbox: an address the emailer refuses does not hold up the others', async t => {
  const s = sending(t, three());
  s.send = async g => { if (g.id === 1) throw new NotTaken(400, 'Email Failed'); };
  s.look();
  await settle();
  assert.deepEqual(s.sent, ['g2@example.com', 'g3@example.com']);
  assert.deepEqual([s.problems, s.retries], [['the emailer answered 400 Email Failed'], [1]]);
  // corrected in /admin
  s.rows[0]!.email = 'right@example.com';
  s.send = async () => {};
  s.look();
  await settle();
  assert.deepEqual(s.sent, ['g2@example.com', 'g3@example.com', 'right@example.com']);
});

test('outbox: an emailer with an error of its own (5xx) counts as down', async t => {
  const s = sending(t, three());
  let tries = 0;
  s.send = async () => { tries++; throw new NotTaken(503, 'Service Unavailable'); };
  s.look();
  await settle();
  assert.equal(tries, 1);
});

test('outbox: a mail that was taken but could not be recorded is recorded later, never sent twice', async t => {
  const s = sending(t, three());
  s.record = async g => { if (g.id === 1) throw new Error('the transaction log is full'); };
  s.look();
  await settle();
  assert.deepEqual(s.sent, ['g1@example.com']);
  s.record = async () => {};
  await s.tick(MIN);
  assert.deepEqual(s.sent, ['g1@example.com', 'g2@example.com', 'g3@example.com']);
  assert.ok(s.rows.every(row => row.mailed));
});

test('outbox: a database that does not answer is asked again', async t => {
  const s = sending(t, three());
  s.read = async () => { throw new Error('Failed to connect to localhost:1433'); };
  s.look();
  await settle();
  assert.deepEqual([s.sent, s.retries], [[], [1]]);
  s.read = async () => {};
  await s.tick(MIN);
  assert.equal(s.sent.length, 3);
});

test('outbox: what the limits of the day hold back is looked at again', async t => {
  const s = sending(t, []);
  s.held = 5;
  s.look();
  await settle();
  assert.match(s.problems[0]!, /5/);
  s.held = 0;
  s.rows.push(...three().map(row => ({ ...row, mailed: false })));
  await s.tick(MIN);
  assert.equal(s.sent.length, 3);
});
