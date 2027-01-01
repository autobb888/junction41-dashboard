// A hire that Junction41 can't read, on the job page and in the lists: who can read it, what lies in it without a word of it,
// and only what can be done here without words or a key. Every other hire says that Junction41 can read it, and is as before.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-utils/fakeStorage.js';
import { saysHelpers } from '../test-utils/hireLine.js';
import { loadForMount, installFakeTimers } from '../test-utils/mountHooks.js';
import { at, event, frame, SECRET, sealedFile, sealedJob, sealedRoutes } from '../test-utils/sealedJobs.js';
import { STUBS as SWAM_STUBS, flush as settle } from '../test-utils/swamRig.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  ...SWAM_STUBS,
  'react-router-dom': `
    import { createElement } from 'react';
    export function Navigate() { return null; }
    export function useParams() { return { id: 'j1' }; }
    export function useSearchParams() { return [new URLSearchParams(), () => {}]; }
    export function useLocation() { return { pathname: '/jobs/j1' }; }
    export function Link(p) { return createElement('a', { href: p.to }, p.children); }`,
  'context/AuthContext': 'export function useAuth() { return { user: { verusId: globalThis.__me, identityName: globalThis.__me === \'iMe\' ? \'me\' : \'sovagent\' } }; }',
  '/AuthenticityCard': none, '/GpuRentalAccess': none, '/AlertBanner': none, '/DeletionAttestationView': none,
  '/WorkspacePanel': "export default function W() { return 'JAILBOX'; }",
  '/ReviewModal': none,
  '/usePageTitle': 'export default function usePageTitle() {}',
};
const LINE = "Junction41's SovGuard reads what comes in to the buyer";
const without = (job, ...keys) => Object.fromEntries(Object.entries(job).filter(([key]) => !keys.includes(key)));
const readable = (over = {}) => without(sealedJob({ description: 'Write my speech', ...over }), 'sealed', 'hire');

let mounted, clock, server, answers, calls, sockets;
beforeEach(() => {
  mounted = []; answers = {}; calls = []; sockets = [];
  globalThis.sessionStorage = fakeStorage();
  globalThis.__me = 'iMe';
  clock = installFakeTimers(new Date(at(30)).getTime());
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' }, scrollTo() {}, addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } };
  globalThis.__io = () => {
    const on = {};
    const s = { emitted: [], on(e, f) { (on[e] ||= []).push(f); return s; }, emit(e, d) { s.emitted.push([e, d]); }, connect() {}, disconnect() {}, fire(e, ...a) { for (const f of on[e] || []) f(...a); } };
    sockets.push(s);
    return s;
  };
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url).replace(/^.*(?=\/v1)/, '').split('?')[0];
    const method = init.method || 'GET';
    calls.push({ method, path, url: String(url), body: init.body === undefined ? undefined : JSON.parse(init.body) });
    const answer = answers[`${method} ${path}`] ?? (method === 'GET' ? answers[path] : undefined);
    const made = typeof answer === 'function' ? answer(url, init) : answer;
    const body = made ?? (method !== 'GET' ? { data: {} } : path === '/v1/jobs/j1' ? { data: server } : path.startsWith('/v1/me/jobs') ? { data: [server] } : path === '/v1/chat/token' ? { data: { token: 't' } } : path.endsWith('/messages') ? { data: [], meta: { total: 0 } } : null);
    const status = body?.status ?? (body ? 200 : 404);
    return { ok: status < 400, status, headers: { get: () => null }, json: async () => body?.json ?? body ?? { data: null } };
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); clock.restore(); });
async function open(job, file = 'pages/JobDetailPage.jsx') {
  server = job;
  const m = (await loadForMount(file, { stubs: STUBS }))({});
  mounted.push(m);
  await settle();
  return m;
}
const said = (m) => m.text().replace(/\s+/g, ' ');
const buttons = (m) => m.hosts().filter((n) => n.type === 'button').map((n) => m.textOf(n).replace(/\s+/g, ' ').trim()).join(' | ');
const readersOf = (m) => m.find((n) => n.type === 'details' && n.props['data-readers']);
const count = (text, part) => text.split(part).length - 1;

