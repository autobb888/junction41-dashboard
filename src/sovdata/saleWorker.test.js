import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { browserProblem, startSaleWorker } from './saleWorker.js';
import { loadModule } from '../test-utils/loadModule.js';

// Node has no Worker of the browser's kind: this one records what it is sent.
let workers;
class FakeWorker {
  constructor(url, options) {
    void options.type; // a browser reads it first, and only then looks at the address
    new URL(url);
    Object.assign(this, { url, options, sent: [], terminated: false });
    workers.push(this);
  }
  postMessage(message) { this.sent.push(structuredClone(message)); }
  terminate() { this.terminated = true; }
}
beforeEach(() => { workers = []; globalThis.Worker = FakeWorker; });
afterEach(() => { delete globalThis.Worker; });

const codeOf = (promise) => promise.then(() => 'resolved', (e) => e.code);

test('one promise per message: answers find their question in any order, an error keeps its code', async () => {
  const sale = startSaleWorker();
  const [worker] = workers;
  assert.match(String(worker.url), /\/sovdata\/sale\.worker\.js$/);
  assert.deepEqual(worker.options, { type: 'module' });

  const made = sale.newOneTimeKey();
  const opened = sale.openAnswer({ ivkHex: 'k', epk: 'e', objectdata: 'o' });
  const [first, second] = worker.sent;
  assert.deepEqual(first, { type: 'newOneTimeKey', id: first.id });
  assert.deepEqual(second, { type: 'openAnswer', ivkHex: 'k', epk: 'e', objectdata: 'o', id: second.id });
  worker.onmessage({ data: { id: second.id, error: { code: 'SEAL_WIRE', message: 'cut short' } } });
  worker.onmessage({ data: { id: first.id, addressHex: 'a', ivkHex: 'k' } });
  assert.deepEqual(await made, { addressHex: 'a', ivkHex: 'k' });
  await assert.rejects(opened, (e) => e instanceof Error && e.code === 'SEAL_WIRE' && e.message === 'cut short');
});

test('a worker that cannot start, or dies, fails every question, also a later one', async () => {
  const sale = startSaleWorker();
  const asked = codeOf(sale.load());
  workers[0].onerror({});
  assert.equal(await asked, 'WORKER_FAILED');
  assert.equal(await codeOf(sale.newOneTimeKey()), 'WORKER_FAILED');
  assert.ok(workers[0].terminated);
});

test('stop() ends the worker and whatever was still asked', async () => {
  const sale = startSaleWorker();
  const asked = codeOf(sale.roundTrip({ addressHex: 'a', ivkHex: 'k', bytes: 1 }));
  sale.stop();
  assert.ok(workers[0].terminated);
  assert.equal(await asked, 'STOPPED');
  assert.equal(await codeOf(sale.load()), 'STOPPED');
});

/** Runs the real worker file beside the test, in place of a browser's worker. */
class WorkerInNode {
  constructor() {
    const scope = { crypto, postMessage: (reply) => this.onmessage({ data: structuredClone(reply) }) };
    globalThis.self = scope;
    this.scope = loadModule('sovdata/sale.worker.js').then(() => scope);
  }
  async postMessage(message) { (await this.scope).onmessage({ data: structuredClone(message) }); }
  terminate() {}
}

test('the worker file and this one speak the same messages, with the real library', async (t) => {
  t.after(() => { delete globalThis.self; });
  globalThis.Worker = WorkerInNode;
  const sale = startSaleWorker();
  assert.deepEqual(Object.keys(await sale.load()), ['loadMs']);
  const key = await sale.newOneTimeKey();
  const { ok } = await sale.roundTrip({ ...key, bytes: 1000 });
  assert.equal(ok, true);
  assert.equal(await codeOf(sale.openAnswer({ ivkHex: key.ivkHex, epk: 'zz', objectdata: '' })), 'SEAL_WIRE');
});

test('a library the site does not have (an old tab after an update) is told as that', async (t) => {
  t.after(() => { delete globalThis.self; });
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 404 }));
  globalThis.Worker = WorkerInNode;
  await assert.rejects(startSaleWorker().load(), (e) => e.code === 'LIB_DOWNLOAD' && /HTTP 404/.test(e.message));
});

test('browserProblem names what this browser lacks, and starts no worker for that', () => {
  assert.equal(browserProblem(), null);
  assert.deepEqual(workers, []);
  const without = (name, value) => {
    const was = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    try { return browserProblem(); } finally { Object.defineProperty(globalThis, name, was); }
  };
  assert.equal(without('Worker', undefined), 'no-worker');
  assert.equal(without('Worker', class { constructor(url) { new URL(url); } }), 'no-worker', 'one that knows no modules never reads `type`');
  assert.equal(without('WebAssembly', undefined), 'no-wasm');
  assert.equal(without('crypto', {}), 'no-subtle'); // an http:// address that isn't localhost
});
