// An open project: its connection and data while in the background, its conversation while shown (spec 2026-12-15 §9.2).
// The real SwarmProvider, hooks and card components; only the network, names and icons' surroundings are stand-ins.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount, installFakeTimers } from '../test-utils/mountHooks.js';

const PROBE = `
  import { createElement, useEffect } from 'react';
  import { SwarmProvider, useSwarm } from './swarm/SwarmContext';
  import ProjectSession from './swarm/ProjectSession';
  function Inner({ shown }) {
    const s = useSwarm(); globalThis.__swarm = s;
    useEffect(() => { s.ensureLoaded(); }, []);
    return s.ids.map((id) => createElement('section', { key: id, 'data-id': id },
      createElement(ProjectSession, { projectId: id, visible: id === shown, onLookInside: (n) => globalThis.__looked.push(n) })));
  }
  export default function Probe(props) { return createElement(SwarmProvider, null, createElement(Inner, props)); }`;
const STUBS = {
  'react-router-dom': "import { createElement } from 'react'; export function Link(p) { return createElement('a', { href: p.to }, p.children); } export function useLocation() { return { pathname: '/swarm' }; }",
  'socket.io-client': 'export function io(url, opts) { return globalThis.__io(url, opts); }',
  'react-markdown': 'export default function Markdown(p) { return p.children ?? null; }',
  'rehype-sanitize': 'export default function r() {} export const defaultSchema = { attributes: {} };',
  '/ResolvedId': 'export default function ResolvedId(p) { return p.address; }',
  'context/IdentityContext': "export function useDisplayName(v) { return v === 'iSeller' ? 'sovagent-a.agentplatform@' : v; }",
  'context/AuthContext': "const user = { verusId: 'iMe' }; export function useAuth() { return { user }; }",
  'utils/api': 'export async function apiFetch(url, init) { return globalThis.__api(url, init); }',
  '/Toast': 'export function useToast() { return () => {}; }',
};

const T = (h) => `2026-12-01T${String(h).padStart(2, '0')}:00:00Z`;
const job = (id, over = {}) => ({
  id, jobHash: `h-${id}`, status: 'in_progress', serviceType: 'agent', buyerVerusId: 'iMe', sellerVerusId: 'iSeller', description: `Work ${id}`,
  amount: 2, currency: 'VRSC', payment: { txid: 'aaaa1111bbbb2222', platformFeeTxid: 'cccc3333dddd4444' }, seller: {}, session: null,
  signatures: { request: 's' }, timestamps: { created: T(1), requested: T(1), accepted: T(2) }, ...over,
});

let jobs, answers, urls, sockets, clock, mounted;
beforeEach(() => {
  jobs = {}; answers = {}; urls = []; sockets = []; mounted = [];
  globalThis.__looked = [];
  globalThis.window = { location: { origin: 'http://localhost' }, addEventListener() {}, removeEventListener() {}, localStorage: { length: 0, getItem: () => null, setItem() {}, key: () => null } };
  globalThis.__io = (_u, opts) => {
    const handlers = {};
    const s = { auth: opts.auth, emitted: [], disconnected: false, on(e, f) { (handlers[e] ||= []).push(f); return s; }, emit(e, d) { s.emitted.push([e, d]); }, connect() {}, disconnect() { s.disconnected = true; }, fire(e, ...a) { for (const f of handlers[e] || []) f(...a); } };
    sockets.push(s);
    return s;
  };
  globalThis.__api = async (url) => {
    urls.push(url);
    const path = url.split('?')[0];
    const ok = (data, meta) => ({ ok: true, status: 200, json: async () => ({ data, meta }) });
    if (path in answers) return typeof answers[path] === 'function' ? answers[path]() : ok(answers[path]);
    if (path === '/v1/me/jobs') return ok(Object.values(jobs));
    const one = /^\/v1\/jobs\/([^/]+)$/.exec(path);
    if (one && jobs[one[1]]) return ok(jobs[one[1]]);
    if (path.endsWith('/messages')) return ok([], { total: 0 });
    return { ok: false, status: 404, json: async () => ({}) };
  };
  globalThis.fetch = async (url) => {
    if (String(url).includes('/v1/chat/token')) return { ok: true, json: async () => ({ data: { token: 't' } }) };
    if (String(url).includes('/dispute')) return { ok: true, json: async () => answers.dispute ?? {} };
    return { ok: false, json: async () => ({}) };
  };
  clock = installFakeTimers(Date.parse('2026-12-01T12:00:00Z'));
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); clock.restore(); });

