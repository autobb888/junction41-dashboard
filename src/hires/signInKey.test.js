// One scan that signs in and brings the key of this person's hires: what the worker asks for, what it takes, and that a sign-in never hangs on it.
import { test, before, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { bytesToHex } from '@noble/hashes/utils.js';
import { loadModule } from '../test-utils/loadModule.js';
import { hireServer, tinyLocks } from '../test-utils/hireServer.js';
import { idOf, signInLink, wallet } from '../test-utils/phone.js';
import { tinyIdb } from '../test-utils/tinyIdb.js';

const WASM = new Uint8Array(fs.readFileSync(new URL('../sovdata/veruszsupport_bg.wasm', import.meta.url)));
const PERSON = idOf('a buyer');

let createCore, keep, lib, now, server, idb, locks, phone;
const realFetch = globalThis.fetch;
before(async () => {
  ({ createCore } = await loadModule('hires/core.js'));
  keep = await import('./keep.js');
  const { libraryFrom } = await loadModule('sovdata/library.js');
  lib = await libraryFrom(async () => WASM)();
  phone = wallet(lib, 'the wallet');
});
beforeEach(() => {
  now = Date.parse('2026-12-28T12:00:00Z');
  server = hireServer({ person: null, now: () => now, known: [PERSON] });
  globalThis.fetch = (...a) => server.fetch(...a);
  [idb, locks] = [tinyIdb(), tinyLocks()];
});
afterEach(() => { globalThis.fetch = realFetch; });

function worker(how = {}) {
  const handle = createCore({ loadRaw: async () => WASM, network: 'verustest', enter: (person) => keep.enter(person, { idb, now: () => now }), locks, now: () => now, ...how });
  return (type, fields) => handle({ type, ...fields });
}
const last = () => [...server.signIns.values()].at(-1);
const key = (person, by = phone) => by.answer({ ...last(), person, requestId: last().challengeId });
const confirm = (id = last().challengeId) => server.fetch(`/auth/consent/confirm/${id}`, { method: 'POST' });
const asked = (start) => server.asked.filter((a) => `${a.method} ${a.path}`.startsWith(start));
const saved = () => Object.keys(idb.all()).filter((name) => name.includes('/'));

test('one scan: the page gets the code of the sign-in, and once somebody is signed in with it their key is in this browser', async () => {
  const ask = worker();
  const { challenge } = await ask('askSignIn');
  assert.equal(challenge.challengeId, last().challengeId);
  assert.equal(challenge.deeplink, last().deeplink);
  assert.deepEqual(Object.keys(JSON.parse(asked('POST /auth/consent/challenge')[0].body)).sort(), ['encryptToAddressHex', 'number']);
  assert.equal(last().number, 11);
  assert.deepEqual(saved(), [], 'nobody is signed in, so nothing is kept');
  server.signsIn(PERSON, key(PERSON));
  await confirm();
  assert.deepEqual(await ask('signInKey', { challengeId: challenge.challengeId }), { is: 'here', number: 11 });
  assert.deepEqual(saved(), ['root/11']);
  await new Promise((r) => { setTimeout(r, 0); });
  assert.equal(server.requests.size, 0, 'the server forgot the answer');
  assert.deepEqual(await worker()('key'), { is: 'here', number: 11 }, 'and every page of this browser has it');
  assert.equal(asked('POST /v1/me/hire-key').length, 0);
});

test('neither the page nor the server hears of a key, and the one-time key lies nowhere', async (t) => {
  const [ask, said, seeds] = [worker(), [], []];
  const random = crypto.getRandomValues.bind(crypto);
  t.mock.method(crypto, 'getRandomValues', (bytes) => { random(bytes); if (bytes.length === 32) seeds.push(bytes.slice()); return bytes; });
  said.push(await ask('askSignIn'));
  const none = new Uint8Array(20);
  const oneTime = lib.zGetEncryptionAddress(seeds[0], none, none, 0);
  assert.equal(bytesToHex(oneTime.address), last().address);
  server.signsIn(PERSON, key(PERSON));
  await confirm();
  said.push(await ask('signInKey', { challengeId: last().challengeId }));
  const all = JSON.stringify([said, server.asked, idb.all()], (_, v) => (v instanceof Uint8Array ? bytesToHex(v) : v));
  for (const secret of [phone.key({ person: PERSON, number: 11 }).ivk, oneTime.ivk, seeds[0]]) assert.ok(!all.includes(bytesToHex(secret)));
});

test('the sign-in without a key, with one for another request or with one that nobody can open: no key, and it can be asked for alone', async () => {
  const cases = {
    'no key': () => undefined,
    'for another request': () => phone.answer({ ...last(), person: PERSON, requestId: idOf('another request') }),
    'sealed to another browser': () => phone.answer({ ...last(), person: PERSON, requestId: last().challengeId, address: bytesToHex(lib.zGetEncryptionAddress(new Uint8Array(32).fill(4), new Uint8Array(20), new Uint8Array(20), 0).address) }),
  };
  for (const [name, sealed] of Object.entries(cases)) {
    server.person = null;
    const ask = worker();
    await ask('askSignIn');
    server.signsIn(PERSON, sealed());
    await confirm();
    assert.notEqual((await ask('signInKey', { challengeId: last().challengeId })).is, 'here', name);
    assert.deepEqual([saved(), await ask('key')], [[], { is: 'none', number: 11 }], name);
    assert.equal((await ask('askKey')).is, 'asked', name);
    await keep.forgetAll({ idb });
  }
});

test('a code that asks for something else than this browser did is never shown', async () => {
  const wrong = {
    'another address': (a) => ({ ...a, address: 'ab'.repeat(43) }), 'another month': (a) => ({ ...a, number: 12 }), 'signed by somebody else': (a) => ({ ...a, signer: idOf('mallory') }),
    'another chain': (a) => ({ ...a, chain: idOf('another chain') }), 'no key at all': ({ requestId }) => ({ requestId }),
  };
  for (const [name, change] of Object.entries(wrong)) {
    server.change['POST /auth/consent/challenge'] = ({ encryptToAddressHex: address, number }) => {
      const requestId = idOf('wrong');
      return { status: 200, body: { data: { challengeId: requestId, deeplink: signInLink(change({ requestId, address, number })) } } };
    };
    const answer = await worker()('askSignIn');
    assert.equal(answer.error?.code, 'KEY_REQUEST_WRONG', name);
    assert.equal(answer.challenge, undefined, name);
  }
});

test('only the sign-in that this worker asked for last brings a key', async () => {
  const [one, other] = [worker(), worker()];
  await one('askSignIn');
  const first = last();
  await one('askSignIn');
  server.signsIn(PERSON, key(PERSON));
  await confirm();
  assert.deepEqual(await one('signInKey', { challengeId: first.challengeId }), { is: 'none' }, 'that code is not on the page any more');
  assert.deepEqual(await other('signInKey', { challengeId: last().challengeId }), { is: 'none' }, 'another tab');
  assert.deepEqual(saved(), []);
});

test('what this browser kept for somebody else goes before the key comes', async () => {
  const before = worker();
  server.person = idOf('somebody else');
  await before('askKey');
  assert.deepEqual(saved(), ['ask/11']);
  server.person = null;
  const ask = worker();
  await ask('askSignIn');
  server.signsIn(PERSON, key(PERSON));
  await confirm();
  assert.equal((await ask('signInKey', { challengeId: last().challengeId })).is, 'here');
  assert.deepEqual([saved(), idb.all().owner.person], [['root/11'], PERSON]);
});