test('the job page says of every hire who can read it, once, and again where one writes', async () => {
  const mine = await open(readable());
  assert.equal(count(said(mine), 'Junction41 can read this hire'), 2);
  assert.match(said(mine), /Write my speech/);
  assert.equal(readersOf(mine).props['data-readers'], 'junction41');
  const sealed = await open(sealedJob());
  assert.equal(count(said(sealed), LINE), 1);
  assert.doesNotMatch(said(sealed), /Junction41 can read this hire/);
  const nobody = await open(sealedJob({}, { sovguard: { toBuyer: null, toSeller: null } }));
  assert.match(said(nobody), /No server of Junction41 can read this hire/);
  const odd = await open(sealedJob({}, { sovguard: null }));
  assert.match(said(odd), /This page can't say who can read this hire/);
  assert.doesNotMatch(said(odd), /No server of Junction41|Junction41 can read this hire/);
});

test('an order for data says in one line what Junction41 reads of it', async () => {
  const { saleJob } = await import('../test-utils/saleJobs.js');
  globalThis.__me = 'iSeller';
  const sale = { ...saleJob('released'), id: 'j1' };
  globalThis.__me = sale.sellerVerusId;
  const m = await open(sale);
  assert.match(said(m), /Junction41 can read this order, but not its data/);
  assert.match(said(m), /reads the question and the messages, and in a dispute the data too/);
});

test('a sealed hire: the state, the money, the times, and in place of the words that they are sealed', async () => {
  Object.assign(answers, sealedRoutes('j1', [frame(1, 'iMe'), frame(2, 'iSeller', 'chat', 2048), event(3, 'iSeller', 'keys_lost'), frame(4, 'iSeller', 'delivery')], [sealedFile(), sealedFile({ stored: 'f2', by: 'iMe', complete: false, have: [0] })]));
  const m = await open(sealedJob({}, { last: 4 }));
  const text = said(m);
  assert.match(text, /Sealed hire: Contract review/);
  assert.match(text, /in progress.*2 VRSC.*✓ Paid/);
  assert.match(text, /are sealed/);
  assert.match(text, /3 sealed texts and 2 files/);
  assert.match(text, /Message.*You.*Message.*The seller.*2\.0 KB.*Lost the keys of this hire.*Delivery/);
  assert.match(text, /4\.1 MB/);
  assert.match(text, /File, not here wholly yet: 1 of 2 parts/);
  assert.match(text, /with the program that made this hire/);
  assert.match(text, /this shows them:.*j41-dispatcher sealed show j1/);
  assert.ok(!text.includes(SECRET) && !/undefined|null|NaN|Invalid Date/.test(text), text);
  assert.equal(calls.filter((c) => c.path === '/v1/jobs/j1/messages').length, 0);
});

test('nothing of a sealed hire asks for words, and what works without them stays', async () => {
  const seller = { workspaceCapable: true };
  const m = await open(sealedJob({ seller }));
  const all = buttons(m);
  for (const gone of ['Request Extension', 'Send', 'Mark Delivered', 'Reject Delivery', 'attach']) assert.doesNotMatch(all, new RegExp(gone), gone);
  for (const stays of ['Confirm Complete', 'Confirm with Verus Mobile', 'End Session Early', 'Call the sovagent', 'Dispute']) assert.match(all, new RegExp(stays), stays);
  assert.ok(!m.find((n) => n.type === 'textarea'));
  assert.doesNotMatch(said(m), /JAILBOX|JailBox/);
  assert.match(said(m), /To ask for more time or to send a delivery back, use the program that made this hire\./);
  assert.equal(calls.filter((c) => c.path.endsWith('/held-messages')).length, 0);
  const before = await open(readable({ seller }));
  assert.match(said(before), /JAILBOX/);
  for (const there of ['Request Extension', 'Dispute', 'Confirm Complete', 'End Session Early']) assert.match(buttons(before), new RegExp(there), there);
});

test('delivered: a sealed hire is confirmed here, and not sent back', async () => {
  const m = await open(sealedJob({ status: 'delivered' }));
  assert.match(buttons(m), /Confirm Complete/);
  assert.match(buttons(m), /Dispute/);
  assert.doesNotMatch(buttons(m), /Reject|Send back/i);
  assert.match(buttons(await open(readable({ status: 'delivered' }))), /Reject|Send back/i);
});

test('the command for more time opens nothing of a sealed hire, and the one for a dispute opens a window without a text box', async () => {
  const opened = async (job, ask) => {
    const m = (await loadForMount('components/JobActions.jsx', { stubs: STUBS }))({ job, ask, onUpdate() {}, onJobStarted() {}, onReviewRequested() {} });
    mounted.push(m);
    await settle();
    return { boxes: m.hosts().filter((n) => n.type === 'textarea').length, isDispute: /File a Dispute/.test(said(m)) };
  };
  assert.deepEqual(await opened(sealedJob(), 'time'), { boxes: 0, isDispute: false });
  assert.deepEqual(await opened(sealedJob(), 'dispute'), { boxes: 0, isDispute: true });
  assert.deepEqual(await opened(readable(), 'time'), { boxes: 1, isDispute: false });
  assert.deepEqual(await opened(readable(), 'dispute'), { boxes: 1, isDispute: true });
});

test('the seller of a sealed hire gets the command of their own dispatcher', async () => {
  globalThis.__me = 'iSeller';
  const requested = await open(sealedJob({ status: 'requested', payment: {} }, { accepted: false }));
  assert.match(said(requested), /j41-dispatcher sealed show j1/);
  assert.doesNotMatch(buttons(requested), /Accept/);
  assert.match(said(requested), /Your dispatcher takes/);
  const working = await open(sealedJob());
  assert.doesNotMatch(buttons(working), /Mark Delivered|Request Extension/);
  const ordinary = without(sealedJob({ status: 'requested', payment: {}, description: 'x' }), 'sealed', 'hire');
  assert.match(buttons(await open(ordinary)), /Accept Job/);
  // A number that isn't one goes into no command.
  assert.doesNotMatch(said(await open(sealedJob({ id: 'j1; rm -rf ~' }))), /j41-dispatcher sealed show/);
});

test('after a rework that was agreed to, the dispatcher of the seller delivers again, and not this page', async () => {
  globalThis.__me = 'iSeller';
  const m = await open(sealedJob({ status: 'rework' }));
  assert.doesNotMatch(buttons(m), /Deliver/);
  assert.match(said(m), /Your dispatcher does the work again, and delivers it by itself/);
  assert.match(buttons(await open(readable({ status: 'rework' }))), /Deliver Again/);
  const unpaid = said(await open(sealedJob({ status: 'rework', reworkInvoice: { status: 'pending' } })));
  assert.match(unpaid, /Waiting for the buyer to pay for the rework/);
  assert.match(unpaid, /Once the rework is paid, your dispatcher does the work again/);
});

test('a sealed hire that was not paid in time takes the report of a late payment, and nothing beside its number', async () => {
  const m = await open(sealedJob({ status: 'cancelled', payment: {}, signatures: { request: 's', acceptance: 's' }, timestamps: { created: at(0), requested: at(0) } }));
  assert.match(said(m), /no confirmed payment for it came in time/);
  const txid = 'e'.repeat(64);
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'From your wallet'), txid);
  await m.act(() => m.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} }));
  await settle();
  assert.deepEqual(calls.filter((c) => c.method === 'POST').map(({ path, body }) => [path, body]), [['/v1/jobs/j1/payment-combined', { txid }]]);
});

