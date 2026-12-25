// Final fix wave (lane C I2 + I1), the real Chat component in the hooks stand-in (mountHooks.js):
//  - I2: after the server cut the chat socket, Chat reconnects it (a fresh token, same socket and
//    listeners) once the job is open again: a paid extension moved the end, or a late payment
//    reopened a hire the clock closed. Not when nothing changed, and not for a client-side drop
//    (socket.io retries those itself).
//  - I1: on a hire the clock closed, the chat bar says "Session ended at its listed length.",
//    not "Work delivered"; an older backend (no closedByClock) keeps today's bar.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { saleJob } from '../test-utils/saleJobs.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'socket.io-client': 'export function io(url, opts) { return globalThis.__chatIo(url, opts); }',
  'react-markdown': 'export default function Markdown(p) { return p.children ?? null; }',
  'rehype-sanitize': 'export default function rehypeSanitize() {} export const defaultSchema = { attributes: {} };',
  '/ResolvedId': none, '/CopyButton': none, '/SignCopyButtons': none, '/DeliveryPanel': none,
  '/HeldMessageIndicator': none, '/HeldForBuyer': none, '/SafetyScanBadge': none,
  'context/IdentityContext': 'export function useDisplayName(v) { return v; }',
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__chatUser }; }',
  'utils/api': 'export async function apiFetch() { return { ok: false, status: 404, json: async () => ({}) }; }',
  '/Toast': 'export function useToast() { return () => {}; }',
};

let sockets;
let tokenFetches;
function fakeSocket(opts) {
  const handlers = {};
  return {
    auth: opts?.auth, connects: 0, emitted: [], disconnected: false,
    on(ev, fn) { (handlers[ev] ||= []).push(fn); return this; },
    emit(ev, d) { this.emitted.push([ev, d]); },
    connect() { this.connects += 1; },
    disconnect() { this.disconnected = true; },
    fire(ev, ...a) { for (const fn of handlers[ev] || []) fn(...a); },
  };
}
globalThis.window = { location: { origin: 'http://localhost' } };
globalThis.__chatIo = (_url, opts) => { const s = fakeSocket(opts); sockets.push(s); return s; };
globalThis.fetch = async (url) => {
  if (String(url).includes('/v1/chat/token')) {
    tokenFetches.push(url);
    return { ok: true, json: async () => ({ data: { token: `tok-${tokenFetches.length}` } }) };
  }
  return { ok: false, json: async () => ({}) };
};
beforeEach(() => { sockets = []; tokenFetches = []; globalThis.__chatUser = { verusId: 'iBuyer', identityName: 'buyer' }; });

const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };
const T1 = '2026-12-08T11:00:00.000Z';
const T2 = '2026-12-08T12:00:00.000Z';
const session = (endsAt, extra = {}) => ({ minutes: 60, startedAt: '2026-12-08T10:00:00.000Z', endsAt, graceEndsAt: null, ...extra });
const baseJob = (over = {}) => ({ id: 'j1', jobHash: 'h', status: 'in_progress', buyerVerusId: 'iBuyer', sellerVerusId: 'iSeller', currency: 'VRSC', amount: 1, session: session(T1), ...over });

async function mountChat(job, more = {}) {
  const mount = await loadForMount('components/Chat.jsx', { stubs: STUBS });
  const props = (j) => ({ jobId: 'j1', job: j, onJobStatusChanged() {}, onJobAccepted() {}, ...more });
  const m = mount(props(job));
  await flush();
  return { m, set: async (j) => { m.rerender(props(j)); await flush(); } };
}

test('I2: a server cut, then a paid extension moves the end: the same socket reconnects with a fresh token', async () => {
  const { m, set } = await mountChat(baseJob());
  assert.equal(sockets.length, 1);
  const sock = sockets[0];
  assert.equal(sock.auth.token, 'tok-1');
  m.act(() => sock.fire('connect'));
  m.act(() => sock.fire('disconnect', 'io server disconnect'));
  // a refetch with nothing changed (the close is due): no reconnect
  await set(baseJob());
  assert.equal(sock.connects, 0);
  assert.equal(tokenFetches.length, 1);
  // the extension settled: the end moved
  await set(baseJob({ session: session(T2) }));
  assert.equal(tokenFetches.length, 2);
  assert.equal(sock.auth.token, 'tok-2');
  assert.equal(sock.connects, 1);
  assert.equal(sockets.length, 1, 'the same socket and listeners, not a second one');
  // its connect handler joins the job room again
  m.act(() => sock.fire('connect'));
  assert.deepEqual(sock.emitted.filter(([ev]) => ev === 'join_job'), [['join_job', { jobId: 'j1' }], ['join_job', { jobId: 'j1' }]]);
  m.unmount();
});

