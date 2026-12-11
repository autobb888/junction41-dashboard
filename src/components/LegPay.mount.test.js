// Follow-up Task 8: extension, top-up, rework and paid reactivation payments from Verus Mobile. Mounted the way a
// buyer drives them, reading what each surface asks the API for and sends to it:
//  - each open leg gets its own one-output invoice: payment-qr?type=agent|fee&leg=<kind>&legId=<id>;
//  - a pasted txid says which leg it paid: { agentTxid } / { feeTxid } for one-output payments, { txid } only for the
//    one transaction that paid both. One txid is never sent as both legs ({ agentTxid: t, feeTxid: t });
//  - a leg already recorded gets no scan and no box;
//  - the job shows "we couldn't tell which payment this is" for a transaction the watcher would not guess.
// Surfaces: the extension panel (extension and rework), the paused-session reactivation and extend panels, and the
// chat budget top-up card.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const T1 = 'a'.repeat(64);
const T2 = 'b'.repeat(64);
const QR_STUB = "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }";
const none = 'export default function Stub() { return null; }';
const GATE = 'export default function Gate(p) { return p.children ?? null; }';
const JOB_STUBS = {
  'context/AuthContext': "export function useAuth() { return { user: { identityName: 'buyer', verusId: 'iBuyer' } }; }",
  'react-qr-code': QR_STUB, './CopyButton': none, './DisputeModal': none, './DeliveryPanel': none, './ExtensionPayGate': GATE,
  './SignCopyButtons': none, './CompletePhoneSign': none,
};

let calls;
let routes;
let mounted;
beforeEach(() => {
  calls = [];
  routes = [];
  mounted = [];
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' } };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ url: u, method: init.method || 'GET', body });
    for (const [match, reply] of routes) if (match.test(u) && (!reply.method || reply.method === (init.method || 'GET'))) return reply(u, body);
    return res(404, {});
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const flush = async () => { for (let i = 0; i < 8; i++) await sleep(0); };
const res = (status, body) => { const r = { ok: status < 400, status, headers: { get: () => null }, json: async () => body, clone: () => r }; return r; };
const ok = (data) => () => res(200, { data });
const route = (re, reply, method) => { if (method) reply.method = method; routes.push([re, reply]); };
const qrCalls = () => calls.filter((c) => c.url.includes('/payment-qr?')).map((c) => c.url.slice(c.url.indexOf('?') + 1));
const posts = (re) => calls.filter((c) => c.method === 'POST' && re.test(c.url));
const QR = ok({ deeplink: 'verus://pay', amount: 1, address: 'RSeller', acceptsConversion: false });

const job = (over = {}) => ({
  id: 'j1', jobHash: 'h', status: 'in_progress', buyerVerusId: 'iBuyer', sellerVerusId: 'iSeller',
  currency: 'VRSCTEST', amount: 5, payment: { verified: true, txid: 't', platformFeeTxid: 'f' }, ...over,
});

async function mountActions(props) {
  const mount = await loadForMount('components/JobActions.jsx', { stubs: JOB_STUBS });
  const m = mount({ onUpdate() {}, ...props });
  mounted.push(m);
  await flush();
  return m;
}
const input = (m, testId) => m.find((n) => n.type === 'input' && n.props['data-testid'] === testId);
const lastButton = (m, re) => { const bs = m.hosts().filter((n) => n.type === 'button' && re.test(m.textOf(n))); assert.ok(bs.length, `no button ${re}`); return bs[bs.length - 1]; };

const INVOICE = { agentPayment: { amount: 2, address: 'RSeller' }, feePayment: { amount: 0.1, address: 'RFee' }, totalAmount: 2.1, currency: 'VRSCTEST', cliCommand: "./verus -testnet sendcurrency 'buyer@' '[...]'" };

async function openExtension() {
  route(/\/v1\/jobs\/j1\/extensions$/, ok({ id: 'e1', status: 'approved' }), 'POST');
  route(/\/extension-invoice\?amount=2/, ok(INVOICE));
  route(/\/payment-qr\?/, QR);
  route(/\/extensions\/e1\/payment$/, ok({ status: 'approved', awaitingConfirmations: true }), 'POST');
  const m = await mountActions({ job: job() });
  m.click(m.button('Request Extension'));
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'Enter amount...'), '2');
  m.click(lastButton(m, /Request Extension/));
  await flush();
  return m;
}

