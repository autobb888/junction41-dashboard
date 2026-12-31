// The price of a question on a dataset: asked on a press, asked again while the seller counts, and gone with the first change of the question.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-utils/fakeStorage.js';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';

const mount = await loadForMount(null, {
  source: `
  import { useSalePrice } from './hooks/useSalePrice.js';
  export default function Probe({ which }) {
    globalThis.__price = useSalePrice(which, { onChanged: (now) => globalThis.__changed.push(now) });
    globalThis.__drawn.push([which?.question, globalThis.__price.price]);
    return null;
  }`,
  stubs: {
    'context/AuthContext': "export const useAuth = () => ({ user: { verusId: 'iBuyer' } });",
    'hires/hireWorker.js': 'export const askHires = (...a) => globalThis.__ask(...a);',
    'utils/accounts': 'export const asksForIt = async (id) => globalThis.__asksForIt(id);',
  },
});

const RED = { buy: 'rows', where: [{ field: 'color', op: 'eq', value: 'red' }] };
const GREEN = { buy: 'rows', where: [{ field: 'color', op: 'eq', value: 'green' }] };
const item = { datasetId: 'orchard-2026', isSkill: false, edition: { number: 3, sha256: 'ab'.repeat(32) } };
const OF = { serviceId: 'svc1', seller: 'iSeller', item, question: RED };
const priced = (rows = 214) => ({ is: 'priced', payTo: 'iSeller', sale: { rows, amount: '0.214' } });
const COUNTING = { is: 'counting', code: 'SELLER_COUNTING' };
const BUSY = { is: 'counting', code: 'SELLER_BUSY' };
const wrong = (code) => Object.assign(new Error(code), { code });

let calls; // what the worker was asked
let answers; // what each next question gets; the last one is repeated. An error is thrown, a promise makes it wait.
let timers;
let open;
beforeEach(() => {
  [calls, open, answers] = [[], [], [priced()]];
  globalThis.sessionStorage = fakeStorage();
  globalThis.__drawn = []; // each drawing: [the question, the price with it]
  globalThis.__changed = [];
  globalThis.__asksForIt = async () => false;
  timers = installFakeTimers(1_000_000);
  globalThis.__ask = async (type, which) => {
    calls.push({ type, which });
    const answer = await (answers.length > 1 ? answers.shift() : answers[0]);
    if (answer instanceof Error) throw answer;
    return answer;
  };
});
afterEach(() => { open.forEach((m) => m.mounted && m.unmount()); timers.restore(); });
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); };
async function probe(which = OF) {
  const m = mount({ which });
  open.push(m);
  await settle();
  m.to = (next) => m.rerender({ which: next });
  return m;
}
const now = () => globalThis.__price;
async function ask(m) { m.act(() => now().ask()); await settle(); }
async function pass(m, ms) { m.act(() => timers.advance(ms)); await settle(); }
const NOTHING = { price: null, busy: false, waiting: null, error: null };
const state = () => { const { price, busy, waiting, error } = now(); return { price, busy, waiting, error }; };
const refused = () => [now().busy, now().price, now().error?.code];

test('nothing is asked before the button; then the worker is, for this very question, once', async () => {
  const m = await probe();
  assert.deepEqual([calls.length, state()], [0, NOTHING]);
  m.act(() => now().ask());
  assert.deepEqual([now().busy, now().waiting], [true, { code: null, seconds: 0 }]);
  await settle();
  assert.deepEqual(calls, [{ type: 'salePrice', which: OF }]);
  assert.deepEqual(state(), { ...NOTHING, price: priced() });
  await pass(m, 60_000);
  assert.equal(calls.length, 1);
  assert.deepEqual(timers.active(), []);
});

test('another question, another edition, another dataset or no question at all takes the price down, for good', async () => {
  const other = (over) => ({ ...OF, item: { ...item, ...over } });
  for (const change of [{ ...OF, question: GREEN }, { ...OF, question: { buy: 'whole' } }, null, other({ edition: { number: 4, sha256: 'cd'.repeat(32) } }), other({ datasetId: 'pears' }), { ...OF, seller: 'iOther' }]) {
    const m = await probe();
    await ask(m);
    assert.ok(now().price);
    m.to(change);
    assert.deepEqual(state(), NOTHING, JSON.stringify(change));
    m.to(OF);
    assert.deepEqual(state(), NOTHING, 'changed back: it has to be asked again');
    m.to(change);
    if (change === null) { const asked = calls.length; await ask(m); assert.equal(calls.length, asked, 'there is nothing to ask'); }
  }
  const m = await probe();
  await ask(m);
  m.to(structuredClone(OF));
  assert.ok(now().price, 'the same question again');
});

test('the answer to an older question is dropped', async () => {
  let late;
  answers = [new Promise((r) => { late = r; }), priced(3)];
  const m = await probe();
  await ask(m);
  m.to({ ...OF, question: GREEN });
  await ask(m);
  assert.equal(now().price.sale.rows, 3);
  late(priced());
  await settle();
  assert.equal(now().price.sale.rows, 3);
  m.to(OF);
  assert.ok(globalThis.__drawn.every(([question, price]) => !price || price.sale.rows === (question === GREEN ? 3 : 214)), 'never one drawing of a price beside another question');
});

