import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadModule } from '../test-utils/loadModule.js';
import { hireServer, tinyLocks } from '../test-utils/hireServer.js';
import { idOf } from '../test-utils/phone.js';
import { askHires, hireProblem, signInWorker, stopHires } from './hireWorker.js';

let workers;
class FakeWorker {
  constructor(url, options) {
    void options.type;
    new URL(url);
    Object.assign(this, { url, options, sent: [], terminated: false });
    workers.push(this);
  }
  postMessage(message) { this.sent.push(structuredClone(message)); }
  terminate() { this.terminated = true; }
}
beforeEach(() => { workers = []; globalThis.Worker = FakeWorker; });
afterEach(() => { stopHires(); delete globalThis.Worker; });
const codeOf = (promise) => promise.then(() => 'resolved', (e) => e.code);

test('one worker for the whole tab, started by the first question', async () => {
  assert.equal(workers.length, 0);
  const [one, two] = [askHires('key'), askHires('askKey', { isAnother: true })];
  assert.equal(workers.length, 1);
  assert.match(String(workers[0].url), /\/hires\/hire\.worker\.js$/);
  assert.deepEqual(workers[0].options, { type: 'module' });
  const [a, b] = workers[0].sent;
  assert.deepEqual([a.type, b.type, b.isAnother], ['key', 'askKey', true]);
  workers[0].onmessage({ data: { id: b.id, error: { code: 'KEY_REQUEST_WRONG', field: 'signer' } } });
  workers[0].onmessage({ data: { id: a.id, is: 'here', number: 11 } });
  assert.deepEqual(await one, { is: 'here', number: 11 });
  await assert.rejects(two, { code: 'KEY_REQUEST_WRONG', field: 'signer' });
});

test('a worker that died fails what was asked, and the next question starts another', async () => {
  const asked = codeOf(askHires('key'));
  workers[0].onerror({});
  assert.equal(await asked, 'WORKER_FAILED');
  askHires('key').catch(() => {});
  assert.equal(workers.length, 2);
});

test('a browser that starts no worker gets an answer with a code, and nothing is thrown at the page that asks', async () => {
  delete globalThis.Worker;
  const asked = askHires('key'); // a page asks inside an effect: thrown there, it would take the page away
  await assert.rejects(asked, { code: 'no-worker' });
  globalThis.Worker = FakeWorker;
  askHires('key').catch(() => {});
  assert.equal(workers.length, 1, 'and the next question tries again');
});

test('stopping it ends it at once, with everything that it holds', async () => {
  stopHires();
  const asked = codeOf(askHires('key'));
  stopHires();
  assert.ok(workers[0].terminated);
  assert.equal(await asked, 'STOPPED');
});

test('a sign-in has a worker of its own: ending the one of the tab leaves it alone', async () => {
  askHires('key').catch(() => {});
  const one = signInWorker();
  const asked = codeOf(one.ask('askSignIn'));
  stopHires();
  assert.deepEqual(workers.map((w) => w.terminated), [true, false]);
  one.stop();
  assert.equal(await asked, 'STOPPED');
  assert.ok(workers[1].terminated);
  delete globalThis.Worker;
  assert.throws(signInWorker, { code: 'no-worker' });
});

test('what this browser lacks for a sealed hire', () => {
  const was = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const as = (value) => Object.defineProperty(globalThis, 'navigator', { value, configurable: true, writable: true });
  try {
    as({ locks: {} });
    assert.equal(hireProblem(), null);
    as({});
    assert.equal(hireProblem(), 'no-locks');
    delete globalThis.Worker;
    assert.equal(hireProblem(), 'no-worker');
  } finally { Object.defineProperty(globalThis, 'navigator', was); }
});

test('the worker file and this one speak the same messages', async (t) => {
  const wasm = fs.readFileSync(new URL('../sovdata/veruszsupport_bg.wasm', import.meta.url));
  const server = hireServer({ person: idOf('a buyer'), now: Date.now });
  t.mock.method(globalThis, 'fetch', (url, options) => (String(url).startsWith('data:') ? Promise.resolve(new Response(wasm)) : server.fetch(url, options)));
  const was = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { locks: tinyLocks() }, configurable: true, writable: true });
  t.after(() => { Object.defineProperty(globalThis, 'navigator', was); delete globalThis.self; });
  globalThis.Worker = class {
    constructor() {
      const scope = { postMessage: (reply) => this.onmessage({ data: structuredClone(reply) }) };
      globalThis.self = scope;
      this.scope = loadModule('hires/hire.worker.js').then(() => scope);
    }
    async postMessage(message) { (await this.scope).onmessage({ data: structuredClone(message) }); }
    terminate() {}
  };
  assert.equal((await askHires('key')).is, 'none');
  assert.equal((await askHires('askKey')).is, 'asked');
  await assert.rejects(askHires('nothing'), { code: 'WORKER_FAULT' });
});
