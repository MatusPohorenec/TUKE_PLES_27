// npm test: a lost connection must not end the API (client.ts). No server needed: a connection is only made, not opened.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createConnection } from './client.ts';

const CONFIG = { server: 'localhost', port: 1433, database: 'x', user: 'x', password: 'x', encrypt: true, trustServerCertificate: true };

test('createConnection: an error after the connection ended is only logged', t => {
  const log = t.mock.method(console, 'error', () => {});
  const connection = createConnection(CONFIG);
  // tedious on a restart of SQL Server: „end" first (Kysely stops listening there), then the error
  connection.emit('end');
  assert.doesNotThrow(() => connection.emit('error', new Error('Connection lost - socket hang up')));
  assert.match(String(log.mock.calls[0]?.arguments[0]), /Connection lost - socket hang up/);
});
