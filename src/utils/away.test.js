// Somebody was away for more than an hour: what they press opens the sign-in window by itself, and is sent again once they have signed in.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { talkTo } from './talkToWorker.js';
import { hearUse } from './lastUse.js';
import { askAnew, askThePage, letGo, onWaiting, scanAgain, setScan, watchFetch, whatWaits } from './away.js';
import { watchPresses } from './lastPress.js';

const AWAY = () => new Response(JSON.stringify({ error: { code: 'SESSION_NOT_FRESH', message: 'You were away for a while. Scan once to go on.' } }), { status: 403 });
const GOOD = () => new Response(JSON.stringify({ data: { id: 'w1' } }), { status: 200 });

let sent, isAway, windows, server, page, clock;
let day = Date.parse('2026-12-30T12:00:00Z'); // each test has one of its own: the module knows when they signed in last
beforeEach((t) => {
  clock = t.mock.timers;
  clock.enable({ apis: ['Date'], now: day += 24 * 3_600_000 });
  [sent, isAway, windows] = [[], true, []];
  server = async (url, options = {}) => { sent.push({ url, options, isGivenUp: options.signal?.aborted ?? false }); return isAway ? AWAY() : GOOD(); };
  page = { fetch: server };
  watchFetch(page);
  setScan(() => new Promise((resolve) => { windows.push((isDone, scannedAt = Date.now()) => { if (isDone) isAway = false; resolve(isDone && scannedAt); }); }));
});
afterEach(() => { clock.reset(); });
const settle = () => new Promise((r) => { setTimeout(r, 5); });
const POST = { method: 'POST', body: '{"url":"https://x"}', headers: { 'Content-Type': 'application/json' } };

test('what was pressed waits for the scan, and is sent again as it was', async () => {
  const asked = page.fetch('/v1/me/webhooks', POST);
  await settle();
  assert.deepEqual([sent.length, windows.length], [1, 1]);
  windows[0](true);
  const res = await asked;
  assert.deepEqual([res.status, (await res.json()).data.id], [200, 'w1']);
  assert.deepEqual(sent.map(({ url, options }) => [url, options]), [['/v1/me/webhooks', POST], ['/v1/me/webhooks', POST]]);
});

test('the window is closed: nothing is sent again, and the page gets the sentence', async () => {
  const asked = page.fetch('/v1/me/webhooks', POST);
  await settle();
  windows[0](false);
  const res = await asked;
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error.message, 'You were away for a while. Scan once to go on.');
  assert.equal(sent.length, 1);
});

const MIN = 60_000;
const LATE = 'That was a while ago, so nothing was sent. Press it again if you still want it.';
const sentence = async (res) => { const { code, message } = (await res.json()).error; return [res.status, code, message]; };

test('three minutes after the press the scan sends nothing: whoever scans may be somebody else than who pressed. The page says so', async () => {
  const soon = page.fetch('/soon', POST);
  await settle();
  clock.tick(3 * MIN - 1);
  windows[0](true);
  assert.equal((await soon).status, 200);

  isAway = true;
  sent = [];
  const [late, read] = [page.fetch('/late', POST), page.fetch('/read')];
  await settle();
  clock.tick(3 * MIN);
  windows[1](true);
  assert.deepEqual(await sentence(await late), [403, 'PRESSED_LONG_AGO', LATE]);
  assert.equal((await read).status, 200, 'what is only read comes, whenever it was asked');
  assert.deepEqual(sent.map((s) => s.url), ['/late', '/read', '/read']);
});

test('what counts is when the phone answered, not when Junction41 could check it; and each press has its own time', async () => {
  const first = page.fetch('/first', POST);
  await settle();
  clock.tick(2 * MIN);
  const second = page.fetch('/second', POST);
  await settle();
  clock.tick(2 * MIN);
  const scannedAt = Date.now();
  clock.tick(20 * MIN);
  windows[0](true, scannedAt);
  assert.deepEqual([(await first).status, (await second).status], [403, 200]);
});

