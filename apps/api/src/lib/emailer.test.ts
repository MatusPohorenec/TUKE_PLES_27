// npm test: the client of TUKE's emailer against a real HTTP server, and the collector that turns many events into few
// mails and keeps what the emailer did not take (emailer.ts).
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { NotTaken, collector, emailerConfig, sendMail, type Group } from './emailer.ts';

const MIN = 60_000;
const MAIL = { to: 'errors@example.com', subject: 'Skúška ľščťž', html: '<p>áéí</p>' };

/** What a request carries: JSON, or a form with its file as { name, type, content }. */
async function bodyOf(type: string | undefined, bytes: Buffer): Promise<unknown> {
  if (!bytes.length) return null;
  if (!type?.startsWith('multipart/form-data')) return JSON.parse(bytes.toString('utf8'));
  const form = await new Response(bytes, { headers: { 'content-type': type } }).formData();
  return Object.fromEntries(await Promise.all([...form].map(async ([name, value]) => [
    name, typeof value === 'string' ? value : { name: value.name, type: value.type, content: await value.text() },
  ])));
}

/** An emailer of our own on a free port: answers as told and keeps what it was sent. */
async function fakeEmailer(t: TestContext, answer: (res: ServerResponse) => void) {
  const got: { method?: string; url?: string; type?: string; body: unknown }[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk)).on('end', async () => {
      const type = req.headers['content-type'];
      got.push({ method: req.method, url: req.url, type, body: await bodyOf(type, Buffer.concat(chunks)) });
      answer(res);
    });
  });
  await new Promise<void>(ready => { server.listen(0, '127.0.0.1', ready); });
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { config: { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, account: 'test' }, got };
}

test('emailerConfig: off unless both the address of the emailer and a sender account are set', () => {
  assert.equal(emailerConfig({}), null);
  assert.equal(emailerConfig({ EMAILER_URL: 'https://emailer.example.com' }), null);
  assert.equal(emailerConfig({ EMAILER_ACCOUNT: 'test' }), null);
  assert.deepEqual(emailerConfig({ EMAILER_URL: 'https://emailer.example.com/', EMAILER_ACCOUNT: 'test' }),
    { url: 'https://emailer.example.com', account: 'test' });
});

test('sendMail: hands the mail over the way the emailer takes it (EmailQueueRequest)', async t => {
  const emailer = await fakeEmailer(t, res => res.end());
  await sendMail(emailer.config, MAIL);
  assert.deepEqual(emailer.got, [{
    method: 'POST', url: '/api/Email/create', type: 'application/json',
    body: {
      to: 'errors@example.com', subject: 'Skúška ľščťž', body: '<p>áéí</p>', isBodyHtml: true, isHighPriority: false,
      emailAccountCode: 'test', appCode: 'PLES-2027',
    },
  }]);
});

test('sendMail: an address for the answers goes along only when there is one', async t => {
  const emailer = await fakeEmailer(t, res => res.end());
  await sendMail(emailer.config, { ...MAIL, replyTo: 'organisers@example.com' });
  await sendMail(emailer.config, MAIL);
  const [withOne, without] = emailer.got.map(got => got.body as Record<string, unknown>);
  assert.equal(withOne!.replyTo, 'organisers@example.com');
  assert.ok(!('replyTo' in without!));
});

test('sendMail: a mail with a file goes as the form the emailer takes files in (EmailQueueWithAttachmentRequest)', async t => {
  const emailer = await fakeEmailer(t, res => res.end());
  const file = { name: 'Skuska 1.ics', type: 'text/calendar', content: 'BEGIN:VCALENDAR\r\nSUMMARY:Košice\r\n' };
  await sendMail(emailer.config, { ...MAIL, file });
  await sendMail(emailer.config, { ...MAIL, file, replyTo: 'organisers@example.com' });
  const [silent, answered] = emailer.got;
  assert.equal(silent!.method, 'POST');
  assert.equal(silent!.url, '/api/Email/create-including-attachment');
  assert.deepEqual(silent!.body, {
    To: 'errors@example.com', Subject: 'Skúška ľščťž', Body: '<p>áéí</p>', IsBodyHtml: 'true', IsHighPriority: 'false',
    EmailAccountCode: 'test', AppCode: 'PLES-2027', OriginalFileName: 'Skuska 1.ics', File: file,
  });
  assert.equal((answered!.body as Record<string, unknown>).ReplyTo, 'organisers@example.com');
});

test('sendMail: a refused mail is an error with the emailer\'s own words and its status', async t => {
  const emailer = await fakeEmailer(t, res => { res.statusCode = 400; res.end('Email Failed'); });
  await assert.rejects(sendMail(emailer.config, MAIL), (err: unknown) => {
    assert.ok(err instanceof NotTaken);
    assert.equal(err.status, 400);
    assert.match(err.message, /400 Email Failed/);
    return true;
  });
});

test('sendMail: a redirect is an error (followed as a GET it would look like a mail that was taken)', async t => {
  const emailer = await fakeEmailer(t, res => { res.writeHead(emailer.got.length === 1 ? 301 : 200, { location: '/' }); res.end(); });
  await assert.rejects(sendMail(emailer.config, MAIL));
  assert.equal(emailer.got.length, 1);
});

