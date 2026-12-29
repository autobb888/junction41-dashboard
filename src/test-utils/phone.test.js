import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import { keyLink, signInLink, signLink, PLATFORM } from './phone.js';

const made = JSON.parse(fs.readFileSync(new URL('../test-fixtures/wallet-requests.json', import.meta.url)));
const bytes = (link) => Buffer.from(link.split('/')[3], 'base64url').toString('hex');

test('the requests of the made-up server are those of Verus\' own library, byte for byte', () => {
  const same = { requestId: made.request, person: made.person };
  assert.equal(PLATFORM, 'i7xKUpKQDSriYFfgHYfRpFc2uzRKWLDkjW');
  assert.equal(bytes(keyLink({ ...same, address: made.address, number: 11 })), bytes(made.key.good));
  assert.equal(bytes(keyLink({ ...same, address: made.address, number: 300 })), bytes(made.key.numberOfLater));
  assert.equal(bytes(signInLink({ ...same, address: made.address, number: 11 })), bytes(made.key.anyPerson));
  assert.equal(bytes(signInLink(same)), bytes(made.signIn.alone));
  assert.equal(bytes(signLink({ ...same, texts: [made.line], lines: made.lines })), bytes(made.sign.good));
  assert.equal(bytes(signLink({ ...same, texts: [made.line] })), bytes(made.sign.noLines));
});