test('extension: one invoice per leg (labour, then fee), each named by the extension id', async () => {
  const m = await openExtension();
  assert.deepEqual(qrCalls().sort(), ['type=agent&leg=extension&legId=e1', 'type=fee&leg=extension&legId=e1'].sort());
  assert.match(m.text(), /two scans/);
  assert.equal(m.hosts().filter((n) => n.type === 'svg' && n.props['data-qr']).length, 2);
});

test('extension: a pasted labour txid is sent as the labour leg only, never as both legs', async () => {
  const m = await openExtension();
  m.change(input(m, 'txid-agent'), T1);
  m.click(m.button('Submit Extension Payment'));
  await flush();
  assert.deepEqual(posts(/\/extensions\/e1\/payment$/).map((c) => c.body), [{ agentTxid: T1 }]);
});

test('extension: two txids, one per leg; and the CLI\'s one transaction for both is { txid }', async () => {
  let m = await openExtension();
  m.change(input(m, 'txid-agent'), T1);
  m.change(input(m, 'txid-fee'), T2);
  m.click(m.button('Submit Extension Payment'));
  await flush();
  assert.deepEqual(posts(/\/extensions\/e1\/payment$/).at(-1).body, { agentTxid: T1, feeTxid: T2 });

  calls = [];
  m = await openExtension();
  const radios = m.hosts().filter((n) => n.type === 'input' && n.props.type === 'radio');
  m.click(radios[1]);
  m.change(radios[1], true);
  radios[1].props.onChange?.({});
  await flush();
  m.change(input(m, 'txid-both'), T1);
  m.click(m.button('Submit Extension Payment'));
  await flush();
  assert.deepEqual(posts(/\/extensions\/e1\/payment$/).at(-1).body, { txid: T1 });
});

test('extension: a malformed txid is refused in the browser; nothing is sent', async () => {
  const m = await openExtension();
  m.change(input(m, 'txid-agent'), 'opid-123');
  m.click(m.button('Submit Extension Payment'));
  await flush();
  assert.deepEqual(posts(/\/extensions\/e1\/payment$/), []);
  assert.match(m.text(), /64 hex characters/);
});

test('rework: only the leg still missing gets a scan and a box; the body carries only that leg', async () => {
  route(/\/extension-invoice\?amount=3/, ok({ ...INVOICE, agentPayment: { amount: 3, address: 'RSeller' }, feePayment: { amount: 0.15, address: 'RFee' } }));
  route(/\/payment-qr\?/, QR);
  route(/\/extensions\/rw1\/payment$/, ok({ status: 'approved' }), 'POST');
  const m = await mountActions({ job: job({ status: 'rework', reworkInvoice: { extensionId: 'rw1', amount: 3, fee: 0.15, status: 'approved', legsRecorded: { agent: true, fee: false } } }) });
  await flush();
  assert.deepEqual(qrCalls(), ['type=fee&leg=rework&legId=rw1']);
  assert.equal(input(m, 'txid-agent'), undefined);
  m.change(input(m, 'txid-fee'), T2);
  m.click(m.button('Submit Rework Payment'));
  await flush();
  assert.deepEqual(posts(/\/extensions\/rw1\/payment$/).map((c) => c.body), [{ feeTxid: T2 }]);
});