test('I2: a server cut, the clock closes the hire, a late payment reopens it: reconnects', async () => {
  const { m, set } = await mountChat(baseJob());
  const sock = sockets[0];
  m.act(() => sock.fire('connect'));
  m.act(() => sock.fire('disconnect', 'io server disconnect'));
  await set(baseJob({ status: 'delivered', session: session(T1, { closedByClock: true }) }));
  assert.equal(sock.connects, 0);
  await set(baseJob({ status: 'in_progress', session: session(T2) }));
  assert.equal(sock.connects, 1);
  m.unmount();
});

test('I2: a client-side drop is left to socket.io; a job that is not open never reconnects', async () => {
  const { m, set } = await mountChat(baseJob());
  const sock = sockets[0];
  m.act(() => sock.fire('connect'));
  m.act(() => sock.fire('disconnect', 'transport close'));
  await set(baseJob({ session: session(T2) }));
  assert.equal(sock.connects, 0, 'socket.io reconnects a transport drop by itself');
  m.act(() => sock.fire('connect'));
  m.act(() => sock.fire('disconnect', 'io server disconnect'));
  await set(baseJob({ status: 'completed', session: session(T2) }));
  assert.equal(sock.connects, 0);
  m.unmount();
});

test('I1: the chat bar on a hire the clock closed says the session ended, for buyer and seller', async () => {
  const closed = baseJob({ status: 'delivered', session: session(T1, { closedByClock: true }) });
  const buyer = (await mountChat(closed)).m;
  assert.match(buyer.text(), /Session ended at its listed length\. Confirm completion, reject or dispute in the Job Actions panel above\./);
  assert.doesNotMatch(buyer.text(), /Work delivered/);
  buyer.unmount();
  globalThis.__chatUser = { verusId: 'iSeller', identityName: 'seller' };
  const seller = (await mountChat(closed)).m;
  assert.match(seller.text(), /Session ended at its listed length\. Waiting for the buyer's confirmation\./);
  assert.doesNotMatch(seller.text(), /Delivered — waiting for buyer confirmation/);
  seller.unmount();
});

test('I1: a seller delivery, or an older backend (no closedByClock), keeps today\'s bar', async () => {
  for (const s of [session(T1, { closedByClock: false }), session(T1)]) {
    const { m } = await mountChat(baseJob({ status: 'delivered', session: s }));
    assert.match(m.text(), /Work delivered\. Confirm completion above\. The review opens on this page\./);
    assert.doesNotMatch(m.text(), /Session ended at its listed length/);
    m.unmount();
  }
});

test('the chat bar on a dataset hire the clock closed: the rows come first', async () => {
  const { m } = await mountChat(baseJob({ status: 'delivered', serviceType: 'dataset', session: session(T1, { closedByClock: true }) }));
  assert.match(m.text(), /Session ended at its listed length\. Open any rows first, then confirm completion, reject or dispute in the Job Actions panel above\./, 'no count yet: true either way');
  m.unmount();
  const job = baseJob({ status: 'delivered', serviceType: 'dataset', datasetTerms: { v: 1, q: 'red' }, session: session(T1) });
  const counted = (await mountChat(job, { datasetAnswer: { kind: 'counted' } })).m;
  assert.match(counted.text(), /The rows are ready\. Open them first/);
  counted.unmount();
  const none = (await mountChat(job, { datasetAnswer: { kind: 'none' } })).m;
  assert.match(none.text(), /This hire has no rows to open/);
  none.unmount();
});

test('a new message scrolls the page to the chat, but an order for a dataset keeps its card in view', async () => {
  for (const [job, scrolled, top] of [[baseJob(), 1, 0], [saleJob('released', { id: 'j1', buyerVerusId: 'iBuyer' }), 0, 900]]) {
    sockets = [];
    const { m } = await mountChat(job);
    let pages = 0;
    const log = m.find((n) => n.props?.role === 'log');
    const end = log.props.children.at(-1);
    log.props.ref.current = { scrollTop: 0, scrollHeight: 900 };
    end.props.ref.current = { scrollIntoView() { pages += 1; } };
    m.act(() => sockets[0].fire('message', { id: 'm1', jobId: 'j1', senderVerusId: 'iSeller', content: 'Hello', createdAt: T1 }));
    await flush();
    assert.deepEqual([pages, log.props.ref.current.scrollTop], [scrolled, top], job.serviceType ?? 'other work');
    m.unmount();
  }
});
