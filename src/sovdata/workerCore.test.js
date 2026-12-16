import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadModule } from '../test-utils/loadModule.js';

// The real library. Keys are compared with assert.ok, so that a failing test never prints one.
const WASM = new Uint8Array(fs.readFileSync(new URL('veruszsupport_bg.wasm', import.meta.url)));
const { answers } = JSON.parse(fs.readFileSync(new URL('../test-fixtures/sovdata-wallet-answer.json', import.meta.url)));
const { createCore } = await loadModule('sovdata/workerCore.js');

const core = (wasm = WASM) => createCore({ loadRaw: async () => wasm });
const ask = (a) => ({ type: 'openAnswer', ivkHex: a.oneTime.ivk, epk: a.epk, objectdata: a.objectdata });

test('a one-time key is an address and the key that opens it, another each time', async () => {
  const handle = core();
  const [a, b] = [await handle({ type: 'newOneTimeKey' }), await handle({ type: 'newOneTimeKey' })];
  for (const key of [a, b]) {
    assert.deepEqual(Object.keys(key), ['addressHex', 'ivkHex']);
    assert.match(key.addressHex, /^[0-9a-f]{86}$/);
    assert.equal((await handle({ type: 'roundTrip', ...key, bytes: 100 })).ok, true);
  }
  assert.notEqual(a.addressHex, b.addressHex);
  assert.ok(a.ivkHex !== b.ivkHex, 'two keys');
});

test('the seed of a one-time key is wiped', async (t) => {
  let seed;
  const random = crypto.getRandomValues.bind(crypto);
  t.mock.method(crypto, 'getRandomValues', (bytes) => { seed ??= bytes; return random(bytes); });
  await core()({ type: 'newOneTimeKey' });
  assert.equal(seed.length, 32);
  assert.ok(seed.every((b) => b === 0), 'wiped');
});

test('a download that failed is tried again by the next call', async () => {
  let calls = 0;
  const handle = createCore({ loadRaw: async () => { calls += 1; if (calls === 1) throw new Error('Failed to fetch'); return WASM; } });
  assert.equal((await handle({ type: 'load' })).error.code, 'LIB_DOWNLOAD');
  assert.equal((await handle({ type: 'load' })).error, undefined);
  await handle({ type: 'load' });
  assert.equal(calls, 2);
});

test('every answer of the shared vectors is read, or refused with its code', async () => {
  const handle = core();
  assert.ok(answers.some((a) => a.expect.refused) && answers.some((a) => a.expect.requestId) && answers.some((a) => a.expect.requestId === null));
  for (const a of answers) {
    const got = await handle(ask(a));
    if (a.expect.refused) {
      assert.deepEqual(Object.keys(got), ['error'], a.name);
      assert.equal(got.error.code, 'SEAL_SPENDING_KEY', a.name);
      assert.match(got.error.message, /spending key/);
    } else {
      assert.deepEqual(Object.keys(got), ['addressHex', 'ivkHex', 'requestIdHex', 'wrapped'], a.name);
      assert.equal(got.addressHex, a.expect.address, a.name);
      assert.ok(got.ivkHex === a.expect.ivk, `${a.name}: the key`);
      assert.equal(got.requestIdHex, a.expect.requestId, a.name);
      assert.equal(got.wrapped, a.expect.wrapped, a.name);
    }
  }
});

test('an answer for another one-time key, too long, or not hex is refused by name', async () => {
  const handle = core();
  const [a, b] = answers;
  const code = async (over) => (await handle({ ...ask(a), ...over })).error.code;
  assert.equal(await code({ ivkHex: b.oneTime.ivk }), 'SEAL_OPEN_FAILED');
  assert.equal(await code({ objectdata: '00'.repeat(4097) }), 'SEAL_TOO_LARGE');
  assert.equal(await code({ epk: undefined }), 'SEAL_WIRE');
});

test('a round trip of 1 MB comes back the same, with the time of each half', async () => {
  const handle = core();
  const key = await handle({ type: 'newOneTimeKey' });
  const { ok, sealMs, openMs } = await handle({ type: 'roundTrip', ...key, bytes: 1048576 });
  assert.equal(ok, true);
  for (const ms of [sealMs, openMs]) assert.ok(Number.isInteger(ms) && ms > 0, `${ms} ms`);
});

test('a round trip with a key that does not fit the address is an error', async () => {
  const handle = core();
  const [a, b] = [await handle({ type: 'newOneTimeKey' }), await handle({ type: 'newOneTimeKey' })];
  const { error } = await handle({ type: 'roundTrip', addressHex: a.addressHex, ivkHex: b.ivkHex, bytes: 100 });
  assert.equal(error.code, 'SEAL_OPEN_FAILED');
});

/** How many WebAssembly modules were compiled while `run` ran. */
async function compiled(run) {
  const { Module } = WebAssembly;
  let n = 0;
  WebAssembly.Module = class extends Module { constructor(bytes) { super(bytes); n += 1; } };
  try { await run(); } finally { WebAssembly.Module = Module; }
  return n;
}

test('the library is fetched and started once, at the first message', async () => {
  let fetched = 0;
  const handle = createCore({ loadRaw: async () => { fetched += 1; return WASM; } });
  assert.equal(fetched, 0);
  const started = await compiled(async () => {
    const [{ loadMs }] = await Promise.all([handle({ type: 'load' }), handle({ type: 'newOneTimeKey' })]);
    assert.ok(Number.isInteger(loadMs), 'the time it took');
  });
  assert.deepEqual([fetched, started], [1, 1]);
});

test('a library file with one changed byte is refused, and never started', async () => {
  const changed = WASM.slice();
  changed[changed.length - 1] ^= 1;
  const handle = core(changed);
  const started = await compiled(async () => {
    for (const type of ['load', 'newOneTimeKey']) assert.equal((await handle({ type })).error.code, 'SEAL_LIB_HASH');
  });
  assert.equal(started, 0);
});

test('a library that cannot be fetched is LIB_DOWNLOAD, one that cannot be started SEAL_LIB, with the reason', async () => {
  const offline = createCore({ loadRaw: async () => { throw new TypeError('Failed to fetch'); } });
  const { error } = await offline({ type: 'load' });
  assert.equal(error.code, 'LIB_DOWNLOAD');
  assert.match(error.message, /Failed to fetch/);

  const { Module } = WebAssembly;
  WebAssembly.Module = class { constructor() { throw new WebAssembly.CompileError('blocked by the policy'); } };
  try {
    const blocked = await core()({ type: 'load' });
    assert.equal(blocked.error.code, 'SEAL_LIB');
    assert.match(blocked.error.message, /blocked by the policy/);
  } finally {
    WebAssembly.Module = Module;
  }
});

test('anything else that goes wrong is an answer too, and quotes nothing', async () => {
  const { error } = await core()({ type: 'no such message' });
  assert.deepEqual(error, { code: 'SEAL_LIB', message: 'The worker failed (TypeError).' });
});