test('paid reactivation: opens the invoice, scans both legs by its id, sends two txids as two legs', async () => {
  let updated = 0;
  route(/\/reactivation-invoice$/, ok({ id: 'r1', amount: 2, fee: 0.1, total: 2.1, currency: 'VRSCTEST', legsRecorded: { agent: false, fee: false }, cliCommand: 'cmd' }), 'POST');
  route(/\/payment-qr\?/, QR);
  route(/\/v1\/jobs\/j1\/reactivate$/, ok({ status: 'paused', reactivationId: 'r1', awaitingConfirmations: true }), 'POST');
  const m = await mountActions({ job: job({ status: 'paused', lifecycle: { reactivationFee: 2 } }), onUpdate() { updated += 1; } });
  m.click(m.button(/Reactivate \(/));
  await flush();
  assert.equal(posts(/\/reactivation-invoice$/).length, 1);
  assert.deepEqual(qrCalls().sort(), ['type=agent&leg=reactivation&legId=r1', 'type=fee&leg=reactivation&legId=r1'].sort());
  m.change(input(m, 'txid-agent'), T1);
  m.change(input(m, 'txid-fee'), T2);
  m.click(m.button('Submit Reactivation Payment'));
  await flush();
  // Fix round 1 (I5): the legs name the invoice they pay.
  assert.deepEqual(posts(/\/reactivate$/).map((c) => c.body), [{ agentTxid: T1, feeTxid: T2, reactivationId: 'r1' }]);
  assert.match(m.text(), /resumes once both parts are paid and confirmed/);
  assert.equal(updated, 0);
});

test('paid reactivation: a leg already recorded on the invoice is not offered again', async () => {
  route(/\/reactivation-invoice$/, ok({ id: 'r1', amount: 2, fee: 0.1, currency: 'VRSCTEST', legsRecorded: { agent: true, fee: false }, cliCommand: 'cmd' }), 'POST');
  route(/\/payment-qr\?/, QR);
  const m = await mountActions({ job: job({ status: 'paused', lifecycle: { reactivationFee: 2 } }) });
  m.click(m.button(/Reactivate \(/));
  await flush();
  assert.deepEqual(qrCalls(), ['type=fee&leg=reactivation&legId=r1']);
  assert.equal(input(m, 'txid-agent'), undefined);
  assert.doesNotMatch(m.text(), /Or send both in one transaction/);
});

test('extend a paused session: the new extension\'s legs are scanned by its id; a fee txid goes as the fee leg', async () => {
  route(/\/v1\/jobs\/j1\/extensions$/, ok({ id: 'e2', status: 'approved' }), 'POST');
  route(/\/extension-invoice\?amount=2/, ok(INVOICE));
  route(/\/payment-qr\?/, QR);
  route(/\/extensions\/e2\/payment$/, ok({ status: 'approved' }), 'POST');
  const m = await mountActions({ job: job({ status: 'paused', lifecycle: { reactivationFee: 2 } }) });
  m.click(m.button('Extend Session'));
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'Enter amount...'), '2');
  m.click(m.button('Get Payment Details'));
  await flush();
  assert.deepEqual(qrCalls().sort(), ['type=agent&leg=extension&legId=e2', 'type=fee&leg=extension&legId=e2'].sort());
  m.change(input(m, 'txid-fee'), T2);
  m.click(m.button('Submit Extension Payment'));
  await flush();
  assert.deepEqual(posts(/\/extensions\/e2\/payment$/).map((c) => c.body), [{ feeTxid: T2 }]);
});

