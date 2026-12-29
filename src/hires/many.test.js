// One hire that many read and write: two browsers of the buyer, two tabs that write at once, forty devices one after the other. And a whole hire from the
// order to the end with one word in everything that somebody writes: that word is for the two of them, and for nobody else.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { hireSeller } from '../test-utils/hireSeller.js';
import { hireServer, tinyLocks } from '../test-utils/hireServer.js';
import { hireTab, verusLib } from '../test-utils/hireTab.js';
import { holds } from '../test-utils/holds.js';
import { idOf, wallet } from '../test-utils/phone.js';
import { tinyIdb } from '../test-utils/tinyIdb.js';

const PERSON = idOf('a buyer');
const jobId = 'job-1';
let now, server, seller;
const realFetch = globalThis.fetch;
beforeEach(async () => {
  now = Date.parse('2026-12-28T12:00:00Z');
  seller = await hireSeller('a seller', { now: () => Math.floor(now / 1000) });
  server = hireServer({ person: PERSON, now: () => now, listings: { svc1: seller } });
  globalThis.fetch = (...a) => server.fetch(...a);
});
afterEach(() => { globalThis.fetch = realFetch; });

const box = () => ({ idb: tinyIdb(), locks: tinyLocks() });
const tab = (it) => hireTab({ ...it, now: () => now });
/** The key of this browser, by one scan with the person's wallet. */
async function scan(one) {
  await one.ask('askKey', {});
  const [requestId, request] = [...server.requests].at(-1);
  server.answer(requestId, wallet(await verusLib(), 'the wallet').answer({ ...request, requestId }));
  await one.ask('key', {});
}
async function browser() {
  const it = box();
  const one = await tab(it);
  await scan(one);
  return { ...it, one };
}
async function order({ one }, text) {
  const which = { serviceId: 'svc1', seller: seller.id };
  const { ref } = await one.ask('order', { ...which, draft: { text, day: '', time: '' }, deadline: null, seen: await one.ask('seller', which) });
  await server.phoneSigns('a buyer');
  await one.ask('orderAt', { ref });
  return server.hires.get(jobId);
}
async function running(where, text = 'Translate it.') {
  const hire = await order(where, text);
  await seller.takes(hire);
  hire.paid();
  return hire;
}
const all = async (one) => {
  const items = [];
  for (let last = 0, before = -1; last !== before;) {
    const part = await one.ask('hire', { jobId, after: last });
    items.push(...part.items);
    [before, last] = [last, part.last];
  }
  return items;
};
const words = (items) => items.map((i) => i.text);
const say = (one, text) => one.ask('say', { jobId, text });

test('two browsers of one person: each reads all of it, writes, and pays by the same signed order; the seller hears both', async () => {
  const [desk, phone] = [await browser(), await browser()];
  const hire = await running(desk);
  await say(desk.one, 'From the desk.');
  await say(phone.one, 'From the phone.');
  await seller.says(hire, 'chat', 'I hear you.');
  await say(desk.one, 'And again.');
  const heard = await seller.hears(hire);
  assert.deepEqual(heard.map((m) => m.text), ['From the desk.', 'From the phone.', 'And again.']);
  assert.ok(heard.every((m) => !m.warnings?.length), JSON.stringify(heard));
  for (const { one } of [desk, phone]) {
    const items = await all(one);
    assert.deepEqual(words(items), ['From the desk.', 'From the phone.', 'I hear you.', 'And again.']);
    assert.ok(items.every((i) => i.missing === 0 && i.code === null));
    assert.deepEqual((await one.ask('hire', { jobId, after: 0 })).agreed, { payTo: seller.id, amount: '3.5', fee: '0.175', currency: 'VRSCTEST' });
  }
});

