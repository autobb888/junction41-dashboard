// The exact price of a question on a dataset: asked on a press, asked again while the seller counts, and gone with the
// first change of the question.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { loadModule } from '../test-utils/loadModule.js';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';

const { questionHash } = await loadModule('sovdata/shared/index.ts');
const hashes = { sha256: (b) => new Uint8Array(createHash('sha256').update(b).digest()) };
const mount = await loadForMount(null, { source: `
  import { useDatasetPrice } from './hooks/useDatasetPrice.js';
  export default function Probe(props) {
    globalThis.__price = useDatasetPrice(props);
    globalThis.__drawn.push([props.question, globalThis.__price.price]);
    return null;
  }` });

const RED = { buy: 'rows', where: [{ field: 'color', op: 'eq', value: 'red' }] };
const OF = { seller: 'iSeller', datasetId: 'orchard-2026', edition: 3 };
const priceOf = (question, over = {}) => ({
  edition: 3, editionSha256: 'ab'.repeat(32), buy: question.buy, rows: 214, bytes: 62464, price: '0.001', amount: '0.214', fee: '0.0107', currency: 'VRSCTEST',
  questionHash: questionHash('orchard-2026', 3, question, hashes), ...over,
});
const ok = (data) => ({ status: 200, body: { data } });
const refuse = (status, code, message = `${code} says the server`) => ({ status, body: { error: { code, message } } });
const COUNTING = refuse(503, 'SELLER_COUNTING');
const BUSY = refuse(503, 'SELLER_BUSY');

let calls; // { path, body, signal }
let answers; // what each next request gets; the last one is repeated. A promise makes it wait.
let timers;
let open;
beforeEach(() => {
  calls = []; open = []; answers = [ok(priceOf(RED))];
  globalThis.__drawn = []; // each drawing: [the question, the price with it]
  timers = installFakeTimers(1_000_000);
  globalThis.fetch = async (url, init) => {
    calls.push({ path: String(url), body: JSON.parse(init.body), method: init.method, signal: init.signal });
    const { status, body } = await (answers.length > 1 ? answers.shift() : answers[0]);
    return { ok: status < 300, status, headers: { get: () => null }, json: async () => body, clone() { return this; } };
  };
});
afterEach(() => { open.forEach((m) => m.mounted && m.unmount()); timers.restore(); });
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); };
async function probe(props = {}) {
  const m = mount({ ...OF, question: RED, ...props });
  open.push(m);
  await settle();
  return m;
}
const now = () => globalThis.__price;
async function ask(m) { m.act(() => now().ask()); await settle(); }
async function pass(m, ms) { m.act(() => timers.advance(ms)); await settle(); }
const NOTHING = { price: null, busy: false, waiting: null, error: null };
const state = () => { const { price, busy, waiting, error } = now(); return { price, busy, waiting, error }; };

test('nothing is asked before the button; then the question and its edition are, and the price is the server\'s', async () => {
  const m = await probe();
  assert.deepEqual([calls.length, state()], [0, NOTHING]);
  m.act(() => now().ask());
  assert.deepEqual([now().busy, now().waiting], [true, { says: null, seconds: 0 }]);
  await settle();
  assert.deepEqual([calls[0].method, calls[0].path, calls[0].body], ['POST', '/v1/datasets/iSeller/orchard-2026/price', { edition: 3, ...RED }]);
  assert.deepEqual(state(), { ...NOTHING, price: priceOf(RED) });
  await pass(m, 60_000);
  assert.equal(calls.length, 1);
  assert.deepEqual(timers.active(), []);
});