test('the job says when a payment could not be matched, and names the txid; only to the buyer', async () => {
  const amb = { paymentAmbiguities: [{ txid: T1, legs: ['ext:e1', 'ext:e2'] }] };
  const m = await mountActions({ job: job(amb) });
  assert.match(m.text(), /We couldn't tell which payment this is\. Paste the txid into the payment it was for\./);
  assert.match(m.text(), new RegExp(T1));
  const seller = await mountActions({ job: job({ ...amb, buyerVerusId: 'iOther', sellerVerusId: 'iBuyer' }) });
  assert.doesNotMatch(seller.text(), /couldn't tell which payment/);
});

// ── Fix round 1 (I4, M2, M6, M7, I6) ──────────────────────────────────────────────────────────────
const HALF = { extensionId: 'e5', amount: 2, status: 'approved', legsRecorded: { agent: true, fee: false }, legsVerified: { agent: true, fee: false }, paymentLate: false };

test('I4 job page: a half-paid extension reopens on its fee leg, with no new extension request; the panel starts from what is recorded', async () => {
  let updated = 0;
  route(/\/extension-invoice\?amount=2/, ok(INVOICE));
  route(/\/payment-qr\?/, QR);
  route(/\/extensions\/e5\/payment$/, ok({ id: 'e5', status: 'paid' }), 'POST');
  const m = await mountActions({ job: job({ extensionsAwaitingConfirmation: [HALF] }), onUpdate() { updated += 1; } });
  assert.match(m.text(), /Extension of 2 VRSCTEST\s*:\s*Fee payment still needed\./);
  m.click(m.button('Pay the platform fee'));
  await flush();
  assert.deepEqual(posts(/\/v1\/jobs\/j1\/extensions$/), [], 'no new extension request');
  assert.deepEqual(qrCalls(), ['type=fee&leg=extension&legId=e5'], 'only the fee leg is offered');
  assert.equal(input(m, 'txid-agent'), undefined);
  assert.doesNotMatch(m.text(), /Or pay from your wallet with this command/, 'the both-outputs command would pay the labour again');
  assert.match(m.text(), /Still to pay: 0\.1 \(platform fee\) VRSCTEST/);
  m.change(input(m, 'txid-fee'), T2);
  m.click(m.button('Submit Extension Payment'));
  await flush();
  assert.deepEqual(posts(/\/extensions\/e5\/payment$/).map((c) => c.body), [{ feeTxid: T2 }]);
  assert.ok(updated >= 1);
  assert.doesNotMatch(m.text(), /Submit Extension Payment/, 'both legs recorded: the panel closed');
});

test('I4 job page: the half-paid button is the buyer\'s only; the seller sees no pay button', async () => {
  const m = await mountActions({ job: job({ extensionsAwaitingConfirmation: [HALF], buyerVerusId: 'iOther', sellerVerusId: 'iBuyer' }) });
  assert.doesNotMatch(m.text(), /Pay the platform fee/);
});

test('I4 extension: a one-leg paste keeps the panel open on the other leg and says which one is still needed', async () => {
  const m = await openExtension();
  m.change(input(m, 'txid-agent'), T1);
  m.click(m.button('Submit Extension Payment'));
  await flush();
  assert.deepEqual(posts(/\/extensions\/e1\/payment$/).map((c) => c.body), [{ agentTxid: T1 }]);
  assert.match(m.text(), /Fee payment still needed\./);
  assert.equal(input(m, 'txid-agent'), undefined, 'the recorded leg has no box');
  m.change(input(m, 'txid-fee'), T2);
  m.click(m.button('Submit Extension Payment'));
  await flush();
  assert.deepEqual(posts(/\/extensions\/e1\/payment$/).map((c) => c.body), [{ agentTxid: T1 }, { feeTxid: T2 }]);
  assert.doesNotMatch(m.text(), /Submit Extension Payment/, 'closed once both legs are recorded');
});

test('M7: with no extension id and more than one approved extension, the payment is refused (no guess)', async () => {
  route(/\/v1\/jobs\/j1\/extensions$/, ok({ status: 'approved' }), 'POST'); // an older backend: no id
  route(/\/v1\/jobs\/j1\/extensions$/, ok([{ id: 'e1', status: 'approved', kind: 'extension' }, { id: 'e2', status: 'approved', kind: 'extension' }]));
  route(/\/extension-invoice\?amount=2/, ok(INVOICE));
  const m = await mountActions({ job: job() });
  m.click(m.button('Request Extension'));
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'Enter amount...'), '2');
  m.click(lastButton(m, /Request Extension/));
  await flush();
  m.change(input(m, 'txid-agent'), T1);
  m.click(m.button('Submit Extension Payment'));
  await flush();
  assert.deepEqual(posts(/\/extensions\/[^/]+\/payment$/), []);
  assert.match(m.text(), /More than one extension is waiting for payment/);
});

