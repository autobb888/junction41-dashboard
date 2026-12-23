// A hire that Junction41 can't read, on the job page and in the lists: who can read it, what lies in it without a word of it,
// and only what can be done here without words or a key. Every other hire says that Junction41 can read it, and is as before.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-utils/fakeStorage.js';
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

test('the job page says of every hire who can read it, once', async () => {
  const mine = await open(readable());
  assert.equal(count(said(mine), 'Junction41 can read this hire'), 1);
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
  assert.match(said(m), /Junction41 can read this hire/);
  assert.match(said(m), /reads the question and the messages, and in a dispute the data too/);
});

test('a sealed hire: the state, the money, the times, and in place of the words that they are sealed', async () => {
  Object.assign(answers, sealedRoutes('j1', [frame(1, 'iMe'), frame(2, 'iSeller', 'chat', 2000), event(3, 'iSeller', 'keys_lost'), frame(4, 'iSeller', 'delivery')], [sealedFile(), sealedFile({ stored: 'f2', by: 'iMe', complete: false, have: [0] })]));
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
  assert.doesNotMatch(text, /j41-dispatcher/); // the buyer's program has no command for it yet
  assert.ok(!text.includes(SECRET) && !/undefined|null|NaN|Invalid Date/.test(text), text);
  assert.equal(calls.filter((c) => c.path === '/v1/jobs/j1/messages').length, 0);
});

test('nothing of a sealed hire asks for words, and what works without them stays', async () => {
  const m = await open(sealedJob());
  const all = buttons(m);
  for (const gone of ['Request Extension', 'Dispute', 'Send', 'Mark Delivered', 'Reject Delivery', 'attach']) assert.doesNotMatch(all, new RegExp(gone), gone);
  for (const stays of ['Confirm Complete', 'Confirm with Verus Mobile', 'End Session Early', 'Nudge the sovagent']) assert.match(all, new RegExp(stays), stays);
  assert.ok(!m.find((n) => n.type === 'textarea'));
  assert.doesNotMatch(said(m), /JAILBOX|JailBox/);
  assert.match(said(m), /need words, so they aren't done here/);
  const before = await open(readable());
  for (const there of ['Request Extension', 'Dispute', 'Confirm Complete', 'End Session Early']) assert.match(buttons(before), new RegExp(there), there);
});

test('delivered: a sealed hire is confirmed here, and not sent back', async () => {
  const m = await open(sealedJob({ status: 'delivered' }));
  assert.match(buttons(m), /Confirm Complete/);
  assert.doesNotMatch(buttons(m), /Reject|Send back|Dispute/i);
  assert.match(buttons(await open(readable({ status: 'delivered' }))), /Reject|Send back/i);
});

test('a command that needs words opens no form of a sealed hire', async () => {
  const areas = async (job, ask) => {
    const m = (await loadForMount('components/JobActions.jsx', { stubs: STUBS }))({ job, ask, onUpdate() {}, onJobStarted() {}, onReviewRequested() {} });
    mounted.push(m);
    await settle();
    return m.hosts().filter((n) => n.type === 'textarea').length + (/File a Dispute|File Dispute|needs words, and this hire/.test(said(m)) ? 1 : 0);
  };
  for (const ask of ['time', 'dispute']) {
    assert.equal(await areas(sealedJob(), ask), 0, ask);
    assert.ok(await areas(readable(), ask) > 0, ask);
  }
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
  assert.match(calls.filter((c) => c.path.endsWith('/frames')).at(-1).url, /after=1&/);
  assert.ok(!socket.emitted.some(([name]) => ['message', 'read', 'typing'].includes(name)));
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

test('of a long hire the newest hundred are read, and the ones before on a press', async () => {
  Object.assign(answers, sealedRoutes('j1', Array.from({ length: 250 }, (_, i) => ({ ...frame(i + 1, 'iMe'), at: at(5) }))));
  const m = await open(sealedJob({}, { last: 250 }));
  assert.match(said(m), /The newest 100 of 250 entries/);
  assert.match(calls.find((c) => c.path.endsWith('/frames')).url, /after=150&limit=100/);
  await m.click(m.button(/Earlier/));
  await settle();
  assert.match(said(m), /The newest 200 of 250 entries/);
  await m.click(m.button(/Earlier/));
  await settle();
  assert.match(said(m), /250 sealed texts/);
  assert.doesNotMatch(buttons(m), /Earlier/);
});

test('while SovGuard was away', async () => {
  const m = await open(sealedJob({}, { sovguardAway: { since: null, last: { from: at(0), to: at(20), movedSeconds: 1200 }, movedSeconds: 1200 } }));
  assert.match(said(m), /SovGuard was away from .* to .*\. The times of this hire moved by 20 min\./);
  const now = await open(sealedJob({}, { sovguardAway: { since: at(0), last: null, movedSeconds: 0 } }));
  assert.match(said(now), /went away on .*stand still/);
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

test('in the list too, nothing of a sealed hire asks for words or for keys', async () => {
  const list = async (job) => {
    const m = await open(job, 'pages/JobsPage.jsx');
    m.click(m.find((n) => n.props.role === 'button' && n.props['aria-expanded'] === false));
    assert.ok(!/undefined|null/.test(said(m)));
    return buttons(m);
  };
  assert.doesNotMatch(await list(sealedJob()), /Dispute|Extension/);
  assert.match(await list(readable()), /Dispute/);
  globalThis.__me = 'iSeller';
  const asked = { status: 'requested', payment: {} };
  assert.doesNotMatch(await list(sealedJob(asked, { accepted: false })), /Accept/);
  assert.match(await list(readable(asked)), /Accept/);
  assert.doesNotMatch(await list(sealedJob()), /Deliver/);
  assert.match(await list(readable()), /Deliver/);
});

test('nobody in the hire: the page does not say who can read it', async () => {
  globalThis.__me = 'iOther';
  const others = without(sealedJob(), 'sealed', 'buyerVerusId', 'amount');
  const m = await open(others);
  assert.match(said(m), /This page can't say who can read this hire/);
});