test('another question, another edition, another dataset or no question at all takes the price down, for good', async () => {
  const other = { buy: 'rows', where: [], limit: 5 };
  for (const change of [{ question: other }, { question: { buy: 'whole' } }, { question: null }, { edition: 4 }, { datasetId: 'pears' }, { seller: 'iOther' }]) {
    const m = await probe();
    await ask(m);
    assert.ok(now().price);
    m.rerender({ ...OF, question: RED, ...change });
    assert.deepEqual(state(), NOTHING, JSON.stringify(change));
    m.rerender({ ...OF, question: RED });
    assert.deepEqual(state(), NOTHING, 'changed back: it has to be asked again');
    m.rerender({ ...OF, question: RED, ...change });
    if (change.question === null) { const asked = calls.length; await ask(m); assert.equal(calls.length, asked, 'there is nothing to ask'); }
  }
  const m = await probe();
  await ask(m);
  m.rerender({ ...OF, question: structuredClone(RED) });
  assert.ok(now().price, 'the same question again');
});

test('the answer to an older question is dropped, and its request is stopped', async () => {
  let late;
  const green = { buy: 'rows', where: [{ field: 'color', op: 'eq', value: 'green' }] };
  answers = [new Promise((r) => { late = r; }), ok(priceOf(green, { rows: 3 }))];
  const m = await probe();
  await ask(m);
  m.rerender({ ...OF, question: green });
  assert.equal(calls[0].signal.aborted, true);
  await ask(m);
  assert.equal(now().price.rows, 3);
  late(ok(priceOf(RED)));
  await settle();
  assert.equal(now().price.rows, 3);
  m.rerender({ ...OF, question: RED });
  assert.ok(globalThis.__drawn.every(([question, price]) => !price || price.rows === (question === green ? 3 : 214)), 'never one drawing of a price beside another question');
});

test('asked twice: the first asking ends, so there is one request at a time', async () => {
  answers = [COUNTING];
  const m = await probe();
  await ask(m);
  await ask(m);
  assert.equal(timers.active().length, 1);
  answers = [new Promise(() => {})];
  await pass(m, 2000);
  assert.equal(calls.length, 3);
  await pass(m, 30_000);
  assert.equal(calls.length, 3, 'no other while this one waits for its answer');
  assert.equal(now().waiting.seconds, 32);
});

test('the price of another question is refused', async () => {
  answers = [ok(priceOf(RED, { questionHash: 'ff'.repeat(32) }))];
  const m = await probe();
  await ask(m);
  assert.equal(now().price, null);
  assert.match(now().error.message, /answered another question/);
});

test('while the seller counts, the same question is asked again every 2 seconds, until there is a price', async () => {
  answers = [COUNTING, COUNTING, COUNTING, ok(priceOf(RED))];
  const m = await probe();
  await ask(m);
  assert.deepEqual(state(), { ...NOTHING, busy: true, waiting: { says: 'SELLER_COUNTING says the server', seconds: 0 } });
  await pass(m, 1000);
  assert.deepEqual([calls.length, now().waiting.seconds], [1, 1]);
  await pass(m, 1000);
  assert.deepEqual([calls.length, now().waiting.seconds], [2, 2]);
  await pass(m, 2000);
  assert.equal(calls.length, 3);
  await pass(m, 2000);
  assert.equal(calls.length, 4);
  assert.deepEqual(state(), { ...NOTHING, price: priceOf(RED) });
  for (const c of calls) assert.deepEqual(c.body, calls[0].body);
  await pass(m, 60_000);
  assert.equal(calls.length, 4);
});

test('a busy seller is asked again after 5 seconds, and its words are shown', async () => {
  answers = [BUSY, ok(priceOf(RED))];
  const m = await probe();
  await ask(m);
  assert.equal(now().waiting.says, 'SELLER_BUSY says the server');
  await pass(m, 4000);
  assert.equal(calls.length, 1);
  await pass(m, 1000);
  assert.deepEqual([calls.length, now().price?.rows], [2, 214]);
});

test('stopped, closed or changed while the seller counts: nothing is asked any more', async () => {
  for (const end of [(m) => m.act(() => now().clear()), (m) => m.unmount(), (m) => m.rerender({ ...OF, question: { buy: 'whole' } })]) {
    calls = []; answers = [COUNTING];
    const m = await probe();
    await ask(m);
    end(m);
    if (m.mounted) assert.deepEqual(state(), NOTHING);
    assert.deepEqual(timers.active(), []);
    await pass(m, 60_000);
    assert.equal(calls.length, 1);
  }
});

