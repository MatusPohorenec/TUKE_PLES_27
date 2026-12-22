// npm test: the mails about errors end to end inside the API: a request, its answer, the mail an emailer gets (app.ts).
// No database here: the venues are not configured, so a confirmation of attendance ends in 503.
import { after, before, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

const taken: { to: string; subject: string; body: string }[] = [];
const log: string[] = [];
const emailer = createServer((req, res) => {
  let text = '';
  req.setEncoding('utf8').on('data', chunk => { text += chunk; }).on('end', () => {
    taken.push(JSON.parse(text));
    res.end();
    emailer.emit('taken');
  });
});
let app: typeof import('./app.ts').app;

before(async () => {
  await new Promise<void>(ready => { emailer.listen(0, '127.0.0.1', ready); });
  for (const name of Object.keys(process.env)) if (/^(MSSQL|EMAILER|NOTIFY)_/.test(name)) delete process.env[name];
  Object.assign(process.env, {
    EMAILER_URL: `http://127.0.0.1:${(emailer.address() as AddressInfo).port}`, EMAILER_ACCOUNT: 'test',
    NOTIFY_ERRORS_TO: 'errors@example.com', NOTIFY_ATTENDEES_TO: 'attendees@example.com',
  });
  ({ app } = await import('./app.ts'));
  mock.method(console, 'error', (...line: unknown[]) => { log.push(line.map(String).join(' ')); });
});
after(() => { emailer.closeAllConnections(); emailer.close(); });

const confirm = (path: string, name: string) => app.request(path, {
  method: 'POST', headers: { 'content-type': 'application/json', 'x-device-id': '0123456789abcdef' },
  body: JSON.stringify({ name, affiliation: 'FEI TUKE' }),
});

test('a confirmation that did not go through is mailed with the guest\'s name, a server error by itself, the log names nobody', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  assert.equal((await confirm('/api/events/ples-2027/attendees', 'Skúšobný Hosť')).status, 503);
  assert.equal((await app.request('/api/admin/login', { method: 'POST', body: '{}' })).status, 503);
  // everyday refusals and strangers' addresses stay in the log only
  assert.equal((await confirm('/api/nothing-here', 'Skúšobný Hosť')).status, 404);
  mock.timers.tick(10_000);
  while (taken.length < 2) await once(emailer, 'taken', { signal: AbortSignal.timeout(2_000) }); // (a timer the mock leaves alone)
  mock.timers.reset();
  assert.deepEqual(taken.map(m => m.to), ['errors@example.com', 'errors@example.com']);
  const [registration, server] = taken.sort((a, b) => b.subject.localeCompare(a.subject, 'sk'));
  assert.equal(registration!.subject, 'Ples TUKE 2027: registrácia neprešla');
  assert.match(registration!.body, /503 database_missing · POST \/api\/events\/ples-2027\/attendees/);
  assert.match(registration!.body, /Skúšobný Hosť/);
  assert.equal(server!.subject, 'Ples TUKE 2027: chyba servera');
  assert.match(server!.body, /503 database_missing · POST \/api\/admin\/login/);
  assert.doesNotMatch(server!.body, /Skúšobný|nothing-here/);
  assert.match(log.join('\n'), /503 POST \/api\/events\/ples-2027\/attendees database_missing/);
  assert.doesNotMatch(log.join('\n'), /Skúšobný|FEI/);
});

test('/health says which mails are on, never to whom', async () => {
  const health = await (await app.request('/api/health')).json() as { notifications: unknown };
  assert.deepEqual(health.notifications, { errors: true, attendees: true, guests: true });
  assert.doesNotMatch(JSON.stringify(health), /example\.com/);
});
