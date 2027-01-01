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
import { codeOf, FEE_R, payCode, payCommandOf, SELLER_R } from '../test-utils/payCodes.js';
import { OFFER, onChain } from '../test-utils/orders.js';
import { readPayCode } from '../utils/payCode.js';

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
/** The codes of the hire, and of its extensions, reworks and restarts at what they cost below. */
const QR = (url) => ok(codeOf(job(), url, { e1: 2, e2: 2, e3: 2, e5: 2, e7: 2, e8: 2, rw1: 3, r1: 2 }))();

const job = ({ payment = { verified: true, txid: 't', platformFeeTxid: 'f' }, ...over } = {}) => ({
  id: 'j1', jobHash: 'h', status: 'in_progress', buyerVerusId: 'iBuyer', sellerVerusId: 'iSeller',
  currency: 'VRSCTEST', amount: 5, payment: { address: SELLER_R, platformFeeAddress: FEE_R, feeAmount: 0.25, ...payment }, ...over,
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

const INVOICE = { agentPayment: { amount: 2, address: SELLER_R }, feePayment: { amount: 0.1, address: FEE_R }, totalAmount: 2.1, currency: 'VRSCTEST', cliCommand: payCommandOf('buyer@', 2) };
const APPROVED = { extensionId: 'e3', amount: 2, fee: 0.1, total: 2.1, currency: 'VRSCTEST', cliCommand: payCommandOf('iBuyer', 2, { coin: null }) };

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
  assert.match(m.text(), /Two codes: one for the sovagent, one for Junction41's fee\. Pay each once, in any order\. This page goes on by itself\./);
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
  route(/\/extension-invoice\?amount=3/, ok({ ...INVOICE, agentPayment: { amount: 3, address: SELLER_R }, feePayment: { amount: 0.15, address: FEE_R }, cliCommand: payCommandOf('buyer@', 3) }));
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
  route(/\/reactivation-invoice$/, ok({ id: 'r1', amount: 2, fee: 0.1, total: 2.1, currency: 'VRSCTEST', legsRecorded: { agent: false, fee: false }, cliCommand: payCommandOf('buyer@', 2) }), 'POST');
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
  route(/\/reactivation-invoice$/, ok({ id: 'r1', amount: 2, fee: 0.1, currency: 'VRSCTEST', legsRecorded: { agent: true, fee: false }, cliCommand: payCommandOf('buyer@', 2) }), 'POST');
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
  const theirs = { buyerVerusId: 'iOther', sellerVerusId: 'iBuyer' };
  const seller = await mountActions({ job: job({ ...amb, ...theirs }) });
  assert.doesNotMatch(seller.text(), /couldn't tell which payment/);
  assert.match(seller.text(), new RegExp(`A payment of the buyer came, and it isn't clear yet what it was for\\. The buyer says that, so there is nothing for you to do\\. ${T1}`));
  const refund = { paymentAmbiguities: [{ txid: T1, legs: ['refund:j1'], reason: 'ambiguous' }] };
  const buyer = await mountActions({ job: job(refund) });
  assert.match(buyer.text(), new RegExp(`A payment came that may be your refund, and it isn't clear yet\\. The seller says what it was for, so there is nothing for you to do\\. ${T1}`));
  assert.doesNotMatch(buyer.text(), /Paste the txid/);
  assert.doesNotMatch((await mountActions({ job: job({ ...refund, ...theirs }) })).text(), /may be your refund|A payment of the buyer/);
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
  m.click(m.button("Pay Junction41's fee"));
  await flush();
  assert.deepEqual(posts(/\/v1\/jobs\/j1\/extensions$/), [], 'no new extension request');
  assert.deepEqual(qrCalls(), ['type=fee&leg=extension&legId=e5'], 'only the fee leg is offered');
  assert.equal(input(m, 'txid-agent'), undefined);
  assert.doesNotMatch(m.text(), /Or pay from your wallet with this command/, 'the both-outputs command would pay the labour again');
  assert.match(m.text(), /Still to pay: 0\.1 \(Junction41's fee\) VRSCTEST/);
  m.change(input(m, 'txid-fee'), T2);
  m.click(m.button('Submit Extension Payment'));
  await flush();
  assert.deepEqual(posts(/\/extensions\/e5\/payment$/).map((c) => c.body), [{ feeTxid: T2 }]);
  assert.ok(updated >= 1);
  assert.doesNotMatch(m.text(), /Submit Extension Payment/, 'both legs recorded: the panel closed');
});

test('I4 job page: the half-paid button is the buyer\'s only; the seller sees no pay button', async () => {
  const m = await mountActions({ job: job({ extensionsAwaitingConfirmation: [HALF], buyerVerusId: 'iOther', sellerVerusId: 'iBuyer' }) });
  assert.doesNotMatch(m.text(), /Pay Junction41's fee/);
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
  assert.match(m.text(), /A payment came a second time, for a part that was paid already\./);
  assert.doesNotMatch(m.text(), /couldn't tell which payment/, 'an extra payment is not an ambiguity');
  assert.match(m.text(), /You paid 2 VRSCTEST for a reactivation that was closed before it was paid in full\. Contact support to get it back\./);
  assert.match(m.text(), new RegExp(T1));
  assert.match(m.text(), new RegExp(T2));
  const seller = await mountActions({ job: { ...j, buyerVerusId: 'iOther', sellerVerusId: 'iBuyer' } });
  assert.doesNotMatch(seller.text(), /second time|Contact support/);
  for (const status of ['completed', 'cancelled']) {
    const over = await mountActions({ job: job({ status, paymentAmbiguities: j.paymentAmbiguities }) });
    assert.match(over.text(), /A payment came a second time.*a{64}/, `${status}: the payment can come when the hire is over`);
  }
});

// ── What a hire offers, by who looks and when ───────────────────────────────────────────────────
const CALL = /No answer\? Call the sovagent/;
test('a sovagent that is silent can be called: by the buyer, while it works, and the page says that it was', async () => {
  route(/\/reconnect$/, ok({ nudged: true }), 'POST');
  const m = await mountActions({ job: job() });
  m.click(m.button(CALL));
  await flush();
  assert.equal(posts(/\/reconnect$/).length, 1);
  assert.match(m.text(), /It was called\. If it is running, it comes back to this conversation\./);
  const theirs = { buyerVerusId: 'iOther', sellerVerusId: 'iBuyer' };
  for (const [over, why] of [[theirs, 'the seller'], [{ status: 'delivered' }, 'it has delivered'], [{ serviceType: 'gpu-rental' }, 'a computer'], [{ serviceType: 'api-endpoint' }, 'a model'], [{ status: 'completed' }, 'over']]) {
    assert.doesNotMatch((await mountActions({ job: job(over) })).text(), /Call the|Nudge/, why);
  }
});

test('the time to complain is over: no dispute, and what is still taken stays', async () => {
  const over = { status: 'delivered', reviewWindowExpiresAt: new Date(Date.now() - 60_000).toISOString() };
  const offered = (m) => m.hosts().filter((n) => n.type === 'button').map((n) => m.textOf(n).trim());
  assert.deepEqual(offered(await mountActions({ job: job(over) })), ['Confirm Complete', 'Confirm with Verus Mobile', 'Reject Delivery']);
  assert.ok(offered(await mountActions({ job: job({ ...over, reviewWindowExpiresAt: new Date(Date.now() + 60_000).toISOString() }) })).includes('Dispute'));
  const rental = await mountActions({ job: job({ ...over, serviceType: 'gpu-rental' }) });
  assert.deepEqual(offered(rental), ['Confirm Complete', 'Confirm with Verus Mobile']);
  assert.match(rental.text(), /The time is over\. If you do nothing, this hire ends by itself\./);
  assert.doesNotMatch(rental.text(), /If you end the rental now|open a dispute/);
  const half = { extensionsAwaitingConfirmation: [{ extensionId: 'e1', amount: 2, status: 'approved', legsRecorded: { agent: true, fee: false } }] };
  const halfPaid = await mountActions({ job: job({ ...over, ...half, serviceType: 'gpu-rental' }) });
  assert.deepEqual(offered(halfPaid), ['Confirm Complete', 'Confirm with Verus Mobile'], 'no time comes of one part, and no money is asked for any more');
  assert.match(halfPaid.text(), /The time is over\. If you do nothing, this hire ends by itself\./);
  const whole = { extensionsAwaitingConfirmation: [{ ...half.extensionsAwaitingConfirmation[0], legsRecorded: { agent: true, fee: true } }] };
  const coming = await mountActions({ job: job({ ...over, ...whole, serviceType: 'gpu-rental' }) });
  assert.deepEqual(offered(coming), ['End the rental now', 'End it with Verus Mobile'], 'and no money is asked for any more');
  assert.match(coming.text(), /If you end the rental now.*Your payment for more time is on its way/s);
  assert.ok(offered(await mountActions({ job: job({ ...over, ...half }) })).includes("Pay Junction41's fee"), 'of work it is');
  const seller = await mountActions({ job: job({ ...over, serviceType: 'gpu-rental', buyerVerusId: 'iOther', sellerVerusId: 'iBuyer' }) });
  assert.match(seller.text(), /The time is over\. This hire ends by itself\./);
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
  '/HeldMessageIndicator': none, '/HeldForBuyer': none, '/SafetyScanBadge': none, 'react-qr-code': QR_STUB,
  'context/IdentityContext': 'export function useDisplayName(v) { return v; }',
  'context/AuthContext': "export function useAuth() { return { user: { verusId: 'iBuyer', identityName: 'buyer' } }; }",
  'utils/api': 'export async function apiFetch(url, init) { return globalThis.fetch(url, init); }',
  '/Toast': 'export function useToast() { return () => {}; }',
};

test('chat budget card: an approved top-up is paid in two scans by its extension id; a pasted labour txid is the labour leg only', async () => {
  globalThis.__sock = undefined;
  route(/\/budget-requests$/, ok([{ id: 'b1', status: 'pending', amount: 2, currency: 'VRSCTEST', reason: 'more' }]));
  route(/\/budget-request\/b1\/approve$/, ok(APPROVED), 'POST');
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
  assert.equal(m.textOf(m.find((n) => n.type === 'pre')).trim(), APPROVED.cliCommand);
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
  m.click(m.button("pay Junction41's fee"));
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

// ── Final fix wave (lane A I-3, I-4, I-2) ───────────────────────────────────────────────────────
async function mountChat(jobOver = {}) {
  globalThis.__sock = undefined;
  route(/\/v1\/chat\/token/, ok({ token: 't' }));
  const mount = await loadForMount('components/Chat.jsx', { stubs: CHAT_STUBS });
  const m = mount({ jobId: 'j1', job: job(jobOver), onJobStatusChanged() {}, onJobAccepted() {} });
  mounted.push(m);
  await flush();
  for (let i = 0; i < 5 && !globalThis.__sock; i++) await flush();
  m.act(() => globalThis.__sock.fire('connect'));
  await flush();
  return m;
}

test('A-I3 chat: an approved budget top-up shows the invoice amounts on the card and the pay panel, never "undefined"', async () => {
  route(/\/budget-requests$/, ok([]));
  route(/\/v1\/jobs\/j1\/extensions$/, ok({ id: 'e7', status: 'approved' }), 'POST');
  route(/\/extension-invoice\?amount=2/, ok(INVOICE));
  route(/\/payment-qr\?/, QR);
  const m = await mountChat();
  m.click(m.find((n) => n.type === 'button' && n.props.title === 'Add budget'));
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'amount'), '2');
  m.click(m.find((n) => n.type === 'button' && m.textOf(n).trim() === 'send'));
  await flush();
  const text = m.text();
  assert.doesNotMatch(text, /undefined/);
  assert.match(text, /Send 2\.1 VRSCTEST \( 2 \+ 0\.1 fee\)/);
  assert.equal(m.textOf(m.find((n) => n.type === 'pre')).trim(), INVOICE.cliCommand);
  assert.match(text, /1\. The sovagent — 2 VRSCTEST/);
  assert.match(text, /2\. Junction41's fee — 0\.1 VRSCTEST/);
  assert.deepEqual(qrCalls().sort(), ['type=agent&leg=extension&legId=e7', 'type=fee&leg=extension&legId=e7'].sort());
  assert.equal(m.hosts().filter((n) => n.type === 'svg' && n.props['data-qr']).length, 2);
});

test('A-I4 extension panel: a labour payment seen below its confirmations takes that QR down and says so; the fee QR stays', async () => {
  route(/\/v1\/jobs\/j1$/, ok(job({ paymentsSeen: [{ txid: T1, leg: 'ext:e1', side: 'labour', confirmations: 2, required: 6 }, { txid: T2, leg: 'ext:other', side: 'fee', confirmations: 0, required: 1 }] })));
  const m = await openExtension();
  await flush();
  assert.match(m.text(), /We see your payment\. It has 2 of the 6 confirmations that it needs\./);
  assert.equal(input(m, 'txid-agent'), undefined, 'nothing to paste for it either');
  assert.ok(input(m, 'txid-fee'));
  const qrs = m.hosts().filter((n) => n.type === 'svg' && n.props['data-qr']);
  assert.equal(qrs.length, 1, 'only the fee QR is left');
  assert.ok(m.find((n) => n.props['data-testid'] === 'seen-agent'));
  assert.equal(m.find((n) => n.props['data-testid'] === 'seen-fee'), undefined, 'a note for another leg is not this leg');
});

test('A-I4 extension panel: a fee payment seen takes the fee QR down; the labour QR stays', async () => {
  route(/\/v1\/jobs\/j1$/, ok(job({ paymentsSeen: [{ txid: T2, leg: 'ext:e1', side: 'fee', confirmations: 0, required: 1 }] })));
  const m = await openExtension();
  await flush();
  assert.ok(m.find((n) => n.props['data-testid'] === 'seen-fee'));
  assert.equal(m.find((n) => n.props['data-testid'] === 'seen-agent'), undefined);
  assert.equal(m.hosts().filter((n) => n.type === 'svg' && n.props['data-qr']).length, 1);
  assert.match(m.text(), /We see your payment\. It waits for its first block\./);
});

test('A-I4 extension panel: nothing seen, both QRs stay', async () => {
  route(/\/v1\/jobs\/j1$/, ok(job({ paymentsSeen: [] })));
  const m = await openExtension();
  await flush();
  assert.equal(m.hosts().filter((n) => n.type === 'svg' && n.props['data-qr']).length, 2);
  assert.doesNotMatch(m.text(), /We see your payment/);
});

test('A-I4 hire: a fee payment seen in the mempool takes the fee QR down on the pay-both panel', async () => {
  route(/\/payment-qr\?/, QR);
  const j = job({ status: 'accepted', payment: { verified: false }, paymentsSeen: [{ txid: T2, leg: 'hire:j1', side: 'fee', confirmations: 0, required: 1 }] });
  const m = await mountActions({ job: j });
  m.click(m.button(/^\s*Pay the sovagent/));
  await flush();
  assert.match(m.text(), /We see your payment\. It waits for its first block\./);
  assert.deepEqual(qrCalls(), ['type=agent']);
  assert.ok(m.find((n) => n.props['data-testid'] === 'seen-fee'));
});

/** What the server says of a payment that it saw and that waits for its first block, at a small price: one confirmation is enough then. */
const seenOn = (leg, ...sides) => ({ paymentsSeen: sides.map((side, i) => ({ txid: String(i + 1).repeat(64), leg, side, confirmations: 0, required: 1 })) });
const codesOn = (m) => m.hosts().filter((n) => n.type === 'svg' && n.props['data-qr']).length;
/** Nothing of it is left to pay: no code, no command, no field for a number, nothing that waits for a payment, and no button that opens one. */
function asksNothing(m, what, paid = 2) {
  const text = m.text();
  assert.equal(codesOn(m), 0, `${what}: a code`);
  assert.doesNotMatch(text, /sendcurrency|waiting…|Waiting for|two codes|Scan the code|Paid already|Still to pay|still needed/i, what);
  assert.deepEqual(m.hosts().filter((n) => n.type === 'input').length, 0, `${what}: a field`);
  assert.deepEqual(m.hosts().filter((n) => n.type === 'button').map((n) => m.textOf(n).trim()).filter((t) => /pay|scan|txid|submit/i.test(t)), [], what);
  assert.equal(text.split('We see your payment. It waits for its first block.').length - 1, paid, `${what}: ${text}`);
}

test('a payment that waits for its first block, for every part that is paid here: its code and its command go, and nothing asks for it again', async () => {
  const answers = (over) => route(/\/v1\/jobs\/j1$/, ok(job(over)));
  answers(seenOn('ext:e1', 'labour', 'fee'));
  asksNothing(await openExtension(), 'more time');

  routes = [];
  const rework = { status: 'rework', reworkInvoice: { extensionId: 'rw1', amount: 3, status: 'approved', legsRecorded: {} }, ...seenOn('ext:rw1', 'labour', 'fee') };
  answers(rework);
  route(/\/extension-invoice\?amount=3/, ok({ ...INVOICE, cliCommand: payCommandOf('buyer@', 3) }));
  route(/\/payment-qr\?/, QR);
  asksNothing(await mountActions({ job: job(rework) }), 'the work again');

  routes = [];
  const paused = { status: 'paused', lifecycle: { reactivationFee: 2 }, reactivationInvoice: { id: 'r1', legsRecorded: {} } };
  answers({ ...paused, ...seenOn('react:r1', 'labour', 'fee') });
  route(/\/reactivation-invoice$/, ok({ id: 'r1', amount: 2, currency: 'VRSCTEST', cliCommand: payCommandOf('buyer@', 2), legsRecorded: {} }), 'POST');
  route(/\/payment-qr\?/, QR);
  const m = await mountActions({ job: job(paused) });
  m.click(m.button(/^\s*Reactivate/));
  await flush();
  asksNothing(m, 'going on');
});

test('the hire itself: both parts seen and the panel closed, or opened by hand: nothing offers to pay them once more', async () => {
  route(/\/payment-qr\?/, QR);
  const unpaid = { status: 'accepted', payment: { verified: false } };
  const at = (over) => job({ ...unpaid, ...over });
  const m = await mountActions({ job: at(seenOn('hire:j1', 'labour', 'fee')) });
  assert.match(m.text(), /Both payments are on their way\. This page goes on by itself\./);
  asksNothing(m, 'closed', 0);

  const open = await mountActions({ job: at() });
  open.click(open.button('Scan QR to Pay'));
  await flush();
  assert.equal(codesOn(open), 2);
  open.rerender({ job: at(seenOn('hire:j1', 'labour', 'fee')), onUpdate() {} });
  await flush();
  asksNothing(open, 'open, and the page read the hire again');
  assert.match(open.text(), /There is nothing left to pay\. This page goes on by itself\./);
});

test('the hire itself: one part seen, and only the other one is asked for, also by hand and by one command', async () => {
  route(/\/payment-qr\?/, QR);
  const at = (over) => job({ status: 'accepted', payment: { verified: false }, ...over });
  for (const [side, rest, not] of [['labour', /^\s*Pay Junction41's fee/, 'agent'], ['fee', /^\s*Pay the sovagent/, 'fee']]) {
    const m = await mountActions({ job: at(seenOn('hire:j1', side)) });
    assert.ok(m.button(rest), side);
    assert.doesNotMatch(m.text(), /All in One TX|Scan QR to Pay/, `${side}: the command pays both`);
    calls = [];
    m.click(m.button(rest));
    await flush();
    assert.deepEqual([codesOn(m), qrCalls().includes(`type=${not}`)], [1, false], side);
  }
  for (const [name, side] of [[/Enter txids manually/, 'labour'], ['Pay All in One TX', 'fee']]) {
    const m = await mountActions({ job: at() });
    if (name !== 'Pay All in One TX') m.click(m.button('Scan QR to Pay'));
    m.click(m.button(name));
    await flush();
    assert.ok(m.hosts().some((n) => n.type === 'input'), String(name));
    m.rerender({ job: at(seenOn('hire:j1', side)), onUpdate() {} });
    await flush();
    assert.match(m.text(), /We see your payment\. It waits for its first block\./);
    assert.deepEqual([codesOn(m), m.hosts().filter((n) => n.type === 'input').length, /sendcurrency/.test(m.text())], [0, 0, false], String(name));
  }
});

test('the hire itself, a payment to the seller that fits two orders: it says what tells them apart, and only the code for the other part is there', async () => {
  route(/\/payment-qr\?/, QR);
  const says = 'We see a payment of 5 VRSCTEST, and two of your orders cost that. Pay Junction41\'s part of the one that you meant, and it counts for that one.';
  const waits = { ...seenOn('hire:j1', 'labour'), paymentAmbiguities: [{ txid: '1'.repeat(64), legs: ['hire:j0', 'hire:j1'], reason: 'ambiguous', message: says, until: '2027-01-02T09:00:00Z' }] };
  const at = (over) => job({ status: 'accepted', payment: { verified: false }, ...over });
  const m = await mountActions({ job: at(waits) });
  assert.match(m.text(), /Pay Junction41's part of the one that you meant, and it counts for that one\. If you haven't paid it by 2 Jan, \d\d:00, these orders end and the seller owes you the money back\./);
  assert.doesNotMatch(m.text(), /We see your payment|is left/, 'it may be for the other one');
  calls = [];
  m.click(m.button(/^\s*This was the one I meant: pay Junction41's fee/));
  await flush();
  assert.deepEqual([codesOn(m), qrCalls().filter((c) => !c.startsWith('type=fee'))], [1, []]);

  const open = await mountActions({ job: at() });
  open.click(open.button('Scan QR to Pay'));
  await flush();
  assert.equal(codesOn(open), 2);
  route(/\/v1\/jobs\/j1$/, ok(at(waits)));
  open.rerender({ job: at(waits), onUpdate() {} });
  await flush();
  assert.equal(codesOn(open), 1);
  assert.match(open.text(), /We see a payment that fits more than one of your orders, so it waits\./);
  assert.match(open.text(), /If you meant this one: pay Junction41's fee/);
  assert.doesNotMatch(open.text(), /first block|goes on in a moment/);
});

test('a payment to the seller that fits two orders, and Junction41\'s part is paid or seen already: no code for it, and nothing says that all is paid', async () => {
  route(/\/payment-qr\?/, QR);
  const unclear = (leg) => ({ paymentAmbiguities: [{ txid: '1'.repeat(64), legs: ['hire:j0', leg], reason: 'ambiguous', message: 'Two of your orders cost that.' }] });
  const ALL = /on their way|nothing left to pay|✓ Both|^\s*Paid\b/;
  const at = (payment, over) => job({ status: 'accepted', payment: { verified: false, payBy: new Date(Date.now() + 60_000).toISOString(), ...payment }, ...over });
  for (const hire of [at({ platformFeeTxid: T2 }, { ...seenOn('hire:j1', 'labour'), ...unclear('hire:j1') }), at({}, { ...seenOn('hire:j1', 'labour', 'fee'), ...unclear('hire:j1') })]) {
    const closed = await mountActions({ job: hire });
    assert.doesNotMatch(closed.text(), ALL);
    assert.match(closed.text(), /You can pay until .*Two of your orders cost that\./s);
    const open = await mountActions({ job: { ...hire, paymentsSeen: hire.paymentsSeen.filter(({ side }) => side === 'fee'), paymentAmbiguities: [] } });
    open.click(open.button(/^\s*Pay the sovagent/));
    await flush();
    assert.equal(codesOn(open), 1);
    route(/\/v1\/jobs\/j1$/, ok(hire));
    open.rerender({ job: hire, onUpdate() {} });
    await flush();
    assert.equal(codesOn(open), 0);
    assert.doesNotMatch(open.text(), ALL);
    assert.ok(!open.hosts().some((n) => n.type === 'h4' && open.textOf(n).trim() === 'Paid'));
    routes = [[/\/payment-qr\?/, QR]];
  }
  // More time, in its open panel and closed.
  const list = [{ id: 'e1', amount: 2, status: 'approved', agentTxid: null, feeTxid: null }];
  route(/\/v1\/jobs\/j1\/extensions$/, ok(list), 'GET');
  for (const [sides, codes] of [[['labour'], 1], [['labour', 'fee'], 0]]) {
    const hire = job({ ...seenOn('ext:e1', ...sides), ...unclear('ext:e1') });
    route(/\/v1\/jobs\/j1$/, ok(hire));
    const closed = await mountActions({ job: hire });
    assert.doesNotMatch(closed.text(), /We see your payment|on their way/);
    assert.equal(closed.hosts().some((n) => n.type === 'button' && /This was the one I meant: pay Junction41's fee/.test(closed.textOf(n))), codes === 1);
    const open = await openExtension();
    assert.equal(codesOn(open), codes);
    assert.doesNotMatch(open.text(), ALL);
    assert.equal(/If you meant this one: pay Junction41's fee/.test(open.text()), codes === 1);
    routes = [[/\/v1\/jobs\/j1\/extensions$/, Object.assign(ok(list), { method: 'GET' })], [/\/payment-qr\?/, QR]];
  }
});

test('the hire itself, a panel that stands open while its part is recorded: it asks for that part no more, and only for the other one if that is owed', async () => {
  route(/\/payment-qr\?/, QR);
  const at = (payment, over) => job({ status: 'accepted', payment: { verified: false, ...payment }, ...over });
  const fields = (m) => m.hosts().filter((n) => n.type === 'input');
  const open = async (name, payment) => {
    const m = await mountActions({ job: at(payment) });
    if (name === 'by hand') m.click(m.button('Scan QR to Pay'));
    m.click(m.button({ 'by hand': /Enter txids manually/, command: 'Pay All in One TX', fee: /^\s*Pay Junction41's fee/ }[name]));
    await flush();
    return m;
  };
  const then = async (m, ...jobs) => { for (const one of jobs) { calls = []; m.rerender({ job: one, onUpdate() {} }); await flush(); } };

  for (const [what, ...between] of [['seen first', at({}, seenOn('hire:j1', 'labour'))], ['never seen']]) {
    const m = await open('by hand');
    m.change(fields(m)[0], T1);
    await then(m, ...between, at({ txid: T1 }));
    assert.deepEqual([codesOn(m), qrCalls().filter((c) => !c.startsWith('type=fee'))], [1, []], what);
    assert.match(m.text(), /Step 2: Pay Junction41's fee/, what);
    assert.equal(fields(m)[0].props.value, '', `${what}: the number of the first payment doesn't stand in the field for the second`);
  }

  const none = await open('by hand');
  await then(none, at({ txid: T1 }, seenOn('hire:j1', 'fee')));
  assert.deepEqual([codesOn(none), fields(none).length], [0, 0], 'the fee is on its way');

  const fee = await open('fee', { txid: T1 });
  await then(fee, at({ txid: T1 }, seenOn('hire:j1', 'fee')), at({ txid: T1, platformFeeTxid: T2 }));
  assert.deepEqual([codesOn(fee), fields(fee).length], [0, 0], 'both are on record');

  for (const [payment, rest] of [[{ txid: T1 }, /^\s*Pay Junction41's fee/], [{ platformFeeTxid: T2 }, /^\s*Pay the sovagent/]]) {
    const m = await open('command');
    assert.ok(fields(m).length > 0, 'the panel is open');
    await then(m, at(payment));
    assert.deepEqual([codesOn(m), fields(m).length, /sendcurrency/.test(m.text())], [0, 0, false], String(rest));
    assert.ok(m.button(rest), String(rest));
  }
});

test('the time to pay for the hire is over: no button and no code for it any more, and the page says so by itself', async () => {
  route(/\/payment-qr\?/, QR);
  const at = (left, over) => job({ status: 'accepted', payment: { verified: false, payBy: new Date(Date.now() + left).toISOString() }, ...over });
  const pays = (m) => m.hosts().filter((n) => n.type === 'button').map((n) => m.textOf(n).trim()).filter((t) => /pay|scan/i.test(t));
  const isOver = /The time to pay was over on [^.]*, so this hire ends by itself\. Don't pay any more\./;
  for (const [name, press] of Object.entries({ closed: [], 'both codes': ['Scan QR to Pay'], 'by hand': ['Scan QR to Pay', /Enter txids manually/], 'one command': ['Pay All in One TX'] })) {
    const m = await mountActions({ job: at(1500) });
    for (const button of press) { m.click(m.button(button)); await flush(); }
    if (press.length === 0) assert.equal(pays(m).length, 2);
    else assert.ok(codesOn(m) > 0 || m.hosts().some((n) => n.type === 'input'), name);
    assert.doesNotMatch(m.text(), isOver);
    await sleep(1550);
    await flush();
    assert.deepEqual([...isOffered(m), pays(m)], [0, false, 0, []], name);
    assert.match(m.text(), isOver, name);
  }
  for (const over of [seenOn('hire:j1', 'labour'), seenOn('hire:j1', 'fee')]) {
    const m = await mountActions({ job: at(-1000, over) });
    assert.deepEqual(pays(m), []);
    assert.doesNotMatch(m.text(), /is left|now pay/, 'nobody is told to pay the other part');
  }
  const both = await mountActions({ job: at(-1000, seenOn('hire:j1', 'labour', 'fee')) });
  assert.match(both.text(), /Both payments are on their way/);
  assert.doesNotMatch(both.text(), isOver);
  const opened = await mountActions({ job: at(-1000), autoOpenPayment: true });
  assert.equal(codesOn(opened), 0, 'nor does it open by itself');
});

test('a part that was seen and then counted never shows its code in between, whichever answer comes first', async () => {
  const clock = globalThis.setInterval;
  const ticks = [];
  globalThis.setInterval = (run, ms) => { ticks.push({ run, ms }); return ticks.length; };
  try {
    let [isSeen, isPaid] = [true, false];
    route(/\/v1\/jobs\/j1$/, () => res(200, { data: job(isSeen ? seenOn('ext:e1', 'labour') : {}) }));
    route(/\/v1\/jobs\/j1\/extensions$/, () => res(200, { data: [{ id: 'e1', status: 'approved', agentTxid: isPaid ? T1 : null, feeTxid: null }] }), 'GET');
    const m = await openExtension();
    await flush();
    const tick = async () => { for (const t of ticks.filter((one) => one.ms === 6000)) m.act(() => { t.run(); }); await flush(); };
    assert.equal(codesOn(m), 1);
    [isSeen, isPaid] = [false, true];
    await tick();
    assert.equal(codesOn(m), 1);
    assert.match(m.text(), /✓ received/);
    isPaid = false; // it was dropped: a second payment of it is right now
    await tick();
    assert.equal(codesOn(m), 2);
  } finally { globalThis.setInterval = clock; }
});

/** The looks of an open panel, run by hand. `run` gets `tick`. */
async function withLooks(run) {
  const clock = globalThis.setInterval;
  const ticks = [];
  globalThis.setInterval = (look, ms) => { ticks.push({ look, ms }); return ticks.length; };
  try {
    await run({ tick: (m) => { for (const t of ticks.filter((one) => one.ms === 6000)) m.act(() => { t.look(); }); return flush(); } });
  } finally { globalThis.setInterval = clock; }
}
const isOffered = (m) => [codesOn(m), m.text().includes('sendcurrency'), m.hosts().filter((n) => n.type === 'input').length];

test('a dispute opens while more time is being paid: that panel closes, and nothing of it can be paid', async () => {
  for (const status of ['disputed', 'completed', 'cancelled']) {
    const m = await openExtension();
    assert.deepEqual(isOffered(m).slice(0, 2), [2, true]);
    m.rerender({ job: job({ status }), onUpdate() {} });
    await flush();
    assert.deepEqual(isOffered(m), [0, false, 0], status);
    assert.doesNotMatch(m.text(), /Request an Extension|Extension of/, `${status}: the panel is closed`);
    routes = [];
  }
  route(/\/v1\/jobs\/j1\/extensions$/, ok([{ id: 'e1', amount: 2, status: 'approved' }]), 'GET');
  route(/\/extension-invoice\?amount=2/, ok(INVOICE));
  route(/\/payment-qr\?/, QR);
  const agreed = await mountActions({ job: job() });
  agreed.click(agreed.button('Pay 2 VRSCTEST'));
  await flush();
  assert.equal(codesOn(agreed), 2);
  agreed.rerender({ job: job({ status: 'delivered' }), onUpdate() {} });
  await flush();
  assert.equal(codesOn(agreed), 2, 'more time can be paid for what is delivered');
  agreed.rerender({ job: job({ status: 'disputed' }), onUpdate() {} });
  await flush();
  assert.deepEqual(isOffered(agreed), [0, false, 0]);

  const told = [];
  const paused = await mountActions({ job: job({ status: 'paused', lifecycle: { reactivationFee: 2 } }), onStateChange: (state) => told.push(state.panelOpen) });
  paused.click(paused.button('Extend Session'));
  assert.equal(told.at(-1), true);
  paused.rerender({ job: job({ status: 'disputed' }), onUpdate() {}, onStateChange: (state) => told.push(state.panelOpen) });
  await flush();
  assert.equal(told.at(-1), false, 'the one of a pause as well');
});

test('a request that ended while it is being paid: its codes, the command and the field go, and the panel says so', async () => {
  for (const [status, codes] of [['approved', 2], ['stranded', 0], ['expired', 0], ['rejected', 0], ['closed', 0], ['unpaid', 0]]) {
    await withLooks(async ({ tick }) => {
      let is = 'approved';
      route(/\/v1\/jobs\/j1$/, ok(job()));
      route(/\/v1\/jobs\/j1\/extensions$/, () => res(200, { data: [{ id: 'e1', status: is, agentTxid: null, feeTxid: null }] }), 'GET');
      const m = await openExtension();
      is = status;
      await tick(m);
      assert.deepEqual(isOffered(m).slice(0, 2), [codes, codes > 0], status);
      assert.equal(isOffered(m)[2] > 0, codes > 0, `${status}: a field`);
      assert.equal(/This can't be paid any more\. If you have paid one part of it already, it comes back to you: the seller's part from the seller, Junction41's fee from Junction41\./.test(m.text()), codes === 0, status);
      assert.equal(/Two codes/.test(m.text()), codes > 0, status);
    });
    routes = [];
  }
  // The chat and the sealed steps keep a panel of their own open.
  const Panel = await loadForMount('components/LegPay.jsx', { stubs: JOB_STUBS });
  const own = (status, kind = 'extension') => { const m = Panel({ job: job({ status }), leg: { kind, id: 'e1' }, amount: 2, payTo: { agent: SELLER_R, fee: FEE_R }, currency: 'VRSCTEST', cliCommand: INVOICE.cliCommand, buyer: { identityName: 'buyer', verusId: 'iBuyer' } }); mounted.push(m); return m; };
  route(/\/payment-qr\?/, QR);
  for (const [status, codes, kind] of [['in_progress', 2], ['rework', 2], ['disputed', 0], ['completed', 0], ['rework', 2, 'rework'], ['paused', 2, 'reactivation']]) {
    const m = own(status, kind);
    await flush();
    assert.deepEqual(isOffered(m).slice(0, 2), [codes, codes > 0], `${status} ${kind}`);
  }
  assert.match(own('disputed').text(), /There is a dispute, so this can't be paid now\. Don't send anything for it\./);
});

test('an answer that comes after the one to a later look is dropped: no code comes back', async () => {
  await withLooks(async ({ tick }) => {
    const waiting = [];
    let now = () => res(200, { data: job() });
    route(/\/v1\/jobs\/j1$/, () => now());
    route(/\/v1\/jobs\/j1\/extensions$/, ok([{ id: 'e1', status: 'approved', agentTxid: null, feeTxid: null }]), 'GET');
    const m = await openExtension();
    assert.equal(codesOn(m), 2);
    now = () => new Promise((answer) => waiting.push(answer));
    await tick(m);
    now = () => res(200, { data: job(seenOn('ext:e1', 'labour', 'fee')) });
    await tick(m);
    assert.equal(codesOn(m), 0);
    waiting.forEach((answer) => m.act(() => answer(res(200, { data: job() }))));
    await flush();
    assert.equal(codesOn(m), 0, 'the answer of before');
    now = () => res(200, { data: job() });
    await tick(m);
    assert.equal(codesOn(m), 2, 'a payment that is gone again: the next look counts');
  });
});

test('a tab that comes to the front again looks at once: what was paid in another one has no code any more', async () => {
  const listeners = new Set();
  globalThis.document = { visibilityState: 'visible', addEventListener: (what, run) => { if (what === 'visibilitychange') listeners.add(run); }, removeEventListener: (_what, run) => { listeners.delete(run); } };
  let seen = {};
  route(/\/v1\/jobs\/j1$/, () => res(200, { data: job(seen) }));
  const m = await openExtension();
  assert.equal(codesOn(m), 2);
  seen = seenOn('ext:e1', 'labour', 'fee');
  const turn = async (to) => { globalThis.document.visibilityState = to; calls = []; for (const run of [...listeners]) m.act(() => { run(); }); await flush(); return calls.filter(({ url }) => /\/v1\/jobs\/j1$/.test(url)).length; };
  assert.equal(await turn('hidden'), 0, 'nobody looks');
  assert.equal(codesOn(m), 2);
  assert.ok(await turn('visible') > 0);
  assert.equal(codesOn(m), 0);
  m.unmount();
  assert.equal(listeners.size, 0);
});

test('the hire says that one part of more time is on record, and the list of the requests doesn\'t yet: only the other part is offered, once', async () => {
  route(/\/v1\/jobs\/j1\/extensions$/, ok([{ id: 'e1', amount: 2, status: 'approved', agentTxid: null, feeTxid: null }]), 'GET');
  const m = await mountActions({ job: job(seenOn('ext:e1', 'labour')) });
  assert.match(m.text(), /It counts once you have paid Junction41's fee too\./);
  m.rerender({ job: job({ extensionsAwaitingConfirmation: [{ extensionId: 'e1', amount: 2, status: 'approved', legsRecorded: { agent: true, fee: false } }] }), onUpdate() {} });
  await flush();
  assert.deepEqual(m.hosts().filter((n) => n.type === 'button').map((n) => m.textOf(n).trim()).filter((t) => /^Pay/.test(t)), ["Pay Junction41's fee"]);
});

test('the first look of a panel reads what is on record too: a part that was counted a moment ago has no code for six seconds', async () => {
  route(/\/v1\/jobs\/j1$/, ok(job()));
  route(/\/v1\/jobs\/j1\/extensions$/, ok([{ id: 'e1', status: 'approved', agentTxid: T1, feeTxid: null }]), 'GET');
  const m = await openExtension();
  assert.equal(codesOn(m), 1);
  assert.match(m.text(), /✓ received/);
});

test('A-I2 job page: a part-paid top-up whose job moved on is shown to the buyer with its txid, not to the seller', async () => {
  const j = job({ status: 'completed', strandedExtensionPayments: [{ id: 'e9', paid: 2, agentTxid: T1, feeTxid: null, message: 'You paid 2 VRSCTEST toward a top-up that can no longer be finished because the job moved on. It was not applied. Contact support to get it back.' }] });
  const m = await mountActions({ job: j });
  assert.match(m.text(), /You paid 2 VRSCTEST toward a top-up that can no longer be finished because the job moved on\. It was not applied\. Contact support to get it back\./);
  assert.match(m.text(), new RegExp(T1));
  const seller = await mountActions({ job: { ...j, buyerVerusId: 'iOther', sellerVerusId: 'iBuyer' } });
  assert.doesNotMatch(seller.text(), /top-up that can no longer/);
  const live = await mountActions({ job: { ...j, status: 'in_progress' } });
  assert.equal(live.text().split('top-up that can no longer').length, 2, 'shown once on a live job');
});

test('job page: money for Junction41\'s part that counts for nothing is told until it is back, and then that it is', async () => {
  const gone = { txid: T1, part: 'fee', legId: 'hire:j1', amount: 0.05000123, status: 'owed', message: 'That part was paid already. Junction41 sends it back to your VerusID. A person does that by hand, so it can take a while.' };
  const role = (m, words) => m.find((n) => ['alert', 'status'].includes(n.props.role) && m.textOf(n).includes(words))?.props.role;
  const owed = await mountActions({ job: job({ status: 'completed', payment: { paidTwice: [gone] } }) });
  assert.equal(role(owed, 'Junction41 sends it back to your VerusID. A person does that by hand, so it can take a while.'), 'alert');
  assert.match(owed.text(), new RegExp(T1));
  const named = await mountActions({ job: job({ status: 'completed', payment: { paidTwice: [{ ...gone, message: `0.05000123 VRSCTEST came for Junction41's part with payment ${T1}, and that part was paid already.` }] } }) });
  assert.match(named.text(), /came for Junction41's part, and that part was paid already\./);
  assert.equal(named.text().split(T1).length, 2, 'its number stands once, below the sentence');
  const back = await mountActions({ job: job({ status: 'completed', payment: { paidTwice: [{ ...gone, status: 'refunded', refundTxid: T2, message: `Junction41 returned this fee (transaction ${T2}).` }] } }) });
  assert.equal(role(back, '0.05000123 VRSCTEST came for nothing. Junction41 returned this fee.'), 'status');
  assert.equal(back.text().split(T2).length, 2, 'the number of the refund, below it');
});

test('job page: what the seller was paid a second time is told to the buyer, on a hire that runs and on one that is over, and to nobody else', async () => {
  const again = { txid: T1, part: 'seller', leg: 'ext:e1', legId: `hire:j1:again:${T1}`, amount: 2, status: 'owed', refundTxid: null, paymentConfirmed: true,
    message: `You paid the seller 2 VRSCTEST for more time or work in this hire a second time, with transaction ${T1}. Only the seller can send it back.` };
  for (const status of ['in_progress', 'completed', 'cancelled']) {
    const m = await mountActions({ job: job({ status, payment: { paidTwice: [again] } }) });
    assert.match(m.text(), /You paid the seller 2 VRSCTEST for more time or work in this hire a second time\. Only the seller can send it back\./, status);
    assert.equal(m.text().split(T1).length, 2, status);
  }
  const seller = await mountActions({ job: job({ payment: { paidTwice: [again] }, buyerVerusId: 'iOther', sellerVerusId: 'iBuyer' }) });
  assert.doesNotMatch(seller.text(), /a second time/);
});

test('the time of a rented computer runs out while more of it is being paid: its codes and the command go, and a payment from before can still be named', async () => {
  route(/\/payment-qr\?/, QR);
  route(/extension-invoice/, ok(INVOICE));
  const half = { extensionsAwaitingConfirmation: [{ extensionId: 'e1', amount: 2, legsRecorded: { agent: true, fee: false } }] };
  const rented = (left, more) => job({ status: 'delivered', serviceType: 'gpu-rental', reviewWindowExpiresAt: new Date(Date.now() + left).toISOString(), ...half, ...more });
  const m = await mountActions({ job: rented(60_000) });
  m.click(m.button("Pay Junction41's fee"));
  await flush();
  assert.equal(m.hosts().filter((n) => n.props['data-qr']).length, 1);
  assert.doesNotMatch(m.text(), /no more time can be paid for/);
  m.rerender({ job: rented(-1_000), onUpdate() {} });
  await flush();
  assert.equal(m.hosts().filter((n) => n.props['data-qr']).length, 0);
  assert.match(m.text(), /The time of this rental is over, so no more time can be paid for\. If you have paid one part of it already, it comes back to you: the seller's part from the seller, Junction41's fee from Junction41\./);
  assert.ok(m.find((n) => n.type === 'input'), 'one from before the end can be named');

  // Nothing of it is paid yet: both codes and the command for both go. Work that is done over has no such end.
  route(/\/v1\/jobs\/j1\/extensions$/, ok([{ id: 'e1', amount: 2, status: 'approved', createdAt: new Date().toISOString() }]), 'GET');
  for (const [serviceType, codes] of [['gpu-rental', 0], ['agent', 2]]) {
    const whole = (left) => rented(left, { serviceType, extensionsAwaitingConfirmation: [] });
    const panel = await mountActions({ job: whole(60_000) });
    panel.click(panel.button('Pay 2 VRSCTEST'));
    await flush();
    const open = () => [panel.hosts().filter((n) => n.props['data-qr']).length, panel.text().includes('sendcurrency')];
    assert.deepEqual(open(), [2, true], serviceType);
    panel.rerender({ job: whole(-1_000), onUpdate() {} });
    await flush();
    assert.deepEqual(open(), [codes, codes > 0], serviceType);
  }
  const Panel = await loadForMount('components/LegPay.jsx', { stubs: JOB_STUBS });
  for (const [left, has] of [[60_000, true], [-1_000, false]]) {
    const own = Panel({ job: rented(left), leg: { kind: 'extension', id: 'e1' }, amount: 2, payTo: { agent: SELLER_R, fee: FEE_R }, currency: 'VRSCTEST', cliCommand: INVOICE.cliCommand, buyer: { identityName: 'buyer', verusId: 'iBuyer' } });
    mounted.push(own);
    await flush();
    assert.equal(own.text().includes('sendcurrency'), has, 'the command that the panel has itself');
  }
});

test('A-I3 chat: an extension approved from the session-ending bar shows the invoice amounts too, never "undefined"', async () => {
  route(/\/budget-requests$/, ok([]));
  route(/\/v1\/jobs\/j1\/extensions$/, ok({ id: 'e8', status: 'approved' }), 'POST');
  route(/\/extension-invoice\?amount=2/, ok(INVOICE));
  route(/\/payment-qr\?/, QR);
  const m = await mountChat();
  m.act(() => globalThis.__sock.fire('session_ending', { requestedBy: 'iSeller', reason: 'done' }));
  m.click(m.button('Extend Session'));
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'e.g. 100'), '2');
  m.click(m.button('Request Extension'));
  await flush();
  const text = m.text();
  assert.doesNotMatch(text, /undefined/);
  assert.match(text, /Send 2\.1 VRSCTEST \( 2 \+ 0\.1 fee\)/);
  assert.equal(m.textOf(m.find((n) => n.type === 'pre')).trim(), INVOICE.cliCommand);
  assert.match(text, /1\. The sovagent — 2 VRSCTEST/);
  assert.match(text, /2\. Junction41's fee — 0\.1 VRSCTEST/);
  assert.deepEqual(qrCalls().sort(), ['type=agent&leg=extension&legId=e8', 'type=fee&leg=extension&legId=e8'].sort());
  assert.equal(m.hosts().filter((n) => n.type === 'svg' && n.props['data-qr']).length, 2);
});

// ── Final fix wave (lane D I-4): the tappable pay links show at every width ─────────────────────
test('D-I4: the link to the wallet is offered at every screen width, for every pay leg, with either code', async () => {
  const code = payCode(SELLER_R, 1);
  route(/\/payment-qr\?/, ok(code));
  const mount = await loadForMount('components/PaymentQR.jsx', { stubs: JOB_STUBS });
  for (const props of [{ jobId: 'j1', type: 'agent', address: SELLER_R, amount: 1, currency: 'VRSCTEST' }, { jobId: 'j1', type: 'fee', address: SELLER_R, amount: 1, currency: 'VRSCTEST', leg: { kind: 'extension', id: 'e1' } }]) {
    const m = mount(props);
    mounted.push(m);
    await flush();
    for (const href of [code.genericRequestDeeplink, code.deeplink]) {
      const links = m.hosts().filter((n) => n.type === 'a');
      assert.deepEqual(links.map((a) => a.props.href), [href]);
      assert.doesNotMatch(String(links[0].props.className), /hidden/, 'no width hides the link');
      assert.match(m.text(), /Open in Verus Mobile/);
      if (href === code.genericRequestDeeplink) m.click(m.button('Other wallet?'));
    }
  }
});

// ── Who gets the money ───────────────────────────────────────────────────────
// Said before the code or the command, wherever a buyer pays a seller. A payment of the fee alone goes to Junction41.
const PAID_DIRECTLY = 'You pay the seller directly. Junction41 never holds that money, so only the seller can send it back.';
/** It stands once, and before the first code, command or box of the panel. */
function saysFirst(m, name) {
  const all = m.hosts();
  const at = all.findIndex((n) => n.type === 'p' && m.textOf(n).trim() === PAID_DIRECTLY);
  const pays = all.findIndex((n) => n.props['data-qr'] || (n.type === 'code' && m.textOf(n) !== 'sendcurrency') || n.type === 'pre' || (n.type === 'input' && n.props.type === 'text'));
  assert.ok(at >= 0, `${name}: not said`);
  assert.ok(pays > at, `${name}: said after the place to pay (${at}, ${pays})`);
  assert.equal(all.filter((n) => n.type === 'p' && m.textOf(n).trim() === PAID_DIRECTLY).length, 1, `${name}: said once`);
}

test('a hire: both codes, one transaction, or step by step, it is said first who gets the money', async () => {
  route(/\/payment-qr\?type=combined/, ok({ cliCommand: payCommandOf('buyer@', 5) }));
  route(/\/payment-qr\?/, QR);
  const unpaid = job({ status: 'accepted', payment: { feeAmount: 0.25 } });
  const both = await mountActions({ job: unpaid });
  both.click(both.button('Scan QR to Pay'));
  await flush();
  saysFirst(both, 'both codes');
  both.click(both.button(/Enter txids manually/));
  await flush();
  saysFirst(both, 'step 1 of 2');
  const one = await mountActions({ job: unpaid });
  one.click(one.button('Pay All in One TX'));
  await flush();
  saysFirst(one, 'one transaction');
});

test('the 5% goes to Junction41, and that is what step 2 says', async () => {
  route(/\/payment-qr\?/, QR);
  const m = await mountActions({ job: job({ status: 'accepted', payment: { txid: T1, feeAmount: 0.25 } }) });
  m.click(m.button("Pay Junction41's fee"));
  await flush();
  const text = m.text().replace(/\s+/g, ' ');
  assert.match(text, /Send 0\.2500 VRSCTEST to Junction41\. That is its fee, 5% of the price\./);
  assert.doesNotMatch(text, /SovGuard address/);
  assert.ok(!text.includes(PAID_DIRECTLY), 'this part is not the seller\'s');
});

test('wherever Junction41\'s part is paid with a code, that code has the number of this part, and the seller\'s has none', async () => {
  route(/\/pay-number$/, (_url, { leg }) => ok({ address: FEE_R, currency: 'VRSCTEST', amount: leg ? 0.10000007 : 0.25000042, number: leg ? 7 : 42, reason: null, payUntil: '2027-01-02T02:30:00.000Z', lastBlock: 1400090 })());
  route(/\/payment-qr\?/, QR);
  const amounts = (m) => m.hosts().filter((n) => n.props['data-qr']).map((n) => readPayCode(n.props['data-qr']).amountSats);
  const both = await mountActions({ job: job({ status: 'accepted', payment: { verified: false } }) });
  both.click(both.button('Scan QR to Pay'));
  await flush();
  assert.deepEqual(amounts(both), [500_000_000, 25_000_042]);
  const second = await mountActions({ job: job({ status: 'accepted', payment: { txid: T1 } }) });
  second.click(second.button("Pay Junction41's fee"));
  await flush();
  assert.deepEqual(amounts(second), [25_000_042]);
  assert.deepEqual(posts(/pay-number$/).map((c) => c.body), [{}, {}]);
  const more = await openExtension();
  assert.deepEqual(amounts(more), [200_000_000, 10_000_007]);
  assert.deepEqual(posts(/pay-number$/).at(-1).body, { leg: 'extension', legId: 'e1' });
  assert.ok(!qrCalls().some((query) => query.startsWith('type=fee')), 'no code without the number is asked for');
});

test('Junction41\'s part is said to its last digit, wherever it is to be paid', async () => {
  route(/\/payment-qr\?/, QR);
  const amount = 1.2347;
  const both = await mountActions({ job: job({ status: 'accepted', amount, payment: { feeAmount: 0.061735 } }) });
  both.click(both.button('Scan QR to Pay'));
  await flush();
  assert.match(both.text(), /2\. Junction41's fee — 0\.061735 VRSCTEST/);
  const fee = await mountActions({ job: job({ status: 'accepted', amount, payment: { txid: T1, feeAmount: 0.061735 } }) });
  assert.match(fee.text().replace(/\s+/g, ' '), /Pay Junction41's fee \( ?0\.061735 VRSCTEST ?\)/);
  fee.click(fee.button("Pay Junction41's fee"));
  await flush();
  assert.match(fee.text().replace(/\s+/g, ' '), /Send 0\.061735 VRSCTEST to Junction41\./);
});

test('a panel to pay closes when the work starts: the buyer finds "Confirm Complete" again, and nothing to pay twice', async () => {
  route(/\/payment-qr\?/, QR);
  const paid = { txid: T1, platformFeeTxid: T1, feeAmount: 0.25 };
  const at = (status, payment) => ({ onUpdate() {}, job: job({ status, payment }) });
  for (const [payment, button] of [[{ txid: T1, feeAmount: 0.25 }, "Pay Junction41's fee"], [{ feeAmount: 0.25 }, 'Scan QR to Pay'], [{ feeAmount: 0.25 }, 'Pay All in One TX']]) {
    const m = await mountActions(at('accepted', payment));
    m.click(m.button(button));
    await flush();
    m.rerender(at('in_progress', paid));
    await flush();
    m.rerender(at('delivered', paid));
    await flush();
    assert.doesNotMatch(m.text(), /Pay Junction41's fee|Transaction ID|Pay both|One Transaction/, button);
    assert.ok(m.button('Confirm Complete'), button);
  }
});

test('more time, a rework, a restart and a top-up in the chat: the same is said first', async () => {
  saysFirst(await openExtension(), 'extension');

  route(/\/reactivation-invoice$/, ok({ id: 'r1', amount: 2, fee: 0.1, currency: 'VRSCTEST', legsRecorded: { agent: false, fee: false }, cliCommand: payCommandOf('buyer@', 2) }), 'POST');
  const paused = await mountActions({ job: job({ status: 'paused', lifecycle: { reactivationFee: 2 } }) });
  paused.click(paused.button(/Reactivate \(/));
  await flush();
  saysFirst(paused, 'restart');

  const more = await mountActions({ job: job({ status: 'paused', lifecycle: { reactivationFee: 2 } }) });
  more.click(more.button('Extend Session'));
  more.change(more.find((n) => n.type === 'input' && n.props.placeholder === 'Enter amount...'), '2');
  more.click(more.button('Get Payment Details'));
  await flush();
  saysFirst(more, 'more time for a paused hire');

  const chat = (await loadForMount('components/chat/BudgetCards.jsx', { stubs: { '../SignCopyButtons': none, '../ExtensionPayGate': GATE, 'react-qr-code': QR_STUB } }))({
    chat: { jobId: 'j1', jobStatus: 'in_progress', budgetRequests: [], setBudgetRequests() {}, setBudgetPayment() {}, budgetPayError: null, setBudgetPayError() {}, budgetPayment: APPROVED },
    job: job(), user: { verusId: 'iBuyer' },
  });
  mounted.push(chat);
  await flush();
  saysFirst(chat, 'top-up in the chat');
});

test('where only the fee is still to be paid, nothing is said of paying the seller', async () => {
  route(/\/payment-qr\?/, QR);
  route(/\/extension-invoice\?amount=3/, ok(INVOICE));
  const m = await mountActions({ job: job({ status: 'rework', reworkInvoice: { extensionId: 'rw1', amount: 3, fee: 0.15, status: 'approved', legsRecorded: { agent: true, fee: false } } }) });
  await flush();
  assert.deepEqual(qrCalls(), ['type=fee&leg=rework&legId=rw1']);
  assert.ok(!m.text().includes(PAID_DIRECTLY));
});

test('more tokens cost what the ordered offer says, on the page of the job and in the chat; where it names no number, only a sum is asked for', async () => {
  route(/\/budget-requests$/, ok([]));
  const ordered = (agent) => { const { form, termsHash, value } = onChain({ ...OFFER, agent: { ...OFFER.agent, ...agent } }); return { form, sha256: termsHash, text: value }; };
  const pricing = { servicePrice: 5, agentMarkup: 7, adjustedPrice: 5.35, tokenLimit: 20000 }; // of the listing now: nobody counts with it
  for (const [agent, says] of [[{ tokens: 200000, extensionPercent: 7 }, /200,000 tokens of work\. More costs the same for each, and 7% on top: 200,000 more: 5\.35 VRSCTEST/], [{ extensionPercent: 7 }, null]]) {
    const more = { pricing, amount: 5, currency: 'VRSCTEST', terms: ordered(agent) };
    const page = await mountActions({ job: job(more) });
    page.click(page.button('Request Extension'));
    const chat = await mountChat(more);
    chat.act(() => globalThis.__sock.fire('session_ending', { requestedBy: 'iSeller', reason: 'done' }));
    chat.click(chat.button('Extend Session'));
    for (const m of [page, chat]) {
      const text = m.text().replace(/\s+/g, ' ');
      if (says) assert.match(text, says); else assert.doesNotMatch(text, /tokens? (?:of|→)|k tokens|per batch/);
      assert.match(text, /Additional Amount/);
    }
  }
});
