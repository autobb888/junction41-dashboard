// How often a page asks for names: Junction41 takes 10 questions a minute, with 50 addresses each.
import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createNameQueue } from './nameQueue.js';

const { setTimeout: realTimeout } = globalThis; // the tests put a clock of their own in its place
const soon = () => new Promise((r) => { realTimeout(r, 0); });
const pass = async (ms) => { mock.timers.tick(ms); await soon(); };
const many = (n, of = 'iAddress') => Array.from({ length: n }, (_, i) => `${of}${i}`);
const refused = (seconds) => ({ ok: false, status: 429, headers: new Headers(seconds ? { 'retry-after': seconds } : {}), json: async () => ({}) });

let asked, found, how, queue;
beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  [asked, found, how] = [[], {}, (addresses) => Response.json({ data: Object.fromEntries(addresses.filter((a) => a !== 'iNobody').map((a) => [a, `${a}@`])) })];
  queue = createNameQueue({ ask: async (addresses) => { asked.push(addresses); return how(addresses); }, onNames: (names) => Object.assign(found, names) });
  queue.start();
});
afterEach(() => { queue.stop(); mock.timers.reset(); });
const want = (addresses) => addresses.forEach(queue.want);

test('many addresses, wanted again at each redraw: each is asked for once, at most 50 in a question', async () => {
  const all = many(120);
  let answer;
  const promise = new Promise((r) => { answer = r; });
  const real = how;
  how = async (addresses) => { await promise; return real(addresses); };
  for (let redraw = 0; redraw < 10; redraw++) { want(all); await pass(30); }
  assert.deepEqual(asked.map((one) => one.length), [50, 50, 20]);
  assert.deepEqual(asked.flat().sort(), [...all].sort());
  answer();
  await soon();
  assert.equal(Object.keys(found).length, 120);
});

test('one for which no name came back is asked for again only after some minutes', async () => {
  want(['iNobody']);
  await pass(50);
  for (let i = 0; i < 17; i++) { want(['iNobody']); await pass(10_000); }
  assert.equal(asked.length, 1);
  for (let i = 0; i < 2; i++) { want(['iNobody']); await pass(10_000); }
  assert.equal(asked.length, 2);
});

test('and so is one whose question got no answer', async () => {
  for (const fails of [() => { throw new TypeError('network'); }, () => new Response('', { status: 503 }), () => new Response('a page', { status: 200 })]) {
    asked = [];
    how = fails;
    want([`iWith${fails}`]);
    await pass(50);
    for (let i = 0; i < 6; i++) { want([`iWith${fails}`]); await pass(10_000); }
    assert.equal(asked.length, 1, String(fails));
  }
});

test('after a 429 nothing is asked for as long as Junction41 says, and then all that is open in one go', async () => {
  for (const [seconds, waits] of [['20', 20_000], [null, 60_000]]) {
    asked = [];
    const real = how;
    const [first, later] = [many(3, `iFirst${waits}x`), many(4, `iLater${waits}x`)];
    how = () => refused(seconds);
    want(first);
    await pass(50);
    how = real;
    for (let at = 0; at < waits - 1000; at += 1000) { want(first); want(later); await pass(1000); }
    assert.equal(asked.length, 1, `${seconds}: it waits`);
    await pass(1000);
    assert.deepEqual(asked.slice(1).map((one) => [...one].sort()), [[...first, ...later].sort()]);
    assert.ok([...first, ...later].every((a) => found[a]));
  }
});

test('one 429 also holds the question that was about to go', async () => {
  let answer;
  how = () => new Promise((r) => { answer = r; });
  want(['iOne']);
  await pass(50);
  want(['iTwo']);
  answer(refused('30'));
  await soon();
  await pass(29_000);
  assert.equal(asked.length, 1);
  await pass(1000);
  assert.deepEqual(asked[1].sort(), ['iOne', 'iTwo']);
});

test('stopped it asks nothing, and what is wanted meanwhile goes once it starts', async () => {
  queue.stop();
  want(['iOne']);
  await pass(5000);
  assert.deepEqual(asked, []);
  queue.start();
  await pass(50);
  assert.deepEqual(asked, [['iOne']]);
});