test('two tabs that write at the same moment, ten each: no number twice, nothing lost, and both read all of it', async () => {
  const one = await browser();
  const hire = await running(one);
  const two = await tab(one);
  await Promise.all(Array.from({ length: 10 }, (_, i) => [say(one.one, `a${i}`), say(two, `b${i}`)]).flat());
  const heard = words(await seller.hears(hire));
  const mine = (who) => heard.filter((t) => t.startsWith(who));
  assert.deepEqual([mine('a').length, mine('b').length, new Set(heard).size], [10, 10, 20]);
  for (const it of [one.one, two]) assert.deepEqual(words(await all(it)).sort(), [...heard].sort());
});

test('forty devices in one hire, each signed in anew: the first one and the last one read the same, and nothing of it is odd', async () => {
  const first = await browser();
  const hire = await running(first);
  await say(first.one, 'device 0');
  let last;
  for (let i = 1; i < 40; i += 1) {
    last = await browser();
    await say(last.one, `device ${i}`);
    if (i % 8 === 0) await seller.says(hire, 'chat', `I read up to ${i}.`);
  }
  const heard = await seller.hears(hire);
  assert.deepEqual(words(heard), Array.from({ length: 40 }, (_, i) => `device ${i}`));
  await say(first.one, 'the first one again');
  const [a, b] = [await all(first.one), await all(last.one)];
  assert.equal(a.length, 45);
  assert.deepEqual(a, b);
  assert.ok(a.every((i) => i.missing === 0 && i.code === null));
});

test('one word in everything that the two write, from the order to the end: Junction41 never gets it, and it lies in no browser', async () => {
  const WORD = 'marmalade';
  const where = await browser();
  const { one } = where;
  const hire = await running(where, `Translate the ${WORD} contract.`);
  const { kept } = await one.ask('lock', { draft: { text: `half a ${WORD} thought` } });
  await say(one, `About the ${WORD}.`);
  await one.ask('sendFile', { jobId, file: new File([`${WORD}, page one`], `${WORD}.txt`, { type: 'text/plain' }) });
  await seller.says(hire, 'chat', `Which ${WORD}?`);

  async function step(fields) {
    await one.ask('step', { jobId, ...fields });
    assert.ok(!holds([...server.orders.values()], WORD), fields.action);
    await server.phoneSigns('a buyer');
    assert.equal((await one.ask('stepAt', { jobId })).is, 'done', fields.action);
  }
  await step({ action: 'more', text: `More time for the ${WORD}.`, amount: '1.5' });
  const asked = await seller.asks(hire, { amount: 2, text: `The ${WORD} is long.` });
  await step({ action: 'more_yes', askId: asked.id });
  await seller.delivers(hire, `The ${WORD}.`, [await seller.uploads(hire, `${WORD}-done.txt`, Buffer.from(WORD))]);
  await one.ask('sendBack', { jobId, text: `Too little ${WORD}.` });
  await step({ action: 'dispute', text: `There is no ${WORD} in it.` });
  await seller.answers(hire, { action: 'rework', text: `I add ${WORD}.` });
  await step({ action: 'rework_accept' });
  await seller.delivers(hire, `With ${WORD}.`);
  await one.ask('hire', { jobId, after: 0 });
  await step({ action: 'complete' });
  assert.equal(hire.status, 'completed');

  const read = await all(one);
  assert.deepEqual(words(read).filter((t) => t?.includes(WORD)), [`About the ${WORD}.`, `Which ${WORD}?`, `More time for the ${WORD}.`, `The ${WORD} is long.`, `The ${WORD}.`,
    `Too little ${WORD}.`, `There is no ${WORD} in it.`, `Rework at no cost.\nI add ${WORD}.`, `With ${WORD}.`], 'and the person reads all of it');
  assert.ok(read.some((i) => i.files?.some((f) => f.name === `${WORD}.txt`)));
  for (const [place, things] of Object.entries({ 'what was asked of Junction41': server.asked, 'what Junction41 has': [hire.log, hire.body, [...hire.stored]], 'this browser': where.idb.all(), 'the draft of this tab': kept })) assert.ok(!holds(things, WORD), place);
});
