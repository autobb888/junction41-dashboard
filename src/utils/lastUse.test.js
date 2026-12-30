// A page that stands open asks by itself, and that isn't somebody being there: it says for how long nobody has used it.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-utils/fakeStorage.js';

const MIN = 60_000;
let clock, no = 0;
beforeEach((t) => {
  clock = t.mock.timers;
  clock.enable({ apis: ['Date'], now: Date.parse('2026-12-30T12:00:00Z') });
  globalThis.localStorage = fakeStorage();
});
afterEach(() => { clock.reset(); delete globalThis.localStorage; });

/** A tab that is opened now, with a module of its own. `does(what)`: somebody does that in it. */
async function tab({ isWatched = true } = {}) {
  no += 1;
  const uses = await import(`./lastUse.js?tab=${no}`);
  const heard = new Map();
  if (isWatched) uses.watchUse({ addEventListener: (what, fn, how) => { assert.deepEqual(how, { capture: true, passive: true }); heard.set(what, fn); } });
  return { ...uses, heard, does: (what, isTrusted = true) => heard.get(what)?.({ isTrusted }) };
}
const CALL = { credentials: 'include', method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' };
/** What such a call says now: seconds, or null for in use. */
const says = (at, call = CALL) => new Headers(at.withUse(call).headers).get('X-J41-Unused');

test('somebody is there: a call goes out as it is. After half a minute it says for how many seconds nobody was', async () => {
  const page = await tab();
  clock.tick(29_999);
  assert.equal(page.withUse(CALL), CALL);
  clock.tick(1);
  assert.equal(says(page), '30');
  clock.tick(61 * MIN);
  assert.equal(says(page), String(61 * 60 + 30));
  const { headers, ...more } = page.withUse(CALL);
  assert.equal(headers.get('content-type'), 'application/json');
  assert.deepEqual({ ...more, headers: CALL.headers }, CALL);
  assert.equal(says(page, { credentials: 'include' }), String(61 * 60 + 30), 'also one without headers');
});

test('only a call that brings the sign-in says it: a stranger\'s server would refuse a header that it doesn\'t know', async () => {
  const page = await tab();
  clock.tick(20 * MIN);
  for (const call of [{}, { method: 'POST' }, { credentials: 'omit' }]) assert.equal(page.withUse(call), call);
});

test('a key, a press, a scroll and a touch are use, and nothing that the page does by itself', async () => {
  const page = await tab();
  assert.deepEqual([...page.heard.keys()].sort(), ['click', 'input', 'keydown', 'pointerdown', 'touchmove', 'touchstart', 'wheel']); // 'scroll' comes too when a chat moves to its last message
  for (const what of page.heard.keys()) {
    clock.tick(20 * MIN);
    page.does(what, false);
    assert.equal(says(page), '1200', `${what} by a program on the page`);
    page.does(what);
    assert.equal(says(page), null, what);
  }
});

test('use in one tab counts for all, also for one that is opened later', async () => {
  const [one, other] = [await tab(), await tab()];
  clock.tick(20 * MIN);
  one.does('keydown');
  assert.deepEqual([says(one), says(other)], [null, null]);
  clock.tick(20 * MIN);
  assert.deepEqual([says(one), says(other)], ['1200', '1200']);
  const late = await tab(); // whoever opens a page is there
  assert.deepEqual([says(late), says(one)], [null, null]);
});

test('somebody types: that is written down for the other tabs every five seconds, not with each key', async () => {
  const page = await tab();
  let writes = 0;
  globalThis.localStorage = { getItem: () => null, setItem: () => { writes += 1; } };
  for (let i = 0; i < 100; i += 1) { clock.tick(100); page.does('keydown'); }
  assert.equal(writes, 2);
});

test('a browser that keeps nothing: each tab knows of itself', async () => {
  delete globalThis.localStorage;
  const [one, other] = [await tab(), await tab()];
  clock.tick(20 * MIN);
  one.does('wheel');
  assert.deepEqual([says(one), says(other)], [null, '1200']);
});

test('the clock is set back, or something else is kept there: that is no use', async () => {
  const page = await tab();
  for (const kept of [String(Date.now() + 600 * MIN), 'soon', '']) {
    clock.tick(MIN);
    localStorage.setItem('j41-used', kept);
    assert.match(says(page), /^\d{2,3}$/);
  }
});

test('Junction41 hears of a use in time, although nothing was asked: five minutes after the last that it knows of', async () => {
  const page = await tab();
  let told = 0;
  page.tellOfUse(() => { told += 1; page.withUse(CALL); });
  for (let i = 0; i < 4; i += 1) { clock.tick(MIN); page.does('wheel'); }
  assert.equal(told, 0);
  clock.tick(MIN);
  page.does('wheel');
  assert.equal(told, 1);
  clock.tick(MIN);
  page.does('wheel');
  assert.equal(told, 1);
  clock.tick(55 * MIN); // what the page asks by itself meanwhile says nothing new
  page.withUse(CALL);
  page.does('keydown');
  assert.equal(told, 2);
  clock.tick(4 * MIN);
  page.does('keydown');
  page.withUse(CALL); // something was asked: that said it
  clock.tick(4 * MIN);
  page.does('keydown');
  assert.equal(told, 2);
  page.tellOfUse(null);
  clock.tick(20 * MIN);
  page.does('keydown');
});

test('a worker has no keys and no storage: it goes by what the page says', async () => {
  delete globalThis.localStorage;
  const worker = await tab({ isWatched: false });
  worker.hearUse(Date.now());
  assert.equal(says(worker), null);
  clock.tick(20 * MIN);
  assert.equal(says(worker), '1200');
  worker.hearUse(Date.now() - 5 * MIN);
  assert.equal(says(worker), '300');
  worker.hearUse(Date.now() - 10 * MIN);
  worker.hearUse(undefined);
  assert.equal(says(worker), '300');
});