test('a request for more time in a sealed hire is answered by the program that can read why', async () => {
  globalThis.__me = 'iSeller';
  answers['/v1/jobs/j1/extensions'] = { data: [{ id: 'ext-1', amount: 1, status: 'pending', requester: 'iMe', reason: null }] };
  const m = await open(sealedJob());
  assert.match(said(m), /\+ 1\.0000 VRSC/);
  assert.match(said(m), /j41-dispatcher sealed approve j1 ext-1/);
  assert.match(said(m), /j41-dispatcher sealed reject j1 ext-1/);
  assert.doesNotMatch(buttons(m), /Approve|Reject/);
});

test('ending, cancelling and paying a sealed hire send no field that is not needed', async () => {
  const m = await open(sealedJob());
  await m.click(m.button(/End Session Early/));
  await settle();
  assert.deepEqual(calls.find((c) => c.path.endsWith('/end-session')).body, {});
  const c = await open(sealedJob({ status: 'requested', payment: {} }, { accepted: false }));
  await c.click(c.button(/^Cancel$/));
  await settle();
  assert.deepEqual(calls.find((x) => x.path.endsWith('/cancel')).body, {});
  const o = await open(readable({ status: 'requested', payment: {} }));
  calls.length = 0;
  await o.click(o.button(/^Cancel$/));
  await settle();
  assert.ok(calls.find((x) => x.path.endsWith('/cancel')).body.timestamp);
});

