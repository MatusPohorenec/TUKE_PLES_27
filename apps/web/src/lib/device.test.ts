// npm test: every browser gets a device id the API accepts, also where crypto.randomUUID is missing (plain http on
// the local network, browsers before 2022).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newDeviceId } from './device.ts';

const API_FORMAT = /^[0-9a-f-]{16,64}$/i; // deviceHash in apps/api/src/lib/security.ts
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test('uses crypto.randomUUID where the browser has it', () => {
  const fake = { randomUUID: () => '11111111-2222-4333-8444-555555555555', getRandomValues: () => { throw new Error('unused'); } };
  assert.equal(newDeviceId(fake as unknown as Crypto), '11111111-2222-4333-8444-555555555555');
});

test('falls back to getRandomValues without crypto.randomUUID (insecure context)', () => {
  const fake = { getRandomValues: (a: Uint8Array<ArrayBuffer>) => crypto.getRandomValues(a) };
  const ids = new Set<string>();
  for (let i = 0; i < 200; i++) {
    const id = newDeviceId(fake as unknown as Crypto);
    assert.match(id, API_FORMAT);
    assert.match(id, UUID_V4);
    ids.add(id);
  }
  assert.equal(ids.size, 200);
});
