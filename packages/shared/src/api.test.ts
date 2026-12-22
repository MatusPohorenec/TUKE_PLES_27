// npm test: what a confirmation of attendance may carry (api.ts), above all the address its mail goes to.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AttendeeSchema } from './api.ts';

const GUEST = { name: 'Skúšobný Hosť', affiliation: 'FEI TUKE' };
const parsed = (email: string) => AttendeeSchema.safeParse({ ...GUEST, email });

const GOOD = [
  'jan.novak@example.com', 'Jan.Novak@Example.COM', 'j@a-b.example', "o'neil+ples@mail.example.co", 'jan_novak-2@x.example',
  '123@example.com', `${'a'.repeat(64)}@example.com`,
];

test('AttendeeSchema: a form opened before the address was asked for still confirms', () => {
  assert.deepEqual(AttendeeSchema.parse(GUEST), GUEST);
});

test('AttendeeSchema: takes ordinary addresses, without the space a phone keyboard adds', () => {
  assert.equal(parsed(' jan.novak@example.com ').data?.email, 'jan.novak@example.com');
  for (const email of GOOD) assert.equal(parsed(email).data?.email, email);
});

test('AttendeeSchema: refuses what is no single address', () => {
  for (const email of [
    '', 'jan.novak', 'jan novak@example.com', 'jan@example', 'jan@@example.com', 'jan..novak@example.com', '.jan@example.com',
    'jan.@example.com', 'jan@example..com', 'jan@-example.com', 'jan@example-.com', 'jan@example.c', 'ján@example.com',
    'jan@example.com, eva@example.com', 'jan@example.com;eva@example.com', 'Jan <jan@example.com>', 'jan@example.com\nBcc: eva@example.com',
    `jan@${'b'.repeat(250)}.com`,
  ]) assert.equal(parsed(email).success, false, email);
});

test('AttendeeSchema: says what is wrong with an address in words, not with the pattern (the organisers read it in a mail)', () => {
  assert.equal(parsed('jan@example').error?.issues[0]?.message, 'neplatná adresa');
});

test('AttendeeSchema: every address it takes is one that TUKE\'s emailer takes too', () => {
  // the emailer's own check (its EmailUtil, without the forms with quotes and with an IP address)
  const emailer = /^[0-9a-z]((\.(?!\.))|[-!#$%&'*+/=?^`{}|~\w])*(?<=[0-9a-z])@([0-9a-z][-0-9a-z]*[0-9a-z]*\.)+[a-z0-9][-a-z0-9]{0,22}[a-z0-9]$/i;
  for (const email of GOOD) assert.match(email, emailer);
  for (const email of ['_jan@example.com', 'jan_@example.com', '-jan@example.com', 'jan-@example.com', "'jan@example.com"]) {
    assert.doesNotMatch(email, emailer);
    assert.equal(parsed(email).success, false, email);
  }
});

test('AttendeeSchema: a hostile address is refused at once', () => {
  const started = performance.now();
  for (const email of [`${'a'.repeat(200)}!`, `${'a.'.repeat(120)}@`, `a@${'b-'.repeat(120)}`, `a@${'b.'.repeat(120)}`]) {
    assert.equal(parsed(email).success, false);
  }
  assert.ok(performance.now() - started < 100);
});
