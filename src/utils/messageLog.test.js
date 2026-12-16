// The messages one project has in hand: pages read over HTTP and messages that arrived live, merged by id. The route
// pages from the oldest, so a long conversation is read from its end, and the block shown never has a hidden gap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_LOG, PAGE, addLive, addPage, earlierPage, newestPages } from './messageLog.js';

const at = (n) => new Date(Date.parse('2026-12-01T00:00:00Z') + n * 60_000).toISOString();
const msg = (n, over = {}) => ({ id: `m${n}`, senderVerusId: 'iSeller', content: `text ${n}`, createdAt: at(n), ...over });
const rows = (from, to) => Array.from({ length: to - from }, (_, i) => msg(from + i));
const ids = (log) => log.messages.map((m) => m.id);

test('newestPages: one page when it holds everything, else the last hundred too', () => {
  assert.equal(PAGE, 100);
  assert.deepEqual(newestPages(0), [0]);
  assert.deepEqual(newestPages(100), [0]);
  assert.deepEqual(newestPages(130), [0, 30]);
  assert.deepEqual(newestPages(200), [0, 100]);
  assert.deepEqual(newestPages(201), [101], 'the oldest page would leave message 101 out, so it is not shown');
});

test('pages merge by id, in time order, once each', () => {
  let log = addPage(EMPTY_LOG, 0, rows(0, 100));
  log = addPage(log, 30, rows(30, 130));
  assert.deepEqual(ids(log), rows(0, 130).map((m) => m.id));
  assert.equal(log.first, 0);
});

test('a live message kept before the first page is still there after it, once', () => {
  const live = addLive(addLive(EMPTY_LOG, msg(3)), msg(9));
  assert.deepEqual(ids(addPage(live, 0, rows(0, 4))), ['m0', 'm1', 'm2', 'm3', 'm9']);
});

test('a live message is added once, and replaces the copy shown while it was being sent', () => {
  const pending = { id: 'pending-1', senderVerusId: 'iBuyer', content: 'hello', createdAt: at(5), pending: true };
  const sent = msg(5, { senderVerusId: 'iBuyer', content: 'hello' });
  let log = { first: 0, messages: [msg(1), pending] };
  log = addLive(log, sent);
  assert.deepEqual(log.messages, [msg(1), sent]);
  assert.equal(addLive(log, sent), log);
});

test('a page also replaces the copy being sent, but an older message with the same words does not', () => {
  const pending = { id: 'pending-1', senderVerusId: 'iBuyer', content: 'ok', createdAt: at(5), pending: true };
  const old = msg(1, { senderVerusId: 'iBuyer', content: 'ok' });
  const log = { first: 0, messages: [old, pending] };
  assert.deepEqual(ids(addPage(log, 0, [old])), ['m1', 'pending-1']);
  assert.deepEqual(ids(addPage(log, 0, [old, msg(6, { senderVerusId: 'iBuyer', content: 'ok' })])), ['m1', 'm6']);
});

test('what a live event added to a message survives the page that lacks it', () => {
  const log = { first: 0, messages: [msg(1, { fileId: 'f1', fileName: 'a.png' })] };
  assert.equal(addPage(log, 0, [msg(1)]).messages[0].fileName, 'a.png');
});

test('times with no zone sort with the rest', () => {
  const log = addPage(EMPTY_LOG, 0, [msg(0, { createdAt: '2026-12-01 00:02:00.5+00' }), msg(1), msg(3)]);
  assert.deepEqual(ids(log), ['m1', 'm0', 'm3']);
});

test('earlier messages: which page comes before, and nothing before the first', () => {
  const log = addPage(EMPTY_LOG, 150, rows(150, 250));
  assert.deepEqual(earlierPage(log), { offset: 50, limit: 100 });
  const more = addPage(log, 50, rows(50, 150));
  assert.equal(more.messages.length, 200);
  assert.deepEqual(earlierPage(more), { offset: 0, limit: 50 });
  assert.equal(earlierPage(addPage(more, 0, rows(0, 50))), null);
  assert.equal(earlierPage(EMPTY_LOG), null);
});

test('more than a page missed while away: the block moves to the newest, and says there are earlier ones', () => {
  const log = addLive(addPage(EMPTY_LOG, 0, rows(0, 50)), msg(400));
  const after = addPage(log, 300, rows(300, 400));
  assert.deepEqual(ids(after), [...rows(300, 400), msg(400)].map((m) => m.id));
  assert.deepEqual(earlierPage(after), { offset: 200, limit: 100 });
});
