// One job's chat connection, shared by the job page and the swam manager. Chat.reconnect and LegPay.mount cover what
// moved here unchanged. These cover a project in a background tab, long conversations, and messages missed while the
// connection was down.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const PROBE = `
  import { createElement } from 'react';
  import { useJobChat } from './hooks/useJobChat';
  function One({ job, live, visible }) {
    const chat = useJobChat({ jobId: job.id, job, user: { verusId: 'iBuyer' }, live, visible,
      onJobStatusChanged: () => globalThis.__events.push('status:' + job.id), onJobAccepted: () => globalThis.__events.push('accepted:' + job.id),
      onReconnected: () => globalThis.__events.push('back:' + job.id) });
    globalThis.__chats[job.id] = chat;
    return chat.messages.map((m) => m.content).join(' ') + ' | unread=' + chat.unread + ' connected=' + chat.connected;
  }
  export default function Probe({ jobs, live, visible }) {
    return createElement('div', null, jobs.map((job) => createElement(One, { key: job.id, job, live, visible })));
  }`;
const STUBS = {
  'socket.io-client': 'export function io(url, opts) { return globalThis.__io(url, opts); }',
  'utils/api': 'export async function apiFetch(url, init) { return globalThis.__api(url, init); }',
  '/Toast': 'export function useToast() { return (m) => globalThis.__events.push("toast:" + m); }',
};

const at = (n) => new Date(Date.parse('2026-12-01T00:00:00Z') + n * 60_000).toISOString();
const msg = (n, over = {}) => ({ id: `m${n}`, senderVerusId: 'iSeller', content: `t${n}`, createdAt: at(n), ...over });
const job = (over = {}) => ({ id: 'j1', status: 'in_progress', buyerVerusId: 'iBuyer', sellerVerusId: 'iSeller', ...over });

let sockets, urls, tokens, store, mounted, budget;
beforeEach(() => {
  sockets = []; urls = []; tokens = 0; store = []; mounted = []; budget = [];
  globalThis.__events = [];
  globalThis.__chats = {};
  globalThis.window = { location: { origin: 'http://localhost' } };
  globalThis.__io = (_url, opts) => {
    const handlers = {};
    const s = {
      opts, auth: opts.auth, emitted: [], disconnected: false,
      on(ev, fn) { (handlers[ev] ||= []).push(fn); return s; },
      emit(ev, d) { s.emitted.push([ev, d]); },
      connect() {}, disconnect() { s.disconnected = true; },
      fire(ev, ...a) { for (const fn of handlers[ev] || []) fn(...a); },
    };
    sockets.push(s);
    return s;
  };
  globalThis.__api = async (url, init) => {
    urls.push(url);
    const u = new URL(url, 'http://x');
    if (!u.pathname.endsWith('/messages')) return globalThis.__other?.(url, init) ?? { ok: false, status: 404, json: async () => ({}) };
    const limit = Number(u.searchParams.get('limit') || 50);
    const offset = Number(u.searchParams.get('offset') || 0);
    return { ok: true, status: 200, json: async () => ({ data: store.slice(offset, offset + limit), meta: { total: store.length } }) };
  };
  globalThis.fetch = async (url) => {
    if (String(url).includes('/v1/chat/token')) { tokens += 1; return { ok: true, json: async () => ({ data: { token: `tok-${tokens}` } }) }; }
    if (String(url).includes('/budget-requests')) return { ok: true, json: async () => ({ data: budget }) };
    return { ok: false, json: async () => ({}) };
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); globalThis.__other = undefined; });

const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
const messageUrls = () => urls.filter((u) => u.includes('/messages'));
const reads = (s) => s.emitted.filter(([ev]) => ev === 'read').length;
const shown = (id = 'j1') => globalThis.__chats[id].messages.map((m) => m.id);
let mountProbe;
async function open(props = {}) {
  mountProbe ||= await loadForMount(null, { source: PROBE, stubs: STUBS });
  let p = { jobs: [job()], live: true, visible: true, ...props };
  const m = mountProbe(p);
  mounted.push(m);
  await flush();
  m.set = async (over) => { p = { ...p, ...over }; m.rerender(p); await flush(); };
  return m;
}
async function fire(m, sock, ev, ...a) { m.act(() => sock.fire(ev, ...a)); await flush(); }

test('a finished project reads its messages and opens no connection', async () => {
  store = [msg(1), msg(2)];
  await open({ live: false });
  assert.deepEqual(shown(), ['m1', 'm2']);
  assert.equal(tokens, 0);
  assert.equal(sockets.length, 0);
});

test('a project that finishes while open closes its connection and keeps its messages', async () => {
  store = [msg(1)];
  const m = await open();
  assert.equal(sockets[0].disconnected, false);
  await m.set({ live: false });
  assert.equal(sockets[0].disconnected, true);
  assert.deepEqual(shown(), ['m1']);
});

test('in the background: connected, counting what is new, reading and marking nothing', async () => {
  store = [msg(1)];
  const m = await open({ visible: false });
  const [s] = sockets;
  await fire(m, s, 'connect');
  assert.deepEqual(s.emitted[0], ['join_job', { jobId: 'j1' }]);
  await fire(m, s, 'message', msg(2));
  await fire(m, s, 'message', msg(2));
  await fire(m, s, 'message', msg(3, { senderVerusId: 'iBuyer' }));
  assert.match(m.text(), /unread=1/, 'once per message, and not my own from another device');
  assert.equal(reads(s), 0, 'the seller must not be told I read it');
  assert.deepEqual(messageUrls(), []);

  store = [msg(1), msg(2), msg(3, { senderVerusId: 'iBuyer' })];
  await m.set({ visible: true });
  assert.deepEqual(messageUrls(), ['/v1/jobs/j1/messages?limit=100']);
  assert.deepEqual(shown(), ['m1', 'm2', 'm3']);
  assert.ok(reads(s) > 0);
  assert.match(m.text(), /unread=0/);
});

test('switching back and forth does not read the messages again while the connection holds', async () => {
  store = [msg(1)];
  const m = await open();
  await fire(m, sockets[0], 'connect');
  await m.set({ visible: false });
  await m.set({ visible: true });
  assert.equal(messageUrls().length, 1);
});

test('after the connection comes back, messages sent meanwhile appear once, in order', async () => {
  store = [msg(1)];
  const m = await open();
  const [s] = sockets;
  await fire(m, s, 'connect');
  await fire(m, s, 'disconnect', 'transport close');
  store = [msg(1), msg(2), msg(3)];
  await fire(m, s, 'message', msg(3));
  await fire(m, s, 'connect');
  assert.deepEqual(shown(), ['m1', 'm2', 'm3']);
  assert.deepEqual(globalThis.__events, ['back:j1'], 'told once, so the job itself can be read again');
});

test('the same in the background: they count as unread, and are there when the tab is opened', async () => {
  store = [msg(1)];
  const m = await open();
  const [s] = sockets;
  await fire(m, s, 'connect');
  await m.set({ visible: false });
  await fire(m, s, 'disconnect', 'transport close');
  const later = (n, over) => msg(n, { createdAt: new Date(Date.now() + n * 1000).toISOString(), ...over });
  store = [msg(1), later(2), later(3), later(4, { senderVerusId: 'iBuyer' })];
  await fire(m, s, 'connect');
  assert.match(m.text(), /unread=2/);
  assert.equal(reads(s), 1, 'only the read from when it was open');
  await m.set({ visible: true });
  assert.deepEqual(shown(), ['m1', 'm2', 'm3', 'm4']);
  assert.match(m.text(), /unread=0/);
});

test('a long conversation opens on the newest messages', async () => {
  store = Array.from({ length: 130 }, (_, i) => msg(i + 1));
  await open();
  assert.deepEqual(messageUrls(), ['/v1/jobs/j1/messages?limit=100', '/v1/jobs/j1/messages?limit=100&offset=30']);
  assert.equal(shown().at(-1), 'm130');
  assert.equal(shown().length, 130);
  assert.equal(globalThis.__chats.j1.hasEarlier, false);
});

test('a very long one opens on the newest hundred, and the earlier ones can be loaded', async () => {
  store = Array.from({ length: 230 }, (_, i) => msg(i + 1));
  const m = await open();
  assert.deepEqual([shown()[0], shown().at(-1), shown().length], ['m131', 'm230', 100]);
  assert.equal(globalThis.__chats.j1.hasEarlier, true);
  await m.act(() => globalThis.__chats.j1.loadEarlier());
  await flush();
  assert.equal(shown()[0], 'm31');
  await m.act(() => globalThis.__chats.j1.loadEarlier());
  await flush();
  assert.deepEqual([shown()[0], shown().length, globalThis.__chats.j1.hasEarlier], ['m1', 230, false]);
});

test('messages that could not be read are read when the tab is opened again', async () => {
  const good = globalThis.__api;
  globalThis.__api = async (url) => { urls.push(url); return { ok: false, status: 429, json: async () => ({}) }; };
  const m = await open();
  assert.deepEqual(shown(), []);
  globalThis.__api = good;
  store = [msg(1)];
  await m.set({ visible: false });
  await m.set({ visible: true });
  assert.deepEqual(shown(), ['m1']);
});

test("the seller's budget request arrives in the background too; my own is not shown to me", async () => {
  const m = await open({ visible: false });
  await fire(m, sockets[0], 'connect');
  await fire(m, sockets[0], 'budget_request', { id: 'b1', requester: 'agent', amount: 2 });
  await fire(m, sockets[0], 'budget_request', { id: 'b2', requester: 'buyer', amount: 2 });
  assert.deepEqual(globalThis.__chats.j1.budgetRequests, [{ id: 'b1', requester: 'agent', amount: 2, status: 'pending' }]);
});

test('two projects have a connection each; closing one leaves the other', async () => {
  const m = await open({ jobs: [job(), job({ id: 'j2' })] });
  assert.equal(sockets.length, 2);
  assert.ok(sockets.every((s) => s.opts.forceNew === true));
  await m.set({ jobs: [job({ id: 'j2' })] });
  const left = sockets.filter((s) => !s.disconnected);
  assert.equal(left.length, 1);
  await fire(m, left[0], 'connect');
  assert.deepEqual(left[0].emitted[0], ['join_job', { jobId: 'j2' }]);
});

test('sending: shown at once, replaced by the stored message, and refused while disconnected', async () => {
  const m = await open();
  const [s] = sockets;
  assert.equal(globalThis.__chats.j1.send('early'), false);
  await fire(m, s, 'connect');
  m.act(() => globalThis.__chats.j1.send('hello'));
  assert.deepEqual(s.emitted.filter(([e]) => e === 'message'), [['message', { jobId: 'j1', content: 'hello' }]]);
  assert.equal(globalThis.__chats.j1.messages[0].pending, true);
  await fire(m, s, 'message', msg(1, { senderVerusId: 'iBuyer', content: 'hello' }));
  assert.deepEqual(shown(), ['m1']);
});

test('typing is told at most every two seconds', async () => {
  const m = await open();
  await fire(m, sockets[0], 'connect');
  for (let i = 0; i < 3; i++) m.act(() => globalThis.__chats.j1.notifyTyping());
  assert.equal(sockets[0].emitted.filter(([e]) => e === 'typing').length, 1);
});

test('a file: sent as a form, true when it went, the reason said when it did not', async () => {
  const sent = [];
  globalThis.__other = (url, init) => { sent.push([url, init.method]); return { ok: true, status: 200, json: async () => ({}) }; };
  await open();
  assert.equal(await globalThis.__chats.j1.sendFile(new Blob(['x'])), true);
  assert.deepEqual(sent, [['/v1/jobs/j1/files', 'POST']]);
  globalThis.__other = () => ({ ok: false, status: 400, json: async () => ({ error: { message: 'Too big' } }) });
  assert.equal(await globalThis.__chats.j1.sendFile(new Blob(['x'])), false);
  assert.deepEqual(globalThis.__events, ['toast:Too big']);
});

test('what Junction41 did not take is said in its own words: no room, too many files, a message it could not check', async () => {
  const said = {
    STORAGE_FULL: [503, 'Junction41 has no room for files just now. Nothing was stored: send it again in 5 minutes.'],
    FILE_LIMIT: [400, 'Each side of a hire can send 50 files, and yours are used up. Delete one of them to make room.'],
    STORAGE_LIMIT: [400, 'Until the hire is accepted, you can send 25 MB. Send the rest after that.'],
  };
  const m = await open();
  for (const [code, [status, message]] of Object.entries(said)) {
    globalThis.__other = () => ({ ok: false, status, json: async () => ({ error: { code, message } }) });
    assert.equal(await globalThis.__chats.j1.sendFile(new Blob(['x'])), false);
  }
  const unchecked = 'Your message could not be checked just now, and was not delivered. Send it again.';
  await fire(m, sockets[0], 'error', { code: 'MESSAGE_NOT_CHECKED', message: unchecked });
  assert.deepEqual(globalThis.__events, [...Object.values(said).map(([, message]) => message), unchecked].map((words) => `toast:${words}`));
});

test("a status change tells the page, with the callbacks of the newest render, and acceptance opens the buyer's payment", async () => {
  const m = await open({ jobs: [job({ status: 'requested' })] });
  await fire(m, sockets[0], 'connect');
  await fire(m, sockets[0], 'job_status_changed', { status: 'accepted' });
  assert.deepEqual(globalThis.__events, ['status:j1', 'accepted:j1']);
  assert.equal(globalThis.__chats.j1.jobStatus, 'accepted');
});

// Word for word what the server sends when it saw one part of a payment on top by itself (its src/worker/payment-watcher.ts, recordWatcherLeg).
test('one part of a payment on top was seen: the event has no status, so the hire keeps the one it has and is read again', async () => {
  const m = await open();
  await fire(m, sockets[0], 'connect');
  await fire(m, sockets[0], 'job_status_changed', { jobId: 'j1', extensionLegDetected: { extensionId: 'e1', legs: ['labour'] }, autoDetected: true });
  assert.equal(globalThis.__chats.j1.jobStatus, 'in_progress');
  assert.deepEqual(globalThis.__events, ['status:j1']);
  await fire(m, sockets[0], 'job_status_changed', { jobId: 'j1', status: 'paused', reactivationLegDetected: ['labour'], autoDetected: true });
  assert.equal(globalThis.__chats.j1.jobStatus, 'paused');
});

// Word for word what the server sends while a payment waits for its first block (its src/worker/payment-watcher.ts).
test('a payment that was seen, or that fits two things, is no change of the hire: the page reads it again', async () => {
  const m = await open();
  await fire(m, sockets[0], 'connect');
  await fire(m, sockets[0], 'payment_seen', { jobId: 'j1', txid: 'a'.repeat(64), leg: 'hire:j1', side: 'labour', confirmations: 0, required: 1 });
  assert.deepEqual(globalThis.__events, ['status:j1']);
  await fire(m, sockets[0], 'payment_ambiguous', { jobId: 'j1', txid: 'a'.repeat(64), reason: 'ambiguous', legs: ['hire:j1', 'ext:e1'] });
  assert.deepEqual(globalThis.__events, ['status:j1', 'status:j1']);
  assert.equal(globalThis.__chats.j1.jobStatus, 'in_progress');
});

// As routes/files.ts sends it for a hire whose texts are sealed the old way: such a file has no line in the chat, so `messageId` is null.
test('two files without a message of their own are two lines, each with its own name', async () => {
  const m = await open({ visible: false });
  await fire(m, sockets[0], 'connect');
  const file = (id, filename) => ({ id, jobId: 'j1', messageId: null, uploaderVerusId: 'iSeller', filename, mimeType: 'text/plain', sizeBytes: 5, downloadUrl: `/v1/jobs/j1/files/${id}` });
  await fire(m, sockets[0], 'file_uploaded', file('f1', 'one.txt'));
  await fire(m, sockets[0], 'file_uploaded', file('f2', 'two.txt'));
  await fire(m, sockets[0], 'file_uploaded', file('f2', 'two.txt'));
  assert.deepEqual(globalThis.__chats.j1.messages.map((x) => [x.fileId, x.fileName, x.content]), [['f1', 'one.txt', '📎 Uploaded file: one.txt'], ['f2', 'two.txt', '📎 Uploaded file: two.txt']]);
  assert.match(m.text(), /unread=2/);
});

test('a laptop that slept: the drop is noticed at wake-up, and what came before that still counts as unread', async () => {
  const minutes = (n, id, over) => msg(id, { createdAt: new Date(Date.now() - n * 60_000).toISOString(), ...over });
  store = [minutes(60, 1)];
  const m = await open();
  const [s] = sockets;
  await fire(m, s, 'connect');
  await m.set({ visible: false });
  store = [...store, minutes(5, 2), minutes(3, 3)];
  await fire(m, s, 'disconnect', 'ping timeout');
  await fire(m, s, 'connect');
  assert.match(m.text(), /unread=2/);
});

test('a background tab whose messages were never read: only what came after it connected is new', async () => {
  const when = (ms, id) => msg(id, { createdAt: new Date(Date.now() + ms).toISOString() });
  store = [when(-60_000, 1), when(-30_000, 2)];
  const m = await open({ visible: false });
  const [s] = sockets;
  await fire(m, s, 'connect');
  store = [...store, when(1_000, 3)];
  await fire(m, s, 'disconnect', 'transport close');
  await fire(m, s, 'connect');
  assert.match(m.text(), /unread=1/);
});

test('a sealed hire: nothing that is typed or attached leaves the page, whoever asks for it', async () => {
  const tries = async (one) => {
    urls = [];
    await open({ jobs: [one] });
    const s = sockets.at(-1);
    mounted.at(-1).act(() => s.fire('connect'));
    const chat = globalThis.__chats[one.id];
    let went;
    mounted.at(-1).act(() => { went = chat.send('my secret'); chat.notifyTyping(); });
    return { went, file: await chat.sendFile(new Blob(['x'])), told: s.emitted.map(([name]) => name).filter((n) => n !== 'join_job'), files: urls.filter((u) => u.endsWith('/files')).length };
  };
  assert.deepEqual(await tries(job({ sealed: null })), { went: false, file: false, told: [], files: 0 });
  assert.deepEqual(await tries(job()), { went: true, file: false, told: ['message', 'typing', 'read'], files: 1 });
});