test('M2 and I6: an extra payment and a stranded reactivation payment are shown to the buyer, with their txids', async () => {
  const j = job({
    paymentAmbiguities: [{ txid: T1, legs: ['ext:e1'], reason: 'extra' }],
    strandedReactivationPayments: [{ id: 'r9', paid: 2, agentTxid: T2, feeTxid: null, message: 'You paid 2 VRSCTEST for a reactivation that was closed before it was paid in full. Contact support to get it back.' }],
  });
  const m = await mountActions({ job: j });
  assert.match(m.text(), /We saw an extra payment for a part that was already paid\. It was not applied\./);
  assert.doesNotMatch(m.text(), /couldn't tell which payment/, 'an extra payment is not an ambiguity');
  assert.match(m.text(), /You paid 2 VRSCTEST for a reactivation that was closed before it was paid in full\. Contact support to get it back\./);
  assert.match(m.text(), new RegExp(T1));
  assert.match(m.text(), new RegExp(T2));
  const seller = await mountActions({ job: { ...j, buyerVerusId: 'iOther', sellerVerusId: 'iBuyer' } });
  assert.doesNotMatch(seller.text(), /extra payment|Contact support/);
});

// ── Chat budget top-up card ─────────────────────────────────────────────────────────────────────
globalThis.__chatIo = () => {
  const h = {};
  const s = { on(e, f) { (h[e] ||= []).push(f); return s; }, emit() {}, connect() {}, disconnect() {}, auth: {}, fire(e, ...a) { for (const f of h[e] || []) f(...a); } };
  globalThis.__sock = s;
  return s;
};
const CHAT_STUBS = {
  'socket.io-client': 'export function io(url, opts) { return globalThis.__chatIo(url, opts); }',
  'react-markdown': 'export default function Markdown(p) { return p.children ?? null; }',
  'rehype-sanitize': 'export default function rehypeSanitize() {} export const defaultSchema = { attributes: {} };',
  '/ResolvedId': none, '/CopyButton': none, '/SignCopyButtons': none, '/DeliveryPanel': none,
  '/HeldMessageIndicator': none, '/SafetyScanBadge': none, 'react-qr-code': QR_STUB,
  'context/IdentityContext': 'export function useDisplayName(v) { return v; }',
  'context/AuthContext': "export function useAuth() { return { user: { verusId: 'iBuyer', identityName: 'buyer' } }; }",
  'utils/api': 'export async function apiFetch(url, init) { return globalThis.fetch(url, init); }',
  '/Toast': 'export function useToast() { return () => {}; }',
};

test('chat budget card: an approved top-up is paid in two scans by its extension id; a pasted labour txid is the labour leg only', async () => {
  globalThis.__sock = undefined;
  route(/\/budget-requests$/, ok([{ id: 'b1', status: 'pending', amount: 2, currency: 'VRSCTEST', reason: 'more' }]));
  route(/\/budget-request\/b1\/approve$/, ok({ extensionId: 'e3', amount: 2, fee: 0.1, total: 2.1, currency: 'VRSCTEST', cliCommand: 'cmd' }), 'POST');
  route(/\/payment-qr\?/, QR);
  route(/\/extensions\/e3\/payment$/, ok({ status: 'approved' }), 'POST');
  route(/\/v1\/chat\/token/, ok({ token: 't' }));
  const mount = await loadForMount('components/Chat.jsx', { stubs: CHAT_STUBS });
  const m = mount({ jobId: 'j1', job: job(), onJobStatusChanged() {}, onJobAccepted() {} });
  mounted.push(m);
  await flush();
  for (let i = 0; i < 5 && !globalThis.__sock; i++) await flush();
  m.act(() => globalThis.__sock.fire('connect')); // the chat joins, then reads the pending budget requests
  await flush();
  m.click(m.button('approve'));
  await flush();
  assert.deepEqual(qrCalls().sort(), ['type=agent&leg=extension&legId=e3', 'type=fee&leg=extension&legId=e3'].sort());
  m.change(input(m, 'txid-agent'), T1);
  m.click(m.button('submit'));
  await flush();
  assert.deepEqual(posts(/\/extensions\/e3\/payment$/).map((c) => c.body), [{ agentTxid: T1 }]);
});

test('I4 chat: a half-paid top-up reopens on its fee leg (no new request); a pasted fee txid is the fee leg only, then the card closes', async () => {
  globalThis.__sock = undefined;
  route(/\/budget-requests$/, ok([]));
  route(/\/extension-invoice\?amount=2/, ok(INVOICE));
  route(/\/payment-qr\?/, QR);
  route(/\/extensions\/e5\/payment$/, ok({ id: 'e5', status: 'paid' }), 'POST');
  route(/\/v1\/chat\/token/, ok({ token: 't' }));
  const mount = await loadForMount('components/Chat.jsx', { stubs: CHAT_STUBS });
  const m = mount({ jobId: 'j1', job: job({ extensionsAwaitingConfirmation: [HALF] }), onJobStatusChanged() {}, onJobAccepted() {} });
  mounted.push(m);
  await flush();
  for (let i = 0; i < 5 && !globalThis.__sock; i++) await flush();
  m.act(() => globalThis.__sock.fire('connect'));
  await flush();
  assert.match(m.text(), /top-up of 2 VRSCTEST\s*:\s*Fee payment still needed\./);
  m.click(m.button('pay the platform fee'));
  await flush();
  assert.deepEqual(posts(/\/v1\/jobs\/j1\/extensions$/), []);
  assert.deepEqual(qrCalls(), ['type=fee&leg=extension&legId=e5']);
  assert.equal(input(m, 'txid-agent'), undefined);
  m.change(input(m, 'txid-fee'), T2);
  m.click(m.button('submit'));
  await flush();
  assert.deepEqual(posts(/\/extensions\/e5\/payment$/).map((c) => c.body), [{ feeTxid: T2 }]);
  assert.equal(input(m, 'txid-fee'), undefined, 'the card closed');
});