test('it was under way while they signed in, and was pressed long before: that isn\'t sent again either', async () => {
  const answers = [];
  const slow = { fetch: () => new Promise((resolve) => { answers.push(resolve); }) };
  watchFetch(slow);
  const [late, read] = [slow.fetch('/slow', POST), slow.fetch('/slow')];
  clock.tick(3 * MIN);
  const pressed = page.fetch('/a', POST);
  await settle();
  windows[0](true);
  await pressed;
  for (const answer of answers.splice(0)) answer(AWAY());
  assert.deepEqual(await sentence(await late), [403, 'PRESSED_LONG_AGO', LATE]);
  await settle();
  answers[0](GOOD());
  assert.equal((await read).status, 200);
});

test('the clock was set back meanwhile: nobody knows how long ago it was, so it isn\'t sent', async () => {
  const asked = page.fetch('/a', POST);
  await settle();
  windows[0](true, Date.now() - 1);
  assert.equal((await asked).status, 403);
});

test('the window can say what waits, by the name of what was pressed, and let go of it. The scan goes on', async (t) => {
  const does = {};
  watchPresses({ addEventListener: (what, fn) => { does[what] = fn; } });
  const press = (name) => does.click({ isTrusted: true, target: { closest: () => ({ innerText: name, getAttribute: () => null }) } });
  let told = 0;
  const forget = onWaiting(() => { told += 1; });
  t.after(forget);
  const waits = () => whatWaits().map(({ isRead, name, at }) => [isRead, name, Date.now() - at]);

  assert.deepEqual(waits(), []);
  press('Reject Delivery');
  clock.tick(1000);
  const read = page.fetch('/read');
  const pressed = page.fetch('/a', POST);
  await settle();
  assert.deepEqual(waits(), [[true, 'Reject Delivery', 0], [false, 'Reject Delivery', 0]]);
  clock.tick(MIN);
  const other = page.fetch('/b', POST);
  await settle();
  assert.deepEqual(waits().at(-1), [false, null, 0], 'nothing was pressed just before this');
  assert.equal(told, 3);

  letGo();
  const LEFT = [403, 'NOT_WANTED', 'You chose not to do this, so nothing was sent.'];
  assert.deepEqual([await sentence(await pressed), await sentence(await other)], [LEFT, LEFT]);
  assert.deepEqual([waits().length, told], [1, 4]);
  windows[0](true);
  assert.equal((await read).status, 200);
  assert.deepEqual([waits(), windows.length, sent.map((s) => s.url)], [[], 1, ['/read', '/a', '/b', '/read']]);
});

test('nothing waits any more once the window is closed', async () => {
  const asked = page.fetch('/a', POST);
  await settle();
  windows[0](false);
  assert.deepEqual([(await asked).status, whatWaits()], [403, []]);
});

test('one window for all that waits, and each is sent again', async () => {
  const asked = [page.fetch('/a', POST), page.fetch('/b', { method: 'DELETE' }), page.fetch('/c')];
  await settle();
  assert.equal(windows.length, 1);
  windows[0](true);
  assert.deepEqual((await Promise.all(asked)).map((res) => res.status), [200, 200, 200]);
  assert.deepEqual(sent.slice(3).map((s) => s.url), ['/a', '/b', '/c']);
});

test('an answer that was under way during the scan opens no second window', async () => {
  let answer;
  const slow = { fetch: () => new Promise((resolve) => { answer = resolve; }) };
  watchFetch(slow);
  const late = slow.fetch('/slow', POST);
  const first = page.fetch('/a', POST);
  await settle();
  clock.tick(1000);
  windows[0](true);
  await first;
  answer(AWAY());
  await settle();
  answer(GOOD());
  assert.equal((await late).status, 200);
  assert.equal(windows.length, 1);
});

test('it is sent again only once: who is still refused hears it', async () => {
  const asked = page.fetch('/a', POST);
  await settle();
  windows[0](true);
  isAway = true;
  assert.equal((await asked).status, 403);
  assert.deepEqual([sent.length, windows.length], [2, 1]);
});

