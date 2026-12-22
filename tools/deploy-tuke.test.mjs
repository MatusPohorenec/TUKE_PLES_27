import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkFiles, iniOf, listingOf, parseAccounts, webStages } from './deploy-tuke.mjs';

const ACCOUNTS = '\uFEFFftp.example.com\r\n\r\nTeam-ball_FE  s%41^t;[1]\r\n\r\nTeam-ball_BE\t_two words\r\n';

test('the accounts file: a host, then <name>_FE and <name>_BE with their passwords', () => {
  assert.deepEqual(parseAccounts(ACCOUNTS), {
    host: 'ftp.example.com',
    web: { user: 'Team-ball_FE', password: 's%41^t;[1]' },
    api: { user: 'Team-ball_BE', password: '_two words' },
  });
});

test('an accounts file with something missing: the error says what, never what the file holds', () => {
  const failure = (text, missing) => assert.throws(() => parseAccounts(text), e => missing.test(e.message) && !/hunter2|Team/.test(e.message));
  failure('ftp.example.com\nTeam-ball_FE hunter2\n', /_BE/);
  failure('ftp.example.com\nTeam-ball_BE hunter2\n', /_FE/);
  failure('Team-ball_FE hunter2\nTeam-ball_BE hunter2\n', /server/);
  failure('ftp.example.com\nTeam-ball_FE\nTeam-ball_BE hunter2\n', /_FE/);
});

test('WinSCP settings: both sites with explicit TLS, every odd character escaped', () => {
  const ini = iniOf(parseAccounts(ACCOUNTS));
  assert.match(ini, /^\[Sessions\\ples-web\]\r\nHostName=ftp%2Eexample%2Ecom\r\nPortNumber=21\r\nUserName=Team%2Dball%5FFE\r\nFSProtocol=5\r\nFtps=3\r\nPasswordPlain=s%2541%5Et%3B%5B1%5D\r\n/m);
  assert.match(ini, /^\[Sessions\\ples-api\]\r\n[^[]*PasswordPlain=%5Ftwo%20words\r\n/m);
});

test('the pages go up after everything they load, build.txt last', () => {
  assert.deepEqual(webStages(['assets/index-1.js', 'build.txt', 'index.html', 'mapa/index.html', 'audio/m1952.mp3']), [
    ['assets/index-1.js', 'audio/m1952.mp3'],
    ['index.html', 'mapa/index.html'],
    ['build.txt'],
  ]);
  assert.deepEqual(webStages(['index.html']), [['index.html']]);
});

test('a build that would overwrite the settings of the server is refused', () => {
  assert.doesNotThrow(() => checkFiles(['app.js', 'App_Data/.env.example']));
  assert.throws(() => checkFiles(['app.js', 'App_Data/.env']), /App_Data\/\.env/);
  assert.throws(() => checkFiles(['index.html', 'web.config']), /web\.config/);
  assert.throws(() => checkFiles(['mapa/Web.Config']), /Web\.Config/);
});

test('the listing WinSCP prints: names with their sizes, folders without', () => {
  const files = listingOf(`Session started.
Active session: [1] ples-api
D---------   0                           0              ..
D---------   0                           0 Dec 22  8:48 2026 App_Data
----------   0                     4686125 Dec 22  8:48 2026 api.mjs
----------   0                          15 Dec  2 18:08:01 2026 a name.txt
`);
  assert.deepEqual([...files], [['App_Data', null], ['api.mjs', 4686125], ['a name.txt', 15]]);
});