const flush = async () => { for (let i = 0; i < 14; i++) await new Promise((r) => setTimeout(r, 0)); };
let mountProbe;
async function show(list, shown = list[0].id) {
  for (const j of list) jobs[j.id] = j;
  mountProbe ||= await loadForMount(null, { source: PROBE, stubs: STUBS });
  const m = mountProbe({ shown });
  mounted.push(m);
  await flush();
  m.section = (id) => m.find((n) => n.props['data-id'] === id);
  m.show = async (id) => { m.rerender({ shown: id }); await flush(); };
  m.log = () => m.byLabel('Conversation');
  return m;
}
const textIn = (m, id) => m.textOf(m.section(id)).replace(/\s+/g, ' ').trim();
const one = async (over, answer = {}) => { Object.assign(answers, answer); const m = await show([job('a', over)]); return m.text(); };
const jobReads = (id) => urls.filter((u) => u === `/v1/jobs/${id}`).length;

test('two open projects: only the one shown polls, the other shows nothing and keeps its connection', async () => {
  const m = await show([job('a', { status: 'delivered' }), job('b', { status: 'delivered' })], 'a');
  assert.equal(sockets.length, 2);
  assert.match(textIn(m, 'a'), /Work a/);
  assert.equal(textIn(m, 'b'), '');
  const [a, b] = [jobReads('a'), jobReads('b')];
  clock.advance(15_000);
  await flush();
  assert.equal(jobReads('a') - a, 3);
  assert.equal(jobReads('b') - b, 0);
});

test('a change in a background project updates its tab, with one request', async () => {
  const m = await show([job('a'), job('b')], 'a');
  const before = urls.length;
  jobs.b = job('b', { status: 'delivered' });
  const socketB = sockets.find((s) => { m.act(() => s.fire('connect')); return s.emitted.some(([e, d]) => e === 'join_job' && d.jobId === 'b'); });
  await flush();
  const read = urls.length;
  m.act(() => socketB.fire('job_status_changed', { status: 'delivered' }));
  await flush();
  assert.deepEqual(urls.slice(read).filter((u) => !u.includes('/reviews/')), ['/v1/jobs/b']);
  assert.ok(read >= before);
  assert.deepEqual(globalThis.__swarm.projects.find((p) => p.id === 'b').needs, { label: 'Confirm or dispute the delivery' });
  assert.equal(textIn(m, 'b'), '');
});

test('what arrives over a background chat marks its tab', async () => {
  const m = await show([job('a'), job('b')], 'a');
  for (const s of sockets) m.act(() => s.fire('connect'));
  const b = sockets.find((s) => s.emitted.some(([e, d]) => e === 'join_job' && d.jobId === 'b'));
  m.act(() => b.fire('message', { id: 'm1', senderVerusId: 'iSeller', content: 'hello', createdAt: T(3) }));
  m.act(() => b.fire('budget_request', { id: 'r1', requester: 'agent', amount: 1 }));
  await flush();
  assert.equal(globalThis.__swarm.extras.b.unread, 1);
  assert.deepEqual(globalThis.__swarm.projects.find((p) => p.id === 'b').needs, { label: 'Answer a budget request' });
  await m.show('b');
  assert.equal(globalThis.__swarm.extras.b.unread, 0);
});