test('sendMail: gives up on an emailer that never answers', async t => {
  const emailer = await fakeEmailer(t, () => {});
  await assert.rejects(sendMail(emailer.config, MAIL, 50), /timeout/i);
});

/** Lets the promises of a send settle (setImmediate stays real when setTimeout and Date are mocked). */
const settle = () => new Promise(resolve => { setImmediate(resolve); });

/** A collector on a mocked clock that starts at 0, with the mails it sent and the moments it tried. */
function collecting(t: TestContext, send: (groups: Group<string>[]) => Promise<void> = async () => {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  const tries: number[] = [];
  const mails: Record<string, number>[] = [];
  const failed: string[] = [];
  const add = collector<string>({
    key: entry => entry, gatherMs: 10_000, everyMs: 10 * MIN, retryMs: MIN,
    send: async groups => {
      tries.push(Date.now());
      await send(groups);
      mails.push(Object.fromEntries(groups.map(g => [g.entry, g.count])));
    },
    onError: (err, retryMs) => failed.push(`${(err as Error).message}, again in ${retryMs / 1000} s`),
  });
  const tick = async (ms: number) => { t.mock.timers.tick(ms); await settle(); };
  return { add, tick, tries, mails, failed };
}

test('collector: the first mail waits gatherMs for what comes with it and counts equal entries', async t => {
  const groups: Group<string>[] = [];
  const c = collecting(t, async list => { groups.push(...list); });
  c.add('a');
  await c.tick(4_000);
  c.add('b');
  c.add('a');
  await c.tick(5_999);
  assert.deepEqual(c.tries, []);
  await c.tick(1);
  assert.deepEqual(c.tries, [10_000]);
  assert.deepEqual(groups, [{ entry: 'a', count: 2, first: 0, last: 4_000 }, { entry: 'b', count: 1, first: 4_000, last: 4_000 }]);
});

test('collector: what comes later goes out together, one mail per everyMs at most', async t => {
  const c = collecting(t);
  c.add('a');
  await c.tick(10_000);
  c.add('b');
  await c.tick(5 * MIN);
  c.add('c');
  c.add('b');
  await c.tick(5 * MIN - 1);
  assert.deepEqual(c.mails, [{ a: 1 }]);
  await c.tick(1);
  assert.deepEqual(c.mails, [{ a: 1 }, { b: 2, c: 1 }]);
  assert.deepEqual(c.tries, [10_000, 10_000 + 10 * MIN]);
});

test('collector: after a quiet spell a new entry waits only gatherMs again', async t => {
  const c = collecting(t);
  c.add('a');
  await c.tick(10_000);
  await c.tick(60 * MIN);
  c.add('a');
  await c.tick(10_000);
  assert.deepEqual(c.tries, [10_000, 60 * MIN + 20_000]);
});

test('collector: a mail that was not taken is tried again, longer and longer apart, with what came meanwhile', async t => {
  let down = true;
  const c = collecting(t, async () => { if (down) throw new Error('emailer down'); });
  c.add('a');
  await c.tick(10_000);
  c.add('a');
  c.add('b');
  await c.tick(MIN);
  down = false;
  await c.tick(2 * MIN);
  assert.deepEqual(c.tries, [10_000, 10_000 + MIN, 10_000 + 3 * MIN]);
  assert.deepEqual(c.failed, ['emailer down, again in 60 s', 'emailer down, again in 120 s']);
  assert.deepEqual(c.mails, [{ a: 2, b: 1 }]);
  await c.tick(60 * MIN);
  assert.equal(c.tries.length, 3);
});

test('collector: equal entries merge in the order they came, also with those of a mail that was not taken', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  const tries: Group<string>[][] = [];
  let refuse = () => {};
  const add = collector<string>({
    key: () => 'same', merge: (older, newer) => older + newer, gatherMs: 10_000, everyMs: 10 * MIN, retryMs: MIN, onError: () => {},
    send: groups => {
      tries.push(groups);
      return tries.length > 1 ? Promise.resolve() : new Promise((_, reject) => { refuse = () => reject(new Error('emailer down')); });
    },
  });
  add('a');
  add('b');
  t.mock.timers.tick(10_000);
  add('c'); // the mail with a and b is on its way
  refuse();
  await settle();
  add('d');
  t.mock.timers.tick(MIN);
  assert.deepEqual(tries.map(groups => groups.map(g => [g.entry, g.count])), [[['ab', 2]], [['abcd', 4]]]);
});

test('collector: an entry that comes while a mail is on its way waits for the next one', async t => {
  let taken = () => {};
  const c = collecting(t, () => new Promise<void>(resolve => { taken = resolve; }));
  c.add('a');
  await c.tick(10_000);
  c.add('a');
  c.add('b');
  taken();
  await settle();
  await c.tick(10 * MIN);
  taken();
  await settle();
  assert.deepEqual(c.mails, [{ a: 1 }, { a: 1, b: 1 }]);
});
