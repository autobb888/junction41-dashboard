import { test, before, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { bytesToHex } from '@noble/hashes/utils.js';
import { loadModule } from '../test-utils/loadModule.js';
import { hireServer, tinyLocks } from '../test-utils/hireServer.js';
import { idOf, keyLink, wallet } from '../test-utils/phone.js';
import { tinyIdb } from '../test-utils/tinyIdb.js';

const WASM = new Uint8Array(fs.readFileSync(new URL('../sovdata/veruszsupport_bg.wasm', import.meta.url)));
const PERSON = idOf('a buyer');
const DECEMBER = Date.parse('2026-12-28T12:00:00Z');

let createCore, keep, lib, now, server, idb, locks, said, seedWallet;
const realFetch = globalThis.fetch;
before(async () => {
  ({ createCore } = await loadModule('hires/core.js'));
  keep = await import('./keep.js');
  const { libraryFrom } = await loadModule('sovdata/library.js');
  lib = await libraryFrom(async () => WASM)();
  seedWallet = wallet(lib, 'the wallet');
});
beforeEach(() => {
  now = DECEMBER;
  server = hireServer({ person: PERSON, now: () => now });
  globalThis.fetch = (...a) => server.fetch(...a);
  [idb, locks, said] = [tinyIdb(), tinyLocks(), []];
});
afterEach(() => { globalThis.fetch = realFetch; });

/** The worker of one tab. All that it says is kept. */
function tab(how = {}) {
  const handle = createCore({ loadRaw: async () => WASM, network: 'verustest', enter: (person) => keep.enter(person, { idb, now: () => now }), locks, now: () => now, ...how });
  return async (type, fields) => {
    const answer = await handle({ type, ...fields });
    said.push(structuredClone(answer));
    return answer;
  };
}
const last = () => [...server.requests].at(-1);
function scan(by = seedWallet) {
  const [requestId, request] = last();
  server.answer(requestId, by.answer({ ...request, requestId }));
}
const count = (method, start) => server.asked.filter((a) => a.method === method && a.path.startsWith(start)).length;

test('the key of a month: asked for once, opened, kept, and the server is told that it can forget the answer', async () => {
  const ask = tab();
  assert.deepEqual(await ask('key'), { is: 'none', number: 11 });
  const asked = await ask('askKey');
  assert.deepEqual(Object.keys(asked).sort(), ['deeplink', 'is', 'number', 'until']);
  assert.deepEqual([asked.is, asked.number, asked.deeplink, asked.until], ['asked', 11, last()[1].deeplink, last()[1].expiresAt]);
  assert.deepEqual(await ask('key'), asked, 'nobody has answered');
  const [requestId] = last();
  scan();
  assert.deepEqual(await ask('key'), { is: 'here', number: 11 });
  await new Promise((r) => { setTimeout(r, 0); });
  assert.equal(server.requests.has(requestId), false, 'the server forgot it');
  assert.deepEqual(await ask('key'), { is: 'here', number: 11 });
  assert.deepEqual(await tab()('key'), { is: 'here', number: 11 }, 'after a reload, without a scan');
  assert.equal(count('POST', '/v1/me/hire-key'), 1);
  assert.deepEqual(Object.keys(idb.all()).filter((name) => name.includes('/')), ['root/11']);
});

test('no key goes out of the worker, to the page or to the server, and the one-time key lies in the browser only locked', async (t) => {
  const ask = tab();
  const seeds = [];
  const random = crypto.getRandomValues.bind(crypto);
  t.mock.method(crypto, 'getRandomValues', (bytes) => { random(bytes); if (bytes.length === 32) seeds.push(bytes.slice()); return bytes; });
  await ask('askKey');
  assert.equal(seeds.length, 1);
  const none = new Uint8Array(20);
  const oneTime = lib.zGetEncryptionAddress(seeds[0], none, none, 0);
  assert.equal(bytesToHex(oneTime.address), last()[1].address, 'that is the one-time key');
  const saved = JSON.stringify(idb.all(), (_, v) => (v instanceof Uint8Array ? bytesToHex(v) : v));
  scan();
  const { ivk, address } = seedWallet.key({ person: PERSON, number: 11 });
  await ask('key');
  const secrets = { 'the wallet\'s key': ivk, 'the one-time key': oneTime.ivk, 'the seed of it': seeds[0] };
  const texts = [...said.map((s) => JSON.stringify(s)), ...server.asked.map((a) => `${a.path} ${a.body}`)];
  assert.ok(texts.length > 5);
  for (const [name, secret] of Object.entries(secrets)) for (const text of [...texts, saved]) assert.ok(!text.includes(bytesToHex(secret)), name);
  for (const answer of said) assert.ok(!JSON.stringify(answer).includes(bytesToHex(address)), 'its address');
  assert.ok(!/ivk/.test(saved), 'the record says nothing of a key');
  assert.match(saved, /"sealed":"[0-9a-f]{100,}"/);
  const { root } = idb.all()['root/11'].keys[0];
  assert.equal(root.extractable, false);
  assert.deepEqual(root.usages, ['deriveBits']);
  await assert.rejects(crypto.subtle.exportKey('raw', root));
});

test('two tabs: the second shows the request of the first, and either may open the answer', async () => {
  const [one, two] = [tab(), tab()];
  const [a, b] = await Promise.all([one('askKey'), two('askKey')]);
  assert.deepEqual(b, { ...a, isOthers: true });
  assert.equal(count('POST', '/v1/me/hire-key'), 1);
  scan();
  assert.deepEqual(await Promise.all([one('key'), two('key')]), [{ is: 'here', number: 11 }, { is: 'here', number: 11 }]);
  assert.deepEqual(await tab()('askKey'), { is: 'here', number: 11 }, 'it is there, so nothing is asked');
  assert.equal(count('POST', '/v1/me/hire-key'), 1);
});

test('the first tab took the answer while the second was asking: the key is there, and nothing has ended', async () => {
  const [one, two] = [tab(), tab()];
  await one('askKey');
  await two('key');
  scan();
  let arrive;
  server.change['GET /v1/me/hire-key'] = () => { delete server.change['GET /v1/me/hire-key']; return new Promise((r) => { arrive = r; }); };
  const slow = two('key');
  for (let i = 0; i < 500 && !arrive; i++) await new Promise((r) => { setTimeout(r, 0); });
  assert.equal((await one('key')).is, 'here');
  arrive({ body: { data: { status: 'gone' } } });
  assert.deepEqual(await slow, { is: 'here', number: 11 });
});

test('after a reload the same request goes on, also when it was answered in between', async () => {
  const asked = await tab()('askKey');
  assert.deepEqual(await tab()('key'), asked);
  scan();
  assert.deepEqual(await tab()('key'), { is: 'here', number: 11 });
});

test('a request that ended says so once; asking again makes a new one', async () => {
  const ask = tab();
  await ask('askKey');
  now += 30 * 60_000 + 1;
  assert.deepEqual(await ask('key'), { is: 'none', number: 11 });
  const again = await ask('askKey');
  assert.equal(again.is, 'asked');
  server.requests.clear();
  assert.deepEqual(await ask('key'), { is: 'ended', number: 11 }, 'the server doesn\'t have it any more');
  assert.deepEqual(await ask('key'), { is: 'none', number: 11 });
});

test('an answer that didn\'t count is a note, and the right one still counts', async () => {
  const ask = tab();
  const asked = await ask('askKey');
  last()[1].lastError = 'SIGNER_MISMATCH';
  assert.deepEqual(await ask('key'), { ...asked, note: 'SIGNER_MISMATCH' });
  last()[1].lastError = 'words <b>of</b> somebody';
  assert.deepEqual(await ask('key'), { ...asked, note: 'OTHER' });
  scan();
  assert.equal((await ask('key')).is, 'here');
});

test('the wallet\'s answer waits for Junction41\'s check: the page can say so, and the browser gives the request as long as the check takes', async () => {
  const ask = tab();
  const asked = await ask('askKey');
  last()[1].phoneAnswered = true;
  last()[1].expiresAt += 3_600_000; // as long as it waits
  assert.deepEqual(await ask('key'), { ...asked, isAnswered: true });
  now += 20 * 60_000;
  assert.equal((await ask('key')).isAnswered, true);
  now += 20 * 60_000;
  assert.equal((await ask('key')).isAnswered, true, 'later than the 30 minutes of a request');
  scan();
  assert.deepEqual(await ask('key'), { is: 'here', number: 11 });
});

test('an answer that waited and was wrong is a note, as before', async () => {
  const ask = tab();
  const asked = await ask('askKey');
  Object.assign(last()[1], { phoneAnswered: true });
  await ask('key');
  Object.assign(last()[1], { phoneAnswered: false, lastError: 'SIGNER_MISMATCH' });
  assert.deepEqual(await ask('key'), { ...asked, note: 'SIGNER_MISMATCH' });
});

test('a request that isn\'t the one asked for is never shown, and nothing of it stays', async () => {
  const good = { person: PERSON, number: 11 };
  const wrong = {
    address: (r) => keyLink({ ...good, ...r, address: '0b'.repeat(43) }),
    number: (r) => keyLink({ ...good, ...r, number: 10 }),
    derivationID: (r) => keyLink({ ...good, ...r, derivationId: idOf('another place') }),
    signer: (r) => keyLink({ ...good, ...r, signer: idOf('somebody') }),
    person: (r) => keyLink({ ...good, ...r, person: idOf('somebody') }),
    request: () => 'https://example.com/',
  };
  for (const [field, link] of Object.entries(wrong)) {
    server.change['POST /v1/me/hire-key'] = (body) => {
      const requestId = idOf(`wrong ${field}`);
      return { body: { challengeId: requestId, deeplink: link({ requestId, address: body.encryptToAddressHex }), expiresAt: now + 60_000, expectedSigner: PERSON } };
    };
    assert.deepEqual(await tab()('askKey'), { error: { code: 'KEY_REQUEST_WRONG', field } });
    assert.deepEqual(await tab()('key'), { is: 'none', number: 11 }, field);
    assert.equal(server.asked.filter((a) => a.method === 'DELETE' && a.path.endsWith(idOf(`wrong ${field}`))).length, 1, field);
  }
});

test('the server names another request than the one in the link: not shown', async () => {
  server.change['POST /v1/me/hire-key'] = (body) => ({ body: { challengeId: idOf('one'), deeplink: keyLink({ requestId: idOf('another'), person: PERSON, number: 11, address: body.encryptToAddressHex }), expiresAt: now + 60_000, expectedSigner: PERSON } });
  assert.deepEqual(await tab()('askKey'), { error: { code: 'KEY_REQUEST_WRONG', field: 'request' } });
});

test('an answer that doesn\'t open, or is for another request, isn\'t used, and the next scan can be', async () => {
  const ask = tab();
  await ask('askKey');
  const [requestId, request] = last();
  server.answer(requestId, seedWallet.answer({ ...request, requestId: idOf('another request') }));
  assert.deepEqual(await ask('key'), { error: { code: 'KEY_ANSWER_WRONG', field: 'request' } });
  assert.deepEqual(await ask('key'), { is: 'none', number: 11 });
  await ask('askKey');
  server.answer(last()[0], seedWallet.answer({ ...last()[1], address: request.address, requestId: last()[0] }));
  assert.equal((await ask('key')).error.code, 'SEAL_OPEN_FAILED');
  await ask('askKey');
  scan();
  assert.equal((await ask('key')).is, 'here');
});

test('a library that didn\'t arrive costs no scan', async () => {
  let isDown = false;
  const ask = tab({ loadRaw: async () => { if (isDown) throw new Error('Failed to fetch'); return WASM; } });
  await ask('askKey');
  scan();
  isDown = true;
  const fresh = tab({ loadRaw: async () => { if (isDown) throw new Error('Failed to fetch'); return WASM; } });
  assert.deepEqual(await fresh('key'), { error: { code: 'LIB_DOWNLOAD' } });
  isDown = false;
  assert.deepEqual(await fresh('key'), { is: 'here', number: 11 });
});

test('another wallet of the same person: both keys stay, the newest first', async () => {
  const ask = tab();
  await ask('askKey');
  scan();
  await ask('key');
  const other = wallet(lib, 'another wallet');
  assert.equal((await ask('askKey', { isAnother: true })).is, 'asked');
  assert.equal((await ask('key')).is, 'asked', 'it waits, though there is one');
  scan(other);
  assert.equal((await ask('key')).is, 'here');
  const marks = () => idb.all()['root/11'].keys.map((k) => k.mark);
  assert.equal(new Set(marks()).size, 2);
  const [newest] = marks();
  await ask('askKey', { isAnother: true });
  scan();
  await ask('key');
  assert.equal(marks().length, 2, 'the first wallet again is no third key');
  assert.notEqual(marks()[0], newest);
});

test('the month is that of now, and each has a key of its own', async () => {
  const ask = tab();
  await ask('askKey');
  scan();
  await ask('key');
  now = Date.parse('2027-01-01T00:00:00Z');
  assert.deepEqual(await ask('key'), { is: 'none', number: 12 });
  assert.equal(JSON.parse(server.asked.find((a) => a.method === 'POST').body).number, 11);
});

test('nobody is signed in, somebody else is, or signed out in between: nothing is asked and nothing comes back', async () => {
  server.person = null;
  assert.deepEqual(await tab()('key'), { error: { code: 'SIGNED_OUT' } });
  server.person = PERSON;
  const ask = tab();
  await ask('key');
  server.person = idOf('somebody else');
  assert.deepEqual(await ask('askKey'), { error: { code: 'OTHER_PERSON' } });
  server.person = PERSON;
  await ask('askKey');
  scan();
  server.change['GET /v1/me/hire-key'] = () => ({ status: 401, body: { error: { code: 'UNAUTHORIZED' } } });
  assert.deepEqual(await ask('key'), { error: { code: 'UNAUTHORIZED' } }, 'the session ended');
  delete server.change['GET /v1/me/hire-key'];
  await keep.forgetAll({ idb });
  assert.deepEqual(await ask('key'), { error: { code: 'FORGOTTEN' } });
  assert.deepEqual(idb.all(), {});
});

test('an error goes out as a code: no sentence of the server or of a program', async () => {
  server.change['POST /v1/me/hire-key'] = () => ({ status: 503, body: { error: { code: 'CHAIN_SYNCING', message: 'words' } } });
  assert.deepEqual(await tab()('askKey'), { error: { code: 'CHAIN_SYNCING' } });
  server.change['POST /v1/me/hire-key'] = () => ({ status: 400, body: { error: { code: 'a <b>text</b>', message: 'words' } } });
  assert.deepEqual(await tab()('askKey'), { error: { code: 'OTHER' } });
  server.change['POST /v1/me/hire-key'] = () => { throw new Error('net::ERR with an address'); };
  assert.deepEqual(await tab()('askKey'), { error: { code: 'UNREACHABLE' } });
  assert.deepEqual(await tab()('nothing like that'), { error: { code: 'WORKER_FAULT' } });
  assert.deepEqual(await tab()('constructor'), { error: { code: 'WORKER_FAULT' } });
});