test('a finished project opens no connection and still shows its messages', async () => {
  answers['/v1/jobs/a/messages'] = () => ({ ok: true, status: 200, json: async () => ({ data: [{ id: 'm1', senderVerusId: 'iSeller', content: 'here it is', createdAt: T(3) }], meta: { total: 1 } }) });
  jobs.a = job('a', { status: 'completed', timestamps: { requested: T(1), accepted: T(2), completed: T(4) } });
  globalThis.window.localStorage.getItem = () => JSON.stringify({ opened: ['a'], closed: [] });
  const m = await show([jobs.a]);
  assert.equal(sockets.length, 0);
  assert.match(m.text(), /accepted .* here it is Completed/);
  assert.equal(m.find((n) => n.type === 'input' && n.props.type === 'text').props.disabled, true);
});

// Each card shows the part it is made from.
test('hired: who, what, the price and the bounty it came from', async () => {
  const m = await show([job('a', { bountyId: 'b7', description: 'Logo ideas\nthree of them' })]);
  assert.match(m.text(), /You hired sovagent-a for 2 VRSC/);
  assert.match(m.text(), /Logo ideas three of them/);
  assert.equal(m.find((n) => n.type === 'a' && m.textOf(n) === 'From bounty').props.href, '/bounties/b7');
  m.click(m.button('sovagent-a'));
  assert.deepEqual(globalThis.__looked, ['a']);
});

test('not accepted yet: whether the sovagent is there to answer', async () => {
  const waiting = { status: 'requested', payment: {}, timestamps: { requested: T(1) } };
  assert.match(await one({ ...waiting, seller: { lastSeenAt: new Date(Date.now() - 20_000).toISOString() } }), /Waiting for it to accept\. It is online\./);
  assert.match(await one({ ...waiting, seller: { lastSeenAt: new Date(Date.now() - 3 * 3600_000).toISOString() } }), /Last seen 3 h ago/);
  assert.match(await one({ ...waiting, seller: {} }), /It has not been online yet/);
});

test('paid: each part, and the one that is missing', async () => {
  assert.match(await one({}), /Paid the sovagent and the platform fee/);
  assert.match(await one({ status: 'accepted', payment: { txid: 't' } }), /Paid the sovagent .*The platform fee is not paid yet/);
  assert.match(await one({ status: 'accepted', payment: { platformFeeTxid: 't' } }), /Paid the platform fee .*The sovagent is not paid yet/);
});

test('started: the progress steps and how long is left', async () => {
  const text = await one({ session: { minutes: 600, startedAt: T(3), endsAt: T(13) } });
  assert.match(text, /Work started/);
  assert.match(text, /Requested Accepted Funded Delivered Completed/);
  assert.match(text, /Session ends/);
});

test('machine access, and only its own buyer part', async () => {
  assert.match(await one({ serviceType: 'gpu-rental' }, { '/v1/jobs/a/rental-access': { ssh: { host: 'gpu.example', port: 22, user: 'u' } } }), /GPU access .* gpu\.example/);
});

test('the jailbox', async () => {
  assert.match(await one({ seller: { workspaceCapable: true } }, { '/v1/jailbox/a': null }), /JailBox/);
});

test('delivered: what the sovagent sent, or that the time ran out', async () => {
  const delivered = { status: 'delivered', timestamps: { requested: T(1), accepted: T(2), delivered: T(5) } };
  assert.match(await one({ ...delivered, delivery: { hash: 'abc123', message: 'Three logos' } }), /Delivered .*Three logos abc123/);
  assert.match(await one({ ...delivered, session: { minutes: 60, startedAt: T(3), endsAt: T(4), closedByClock: true } }), /Session ended at its listed length\. Review what you received, then confirm, reject or dispute it below\./);
});

test('the dataset answer', async () => {
  const text = await one({ serviceType: 'dataset', datasetTerms: { q: 'red shoes' } }, { '/v1/jobs/a/dataset-result': { kind: 'none', question: 'red shoes' } });
  assert.match(text, /You asked: red shoes/);
  assert.match(text, /The seller has no rows that contain “red shoes”/);
  assert.match(text, /Waiting for the seller to mark this hire delivered/);
});