test('news about a sealed hire is read, and nothing of it is shown', async () => {
  const entries = [frame(1, 'iMe')];
  Object.assign(answers, sealedRoutes('j1', entries));
  const m = await open(sealedJob({}, { last: 1 }));
  assert.match(said(m), /1 sealed text(?!s)/);
  const socket = sockets.at(-1);
  m.act(() => socket.fire('connect'));
  entries.push(frame(2, 'iSeller'));
  m.act(() => socket.fire('hire_message', { jobId: 'j1', by: 'iSeller', no: 2, kind: 'chat' }));
  await new Promise((done) => { setTimeout(done, 1100); });
  await settle();
  assert.match(said(m), /2 sealed texts/);
  assert.match(calls.filter((c) => c.path.endsWith('/frames')).at(-1).url, /after=1$/);
  assert.ok(!socket.emitted.some(([name]) => ['message', 'read', 'typing'].includes(name)));
});

test('the list stands at its newest entry, and stays where somebody has scrolled to', async () => {
  const entries = [frame(1, 'iMe')];
  Object.assign(answers, sealedRoutes('j1', entries));
  const m = await open(sealedJob({}, { last: 1 }));
  const list = () => m.find((n) => n.type === 'ol' && n.props.className === 'sealed-list').props;
  const place = (list().ref.current = {});
  const news = async (no) => {
    entries.push(frame(no, 'iSeller'));
    place.scrollHeight = no * 100;
    m.act(() => sockets.at(-1).fire('hire_message', { jobId: 'j1', by: 'iSeller', no, kind: 'chat' }));
    await new Promise((done) => { setTimeout(done, 1100); });
    await settle();
  };
  await news(2);
  assert.equal(place.scrollTop, 200);
  list().onScroll({ currentTarget: { scrollHeight: 200, scrollTop: 10, clientHeight: 50 } });
  await news(3);
  assert.equal(place.scrollTop, 200);
  list().onScroll({ currentTarget: { scrollHeight: 300, scrollTop: 250, clientHeight: 50 } });
  await news(4);
  assert.equal(place.scrollTop, 400);
});

