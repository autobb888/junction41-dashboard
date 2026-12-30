import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { browserProblem, startSaleWorker } from './saleWorker.js';
import { loadModule } from '../test-utils/loadModule.js';
import { hearUse } from '../utils/lastUse.js';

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
  assert.deepEqual(first, { type: 'newOneTimeKey', id: first.id, usedAt: first.usedAt });
  assert.deepEqual(second, { type: 'openAnswer', ivkHex: 'k', epk: 'e', objectdata: 'o', id: second.id, usedAt: second.usedAt });
  worker.onmessage({ data: { id: second.id, error: { code: 'SEAL_WIRE', message: 'cut short' } } });
  worker.onmessage({ data: { id: first.id, addressHex: 'a', ivkHex: 'k' } });
  assert.deepEqual(await made, { addressHex: 'a', ivkHex: 'k' });
  await assert.rejects(opened, (e) => e instanceof Error && e.code === 'SEAL_WIRE' && e.message === 'cut short');
});

test('how far a purchase is goes to whoever opens it, and is not its answer', async () => {
  const sale = startSaleWorker();
  const [worker] = workers;
  const heard = [];
  const opened = sale.openSale({ jobId: 'j' }, (progress) => heard.push(progress));
  const other = sale.load();
  const [{ id, usedAt }, { id: otherId }] = worker.sent;
  assert.deepEqual(worker.sent[0], { type: 'openSale', jobId: 'j', id, usedAt });
  worker.onmessage({ data: { id, progress: { part: 0, of: 2, done: 0.5 } } });
  worker.onmessage({ data: { id: otherId, progress: { part: 9 } } }); // nobody listens there
  worker.onmessage({ data: { id, progress: { part: 1, of: 2, done: 0.9 } } });
  worker.onmessage({ data: { id, ok: true, rows: 3 } });
  worker.onmessage({ data: { id: otherId, loadMs: 1 } });
  assert.deepEqual(heard, [{ part: 0, of: 2, done: 0.5 }, { part: 1, of: 2, done: 0.9 }]);
  assert.deepEqual(await opened, { ok: true, rows: 3 });
  assert.deepEqual(await other, { loadMs: 1 });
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
    const scope = {
      crypto,
      postMessage: (reply) => this.onmessage({ data: structuredClone(reply) }),
      get fetch() { return globalThis.fetch; },
      set fetch(as) { globalThis.fetch = as; },
    };
    globalThis.self = scope;
    this.scope = loadModule('sovdata/sale.worker.js').then(() => scope);
  }
  async postMessage(message) { (await this.scope).onmessage({ data: structuredClone(message) }); }
  terminate() {}
}

test('the worker file and this one speak the same messages, with the real library', async (t) => {
  t.after(() => { delete globalThis.self; });
  const library = globalThis.fetch;
  let answers = {};
  const said = [];
  t.mock.method(globalThis, 'fetch', (url, options) => {
    const give = Object.entries(answers).find(([end]) => String(url).endsWith(end))?.[1];
    if (give) said.push(new Headers(options.headers).get('X-J41-Unused'));
    return give ? Promise.resolve(new Response(give)) : library(url, options);
  });
  globalThis.Worker = WorkerInNode;
  const sale = startSaleWorker();
  assert.deepEqual(Object.keys(await sale.load()), ['loadMs']);
  const key = await sale.newOneTimeKey();
  const { ok } = await sale.roundTrip({ ...key, bytes: 1000 });
  assert.equal(ok, true);
  assert.equal(await codeOf(sale.openAnswer({ ivkHex: key.ivkHex, epk: 'zz', objectdata: '' })), 'SEAL_WIRE');

  const { deliver, orderOf, sellFile, utf8 } = await import('../test-utils/saleDelivery.js');
  const sold = sellFile(utf8('a book'), { sealTo: key.addressHex });
  const order = orderOf(sold);
  const { manifest, parts } = deliver(sold, order.jobHash);
  answers = { '/sealed': JSON.stringify({ data: { deliveryNumber: 1, manifest } }), '/parts/1': parts[0] };
  hearUse(Date.now() - 20 * 60_000); // nobody has used the page since
  const heard = [];
  const { jobHash, datasetTerms: { canonical: terms }, sale: { rows, bytes } } = order;
  const { blobs, ...answer } = await sale.openSale({ jobId: order.id, ivkHex: key.ivkHex, sale: { jobHash, terms, rows, bytes }, record: sold.record }, (at) => heard.push(at));
  assert.deepEqual(answer, { ok: true, rows: 0, bytes: 6, failures: [], proof: true, missing: {} });
  assert.equal(await blobs.file.text(), 'a book');
  assert.deepEqual(heard.at(-1), { part: 1, of: 1, done: 1 });
  assert.ok(said.length === 2 && said.every((seconds) => seconds >= 1200 && seconds < 1260), `what it fetches by itself says for how long: ${said}`);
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