test('who closed the window isn\'t asked again by what a page reads, only by what they press', async () => {
  const read = page.fetch('/v1/internal/admin-stats');
  await settle();
  windows[0](false);
  await read;
  assert.equal((await page.fetch('/v1/internal/admin-stats')).status, 403);
  assert.equal(windows.length, 1);
  askAnew(); // they pressed "Scan to go on"
  const again = page.fetch('/v1/internal/admin-stats');
  await settle();
  assert.equal(windows.length, 2);
  windows[1](false);
  await again;
  const pressed = page.fetch('/a', POST);
  await settle();
  assert.equal(windows.length, 3);
  windows[2](true);
  await pressed;
  isAway = true; // they went away once more
  const later = page.fetch('/v1/internal/admin-stats');
  await settle();
  assert.equal(windows.length, 4);
  windows[3](true);
  assert.equal((await later).status, 200);
});

test('the time limit of a call doesn\'t run while somebody looks for their phone', async () => {
  const limit = new AbortController();
  const asked = page.fetch('/a', { ...POST, signal: limit.signal });
  await settle();
  limit.abort();
  clock.reset();
  clock.enable({ apis: ['Date', 'setTimeout'], now: day });
  windows[0](true);
  assert.equal((await asked).status, 200);
  assert.equal(sent[1].isGivenUp, false);
  clock.tick(29_999);
  assert.equal(sent[1].options.signal.aborted, false, 'and it has a limit of its own again');
  clock.tick(1);
  assert.equal(sent[1].options.signal.aborted, true);
});

test('every other answer goes through as it is, unread', async () => {
  for (const [status, body] of [[403, '{"error":{"code":"FORBIDDEN"}}'], [403, 'a page of somebody else'], [401, '{"error":{"code":"SESSION_NOT_FRESH"}}'], [200, '{"data":1}']]) {
    const other = { fetch: async () => new Response(body, { status }) };
    watchFetch(other);
    const res = await other.fetch('/a', POST);
    assert.deepEqual([res.status, await res.text()], [status, body]);
  }
  assert.equal(windows.length, 0);
});

test('a question that nobody pressed for can say so', async () => {
  assert.equal((await page.fetch('/v1/internal/admin-stats', { isQuiet: true })).status, 403);
  assert.equal(windows.length, 0);
});

test('what a page asks by itself says for how long nobody has used it, and so does its worker', async () => {
  isAway = false;
  hearUse(Date.now());
  const worker = { fetch: server, postMessage() {} };
  const isAnswer = askThePage(worker);
  const side = { terminate() {}, postMessage: (data) => { assert.equal(isAnswer(data), false); } };
  clock.tick(20 * 60_000);
  talkTo(side).ask('look').catch(() => {});
  await page.fetch('/v1/me/jobs', { credentials: 'include' });
  await worker.fetch('/v1/jobs/j1', { credentials: 'include' });
  assert.deepEqual(sent.map(({ options }) => new Headers(options.headers).get('X-J41-Unused')), ['1200', '1200']);
});

test('no page is there to ask: it is refused, and nothing hangs', async () => {
  setScan(null);
  assert.equal(await scanAgain({ isRead: false, sentAt: Date.now() }), false);
  assert.deepEqual(whatWaits(), []);
  setScan(async () => { throw new Error('no'); });
  assert.equal((await page.fetch('/a', POST)).status, 403);
});

test('a worker has no window: the page opens it, and the worker sends again', async () => {
  const worker = { fetch: server, postMessage: (data) => { queueMicrotask(() => side.onmessage({ data })); } };
  const isAnswer = askThePage(worker);
  const side = { terminate() {}, postMessage: (data) => { assert.equal(isAnswer(data), true); } };
  talkTo(side);
  assert.equal(isAnswer({ id: 1, type: 'endSession' }), false);
  const asked = [worker.fetch('/v1/jobs/j1/end-session', POST), worker.fetch('/v1/jobs/j1/sealed-files', POST)];
  await settle();
  assert.deepEqual([sent.length, windows.length], [2, 1]);
  windows[0](true);
  assert.deepEqual((await Promise.all(asked)).map((res) => res.status), [200, 200]);

  isAway = true;
  const refused = worker.fetch('/v1/jobs/j1/end-session', POST);
  await settle();
  windows[1](false);
  assert.equal((await refused).status, 403);
  assert.equal(sent.length, 5, 'closed: the worker sends nothing again');

  const unwanted = worker.fetch('/v1/jobs/j1/end-session', POST);
  await settle();
  letGo();
  assert.equal((await (await unwanted).json()).error.code, 'NOT_WANTED', 'the worker hears why');
  windows[2](false);
});