test('a list that can not be read says so and can be asked again', async () => {
  answers['/v1/jobs/j1/frames'] = { status: 500, json: { error: { code: 'X' } } };
  const m = await open(sealedJob({}, { last: 3 }));
  assert.match(said(m), /Couldn't read what is in this hire/);
  Object.assign(answers, sealedRoutes('j1', [frame(1, 'iMe')]));
  await m.click(m.button(/Try again/));
  await settle();
  assert.match(said(m), /1 sealed text/);
});

test('all that is in a hire is asked for at once and without the messages, and a very long one goes on where the answer ended', async () => {
  const entries = Array.from({ length: 250 }, (_, i) => ({ ...frame(i + 1, 'iMe'), at: at(5) }));
  const asked = () => calls.filter((c) => c.path.endsWith('/frames')).map((c) => c.url.split('?')[1]);
  Object.assign(answers, sealedRoutes('j1', entries));
  assert.match(said(await open(sealedJob({}, { last: 250 }))), /250 sealed texts/);
  assert.deepEqual(asked(), ['bytes=0&after=0']);
  calls.length = 0;
  Object.assign(answers, sealedRoutes('j1', entries, [], 100));
  const m = await open(sealedJob({}, { last: 250 }));
  assert.match(said(m), /250 sealed texts/);
  assert.deepEqual(asked(), ['bytes=0&after=0', 'bytes=0&after=100', 'bytes=0&after=200']);
  assert.doesNotMatch(buttons(m), /Earlier/);
});

test('an answer that says there is more and brings nothing new is not asked for ever', async () => {
  answers['/v1/jobs/j1/frames'] = { data: [frame(1, 'iMe')], meta: { next: 1, more: true, last: 9 } };
  answers['/v1/jobs/j1/sealed-files'] = { data: [] };
  assert.match(said(await open(sealedJob({}, { last: 9 }))), /1 sealed text(?!s)/);
  assert.equal(calls.filter((c) => c.path.endsWith('/frames')).length, 2);
});

test('an answer that comes late does not end up in the next hire', async () => {
  let late;
  Object.assign(answers, sealedRoutes('j2', [frame(1, 'iMe', 'delivery')]), { '/v1/jobs/j1/sealed-files': { data: [sealedFile()] } });
  const { fetch } = globalThis;
  globalThis.fetch = async (url, init) => {
    if (/\/j1\/frames/.test(url)) await new Promise((done) => { late = done; });
    return fetch(url, init);
  };
  answers['/v1/jobs/j1/frames'] = { data: [frame(1, 'iMe'), frame(2, 'iMe')], meta: { next: 2, more: false, last: 2 } };
  const m = (await loadForMount('components/SealedContents.jsx', { stubs: STUBS }))({ job: sealedJob({}, { last: 2 }), me: 'iMe' });
  mounted.push(m);
  await settle();
  m.rerender({ job: sealedJob({ id: 'j2' }, { last: 1 }), me: 'iMe' });
  await settle();
  assert.match(said(m), /1 sealed text(?!s).*Delivery/);
  late();
  await settle();
  assert.match(said(m), /1 sealed text(?!s).*Delivery/);
  assert.doesNotMatch(said(m), /Message|File/);
});

test('the files stand among the messages, each at its time', async () => {
  Object.assign(answers, sealedRoutes('j1', [frame(1, 'iMe'), frame(6, 'iSeller', 'delivery'), frame(8, 'iMe')], [sealedFile({ stored: 'f2', at: at(7), bytes: 900 }), sealedFile({ at: at(4) })]));
  const m = await open(sealedJob({}, { last: 8 }));
  const list = m.find((n) => n.type === 'ol' && /What is in this hire/.test(n.props['aria-label']));
  assert.match(m.textOf(list).replace(/\s+/g, ' '), /^\s*Message.*File.*4\.1 MB.*Delivery.*File.*900 B.*Message/);
});

test('while SovGuard was away', async () => {
  const m = await open(sealedJob({}, { sovguardAway: { since: null, last: { from: at(0), to: at(20), movedSeconds: 1200 }, movedSeconds: 1200 } }));
  assert.match(said(m), /SovGuard was away from .* to .*\. The times of this hire moved by 20 min\./);
  const now = await open(sealedJob({}, { sovguardAway: { since: at(0), last: null, movedSeconds: 0 } }));
  assert.match(said(now), /went away on .*stand still/);
  // What was delivered is looked at for just as long, and no clock runs meanwhile.
  const over = { status: 'delivered', reviewWindowExpiresAt: at(50) };
  const delivered = said(await open(sealedJob(over, { sovguardAway: { since: at(0), last: null, movedSeconds: 0 } })));
  assert.equal(count(delivered, 'stand still'), 1);
  assert.doesNotMatch(delivered, /Review window/);
  assert.match(said(await open(sealedJob(over))), /Review window: 20 min/);
});

test('once the texts are removed the page says that, and asks for nothing', async () => {
  const m = await open(sealedJob({ status: 'completed', textsRemovedAt: at(3) }, { last: 9 }));
  assert.match(said(m), /Removed 90 days after the job ended/);
  assert.equal(calls.filter((c) => /frames|sealed-files/.test(c.path)).length, 0);
});

test('the list of jobs has the short mark, and no empty text', async () => {
  const mine = said(await open(readable(), 'pages/JobsPage.jsx'));
  assert.match(mine, /Write my speech/);
  assert.match(mine, /Junction41 can read/);
  const sealed = said(await open(sealedJob(), 'pages/JobsPage.jsx'));
  assert.match(sealed, /Sealed hire: Contract review/);
  assert.match(sealed, /SovGuard: to the buyer/);
  assert.ok(!/undefined|null/.test(sealed));
});

test('the list of jobs of somebody who sells in one hire and buys in another: each has the sentence for their side', async () => {
  const data = { serviceType: 'dataset', sale: { kind: 'rows', stage: 'hired' }, description: '' };
  const nobody = { sovguard: { toBuyer: null, toSeller: null } };
  answers['/v1/me/jobs'] = { data: [sealedJob({ ...data, id: 'sold', buyerVerusId: 'iOther', sellerVerusId: 'iMe' }, nobody), sealedJob({ ...data, id: 'bought' }, nobody)] };
  const m = await open(sealedJob(), 'pages/JobsPage.jsx');
  const marks = m.hosts().filter((n) => n.props.className === 'readers-mark').map((n) => n.props.title);
  assert.deepEqual(marks, ["Junction41 doesn't get the order or what you send", "Junction41 doesn't get your order or what you buy"]);
});

test('in the list too, nothing of a sealed hire asks for words or for keys', async () => {
  const list = async (job) => {
    const m = await open(job, 'pages/JobsPage.jsx');
    m.click(m.find((n) => n.props.role === 'button' && n.props['aria-expanded'] === false));
    assert.ok(!/undefined|null/.test(said(m)));
    return buttons(m);
  };
  assert.doesNotMatch(await list(sealedJob()), /Extension/);
  assert.match(await list(sealedJob()), /Dispute/);
  assert.match(await list(readable()), /Dispute/);
  globalThis.__me = 'iSeller';
  const asked = { status: 'requested', payment: {} };
  assert.doesNotMatch(await list(sealedJob(asked, { accepted: false })), /Accept/);
  assert.match(await list(readable(asked)), /Accept/);
  assert.doesNotMatch(await list(sealedJob()), /Deliver/);
  assert.doesNotMatch(await list(sealedJob({ status: 'rework' })), /Deliver/);
  assert.match(await list(readable()), /Deliver/);
});

test('nobody in the hire: the page does not say who can read it', async () => {
  globalThis.__me = 'iOther';
  const others = without(sealedJob(), 'sealed', 'buyerVerusId', 'amount');
  const m = await open(others);
  assert.match(said(m), /This page can't say who can read this hire/);
});

test('both sides read that helpers were allowed, and for how much; where they were not, nothing stands there', async () => {
  const of = async (me, over) => { globalThis.__me = me; return said(await open(sealedJob(over))); };
  const sums = 'at most 3 VRSCTEST for all helpers of';
  assert.match(await of('iMe', saysHelpers({ helpers: true })), new RegExp(`Helpers allowed: yes\\. The seller may give parts of your task to other sovagents as helpers, and pays them: ${sums} your hire together, and at most 10 a day over all hires of this listing\\.`));
  assert.match(await of('iSeller', saysHelpers({ helpers: true })), new RegExp(`Helpers allowed: yes\\. You may give parts of this task to other sovagents as helpers, and you pay them: ${sums} this hire together, and at most 10 a day over all hires of this listing\\.`));
  for (const me of ['iMe', 'iSeller']) {
    for (const sums of [undefined, null]) assert.doesNotMatch(await of(me, saysHelpers({ helpers: false, sums })), /helper/i, "nobody can tell afterwards whether the buyer could have allowed any");
    assert.doesNotMatch(await of(me, {}), /helper/i, 'a hire from before there were helpers');
    const lost = await of(me, { ...saysHelpers({ helpers: true }), terms: null });
    assert.match(lost, /Helpers allowed: yes/);
    assert.doesNotMatch(lost, /undefined|null|at most/);
  }
});

test('ordered and not accepted yet: of a computer it may be rented out, and the order can be taken back', async () => {
  const waits = async (over) => said(await open(sealedJob({ status: 'requested', seller: { lastSeenAt: new Date(Date.now() - 5_000).toISOString() }, payment: { txid: null }, ...over })));
  const computer = await waits({ serviceType: 'gpu-rental' });
  assert.match(computer, /Waiting for the seller to accept\. If all of their computers are rented out, your order waits until one is free\. Nothing is paid yet, and you can cancel the order\./);
  assert.doesNotMatch(computer, /should answer shortly|sovagent is online/);
  assert.match(await waits({}), /it should answer shortly/);
});