test('stopped while a request is on its way: its answer starts nothing', async () => {
  let late;
  answers = [new Promise((r) => { late = r; })];
  const m = await probe();
  await ask(m);
  await pass(m, 30_000);
  assert.equal(calls.length, 1, 'one request at a time');
  assert.deepEqual(now().waiting, { says: null, seconds: 30 }, 'how long is known before the seller says anything');
  m.act(() => now().clear());
  late(COUNTING);
  await settle();
  await pass(m, 60_000);
  assert.deepEqual([calls.length, state()], [1, NOTHING]);
});

test('after 4 minutes it stops by itself and says so', async () => {
  answers = [COUNTING];
  const m = await probe();
  await ask(m);
  for (let s = 0; s < 239; s++) await pass(m, 1000);
  assert.equal(now().busy, true);
  const asked = calls.length;
  await pass(m, 1000);
  assert.deepEqual([now().busy, now().waiting, now().price], [false, null, null]);
  assert.match(now().error.message, /no price after 4 minutes/);
  await pass(m, 60_000);
  assert.equal(calls.length, asked);
  answers = [ok(priceOf(RED))];
  await ask(m);
  assert.ok(now().price, 'it can be asked again');
});

test('a refusal is the answer: it is not asked again by itself', async () => {
  for (const [status, code] of [[400, 'VALIDATION_ERROR'], [409, 'DATASET_NO_ROWS'], [429, 'TOO_MANY_QUESTIONS'], [502, 'SELLER_UNREACHABLE'], [503, 'SOMETHING_ELSE']]) {
    calls = []; answers = [refuse(status, code)];
    const m = await probe();
    await ask(m);
    assert.deepEqual(state(), { ...NOTHING, error: { code, message: `${code} says the server` } }, code);
    await pass(m, 60_000);
    assert.equal(calls.length, 1, code);
  }
});

test('once the seller counts, a request that got lost does not end the wait; it is asked again after 5 seconds', async () => {
  const html = { status: 502, get body() { throw new SyntaxError('<html>'); } };
  const offline = { get status() { throw new TypeError('Failed to fetch'); } };
  answers = [COUNTING, html, offline, COUNTING, ok(priceOf(RED))];
  const m = await probe();
  await ask(m);
  await pass(m, 2000);
  assert.deepEqual([calls.length, state()], [2, { ...NOTHING, busy: true, waiting: { says: 'SELLER_COUNTING says the server', seconds: 2 } }]);
  await pass(m, 4000);
  assert.equal(calls.length, 2);
  await pass(m, 1000);
  assert.deepEqual([calls.length, now().busy], [3, true]);
  await pass(m, 5000);
  await pass(m, 2000);
  assert.deepEqual([calls.length, now().price?.rows], [5, 214]);
  // A refusal ends it, also then; and a network that stays away does after the 4 minutes.
  answers = [COUNTING, refuse(409, 'DATASET_NO_ROWS')];
  await ask(m);
  await pass(m, 2000);
  assert.deepEqual([now().busy, now().error.code], [false, 'DATASET_NO_ROWS']);
  answers = [COUNTING, offline];
  await ask(m);
  for (let s = 0; s < 240; s++) await pass(m, 1000);
  assert.match(now().error.message, /no price after 4 minutes/);
});

test('no network, or an answer that is not one, is said; signed out meanwhile, the page asks to sign in', async () => {
  const m = await probe();
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await ask(m);
  assert.match(now().error.message, /Junction41 did not answer/);
  globalThis.fetch = async () => ({ ok: false, status: 500, headers: { get: () => null }, json: async () => { throw new SyntaxError('<html>'); }, clone() { return this; } });
  await ask(m);
  assert.match(now().error.message, /Junction41 did not answer/);
  answers = [refuse(401, 'UNAUTHORIZED')];
  globalThis.fetch = async () => ({ ok: false, status: 401, headers: { get: () => null }, json: async () => refuse(401, 'UNAUTHORIZED').body, clone() { return this; } });
  await ask(m);
  assert.deepEqual(state(), NOTHING);
});