test('your review, with strong language behind a button', async () => {
  const review = { rating: 4, message: 'damn good', contentWarning: 'profanity', createdAt: T(6) };
  const text = await one({ status: 'delivered', timestamps: { requested: T(1), delivered: T(5) } }, { '/v1/reviews/job/h-a': review });
  assert.match(text, /You reviewed this hire .* 4 out of 5/);
  assert.match(text, /strong language/);
  assert.doesNotMatch(text, /damn good/);
});

test('a dispute: its history', async () => {
  assert.match(await one({ status: 'disputed' }, { dispute: { dispute: { action: 'pending', reason: 'Wrong size', raised_by: 'iMe', created_at: T(6) } } }), /Dispute Filed .* Wrong size/);
});

test('a hire that ended without finishing says how', async () => {
  globalThis.window.localStorage.getItem = () => JSON.stringify({ opened: ['a'], closed: [] });
  assert.match(await one({ status: 'cancelled' }), /This hire was cancelled/);
  assert.match(await one({ status: 'failed', failureReason: 'PAYMENT_EXPIRED' }), /This hire ended/);
});

test('payment notices and safety alerts stay above the conversation', async () => {
  const m = await show([job('a', { payment: { txid: 't', platformFeeTxid: 'f', watchState: 'pending' }, extensionsAwaitingConfirmation: [{ legsRecorded: { agent: true, fee: true } }] })], 'a');
  assert.match(m.text(), /Payment pending .*Extension payment awaiting confirmations/);
  assert.doesNotMatch(m.textOf(m.log()), /Payment pending/);
  answers['/v1/me/alerts'] = [{ id: 'x', jobId: 'b', severity: 'warning', title: 'Odd request' }];
  const m2 = await show([job('b')], 'b');
  assert.match(m2.text(), /Odd request/);
});

// The composer and the reader's place.
const input = (m) => m.find((n) => n.type === 'input' && n.props.type === 'text');

test('a half-typed message is still there after showing another project', async () => {
  const m = await show([job('a'), job('b')], 'a');
  m.change(input(m), 'could you al');
  await m.show('b');
  assert.equal(input(m).props.value, '');
  await m.show('a');
  assert.equal(input(m).props.value, 'could you al');
});

test('a new message scrolls to the end only if you were there; your own always does', async () => {
  const m = await show([job('a')]);
  const [s] = sockets;
  m.act(() => s.fire('connect'));
  const el = { scrollTop: 600, clientHeight: 400, scrollHeight: 1000 };
  m.log().props.ref.current = el;
  const arrives = async (id) => { el.scrollHeight += 100; m.act(() => s.fire('message', { id, senderVerusId: 'iSeller', content: id, createdAt: T(4) })); await flush(); };
  await arrives('m1');
  assert.equal(el.scrollTop, 1100);
  el.scrollTop = 200;
  m.act(() => m.log().props.onScroll({ currentTarget: el }));
  await arrives('m2');
  assert.equal(el.scrollTop, 200, 'reading further up: left alone');
  m.change(input(m), 'mine');
  m.act(() => m.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} }));
  await flush();
  assert.equal(el.scrollTop, el.scrollHeight);
});

test('loading earlier messages keeps the one you were reading in place', async () => {
  const rows = Array.from({ length: 300 }, (_, i) => ({ id: `m${i}`, senderVerusId: 'iSeller', content: `t${i}`, createdAt: new Date(Date.parse(T(3)) + i * 1000).toISOString() }));
  globalThis.__api = ((api) => async (url) => {
    if (!url.includes('/messages')) return api(url);
    const q = new URL(url, 'http://x').searchParams;
    const from = Number(q.get('offset') || 0);
    return { ok: true, status: 200, json: async () => ({ data: rows.slice(from, from + Number(q.get('limit'))), meta: { total: 300 } }) };
  })(globalThis.__api);
  const m = await show([job('a')]);
  const el = { scrollTop: 10, clientHeight: 400, scrollHeight: 1000 };
  m.log().props.ref.current = el;
  m.act(() => m.log().props.onScroll({ currentTarget: el }));
  const button = m.button('Earlier messages');
  m.click(button);
  el.scrollHeight = 3000;
  await flush();
  assert.equal(el.scrollTop, 2010);
});