test('asked twice: the first asking ends, and nothing is asked while a question waits for its answer', async () => {
  answers = [COUNTING];
  const m = await probe();
  await ask(m);
  await ask(m);
  assert.equal(timers.active().length, 1);
  answers = [new Promise(() => {})];
  await pass(m, 2000);
  assert.equal(calls.length, 3);
  await pass(m, 30_000);
  assert.equal(calls.length, 3);
  assert.equal(now().waiting.seconds, 32);
});

test('while the seller counts, the same question is asked again every 2 seconds, until there is a price; a busy one after 5', async () => {
  answers = [COUNTING, COUNTING, BUSY, priced()];
  const m = await probe();
  await ask(m);
  assert.deepEqual(state(), { ...NOTHING, busy: true, waiting: { code: 'SELLER_COUNTING', seconds: 0 } });
  await pass(m, 1000);
  assert.deepEqual([calls.length, now().waiting.seconds], [1, 1]);
  await pass(m, 1000);
  assert.deepEqual([calls.length, now().waiting.seconds], [2, 2]);
  await pass(m, 2000);
  assert.deepEqual([calls.length, now().waiting.code], [3, 'SELLER_BUSY']);
  await pass(m, 4000);
  assert.equal(calls.length, 3);
  await pass(m, 1000);
  assert.deepEqual([calls.length, state()], [4, { ...NOTHING, price: priced() }]);
  for (const c of calls) assert.deepEqual(c, calls[0]);
  await pass(m, 60_000);
  assert.equal(calls.length, 4);
});

test('stopped, closed or changed while the seller counts: nothing is asked any more', async () => {
  for (const end of [(m) => m.act(() => now().clear()), (m) => m.unmount(), (m) => m.to({ ...OF, question: { buy: 'whole' } })]) {
    [calls, answers] = [[], [COUNTING]];
    const m = await probe();
    await ask(m);
    end(m);
    if (m.mounted) assert.deepEqual(state(), NOTHING);
    assert.deepEqual(timers.active(), []);
    await pass(m, 60_000);
    assert.equal(calls.length, 1);
  }
});

test('stopped while a question is on its way: its answer starts nothing', async () => {
  let late;
  answers = [new Promise((r) => { late = r; })];
  const m = await probe();
  await ask(m);
  await pass(m, 30_000);
  assert.deepEqual(now().waiting, { code: null, seconds: 30 }, 'how long is known before the seller says anything');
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
  assert.deepEqual(refused(), [false, null, 'NO_PRICE_IN_TIME']);
  await pass(m, 60_000);
  assert.equal(calls.length, asked);
  answers = [priced()];
  await ask(m);
  assert.ok(now().price, 'it can be asked again');
});

test('a refusal is the answer: it is not asked again by itself', async () => {
  for (const code of ['DATASET_NO_ROWS', 'TOO_MANY_QUESTIONS', 'SELLER_UNREACHABLE', 'UNREACHABLE', 'HTTP_502']) {
    [calls, answers] = [[], [wrong(code)]];
    const m = await probe();
    await ask(m);
    assert.deepEqual(refused(), [false, null, code]);
    await pass(m, 60_000);
    assert.equal(calls.length, 1, code);
  }
});

test('once the seller counts, an answer that got lost does not end the wait; it is asked again after 5 seconds', async () => {
  answers = [COUNTING, wrong('UNREACHABLE'), wrong('HTTP_502'), COUNTING, priced()];
  const m = await probe();
  await ask(m);
  await pass(m, 2000);
  assert.deepEqual([calls.length, state()], [2, { ...NOTHING, busy: true, waiting: { code: 'SELLER_COUNTING', seconds: 2 } }]);
  await pass(m, 4000);
  assert.equal(calls.length, 2);
  await pass(m, 1000);
  assert.deepEqual([calls.length, now().busy], [3, true]);
  await pass(m, 5000);
  await pass(m, 2000);
  assert.deepEqual([calls.length, now().price?.sale.rows], [5, 214]);
  // A refusal ends it, also then.
  answers = [COUNTING, wrong('DATASET_NO_ROWS')];
  await ask(m);
  await pass(m, 2000);
  assert.deepEqual(refused(), [false, null, 'DATASET_NO_ROWS']);
});

test('another edition: nothing is priced, and the page gets what is sold now', async () => {
  answers = [COUNTING, { is: 'changed', now: { datasetId: 'orchard-2026', edition: { number: 4 } } }];
  const m = await probe();
  await ask(m);
  await pass(m, 2000);
  assert.deepEqual([state(), globalThis.__changed], [NOTHING, [{ datasetId: 'orchard-2026', edition: { number: 4 } }]]);
  await pass(m, 60_000);
  assert.equal(calls.length, 2);
});

test('whoever asked for SovGuard in this tab a moment ago is told before the seller is asked anything', async () => {
  globalThis.__asksForIt = async (id) => id === 'iBuyer';
  const m = await probe();
  await ask(m);
  assert.deepEqual([refused(), calls], [[false, null, 'ACCOUNT_ASKS_FOR_SOVGUARD'], []]);
});

test('what an order brings takes the place of the price: a refusal, or the price as it is now', async () => {
  const m = await probe();
  await ask(m);
  m.act(() => now().refuse(wrong('SALE_NOT_COUNTED')));
  assert.deepEqual(refused(), [false, null, 'SALE_NOT_COUNTED']);
  m.act(() => now().take(priced(5)));
  assert.deepEqual(state(), { ...NOTHING, price: priced(5) });
});
