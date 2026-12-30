// Somebody was away for more than an hour: what they press opens the sign-in window by itself, and is sent again once they have signed in.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { talkTo } from './talkToWorker.js';
import { hearUse } from './lastUse.js';
import { askAnew, askThePage, scanAgain, setScan, watchFetch } from './away.js';

const AWAY = () => new Response(JSON.stringify({ error: { code: 'SESSION_NOT_FRESH', message: 'You were away for a while. Scan once to go on.' } }), { status: 403 });
const GOOD = () => new Response(JSON.stringify({ data: { id: 'w1' } }), { status: 200 });

let sent, isAway, windows, server, page;
beforeEach(() => {
  [sent, isAway, windows] = [[], true, []];
  server = async (url, options = {}) => { sent.push({ url, options, isGivenUp: options.signal?.aborted ?? false }); return isAway ? AWAY() : GOOD(); };
  page = { fetch: server };
  watchFetch(page);
  setScan(() => new Promise((resolve) => { windows.push((isDone) => { if (isDone) isAway = false; resolve(isDone); }); }));
});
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

test('the time limit of a call doesn\'t run while somebody looks for their phone', async (t) => {
  const limit = new AbortController();
  const asked = page.fetch('/a', { ...POST, signal: limit.signal });
  await settle();
  limit.abort();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  windows[0](true);
  assert.equal((await asked).status, 200);
  assert.equal(sent[1].isGivenUp, false);
  t.mock.timers.tick(29_999);
  assert.equal(sent[1].options.signal.aborted, false, 'and it has a limit of its own again');
  t.mock.timers.tick(1);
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

test('what a page asks by itself says for how long nobody has used it, and so does its worker', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  isAway = false;
  hearUse(Date.now());
  const worker = { fetch: server, postMessage() {} };
  const isAnswer = askThePage(worker);
  const side = { terminate() {}, postMessage: (data) => { assert.equal(isAnswer(data), false); } };
  t.mock.timers.tick(20 * 60_000);
  talkTo(side).ask('look').catch(() => {});
  await page.fetch('/v1/me/jobs', { credentials: 'include' });
  await worker.fetch('/v1/jobs/j1', { credentials: 'include' });
  assert.deepEqual(sent.map(({ options }) => new Headers(options.headers).get('X-J41-Unused')), ['1200', '1200']);
});

test('no page is there to ask: it is refused, and nothing hangs', async () => {
  setScan(null);
  assert.equal(await scanAgain({ isRead: false, sentAt: Date.now() }), false);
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
});
