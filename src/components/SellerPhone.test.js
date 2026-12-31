// Follow-up Task 11b: the seller's actions from Verus Mobile — register a sovagent (S1), accept a job (S6), deliver
// (S7), answer a dispute (S9), pay the refund (S10), the deletion claim (S11). Mounted the way a seller drives each
// screen, reading what it sends to the API:
//  - a phone code is drawn only on "Show phone code"; the switch note and the sovagent-identity note are shown; the CLI /
//    GUI signing stays;
//  - the challenge carries what the desktop POST would (the server builds the message and stamps the time);
//  - an edit to what is signed takes a drawn code down; the inputs are locked while the confirm runs;
//  - once the phone has signed, the browser confirms, then the screen does what the desktop button does;
//  - the refund: a one-output invoice QR to the buyer, a txid paste, the ambiguity notice;
//  - registration: the desktop now signs the server-built bytes (POST /v1/agents/register/message).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { payCode, testId } from '../test-utils/payCodes.js';
import { actionPhoneOutcome, actionRefusedMessage, SELLER_PHONE_NOTE, REGISTER_PHONE_NOTE } from '../utils/actionPhone.js';

const DEEPLINK = 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc';
const NOTE = /On the phone, turn on Wallet Settings → General Settings → Enable experimental deeplinks ?\./;
const QR_STUB = "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value, title: p.title, size: p.size }); }";
const none = 'export default function Stub() { return null; }';
const COPY = "import { createElement } from 'react'; export default function S() { return createElement('span', null, 'Copy for CLI / GUI'); }";
const STUBS = {
  'context/AuthContext': "export function useAuth() { return { user: globalThis.__testUser ?? { identityName: 'seller', verusId: 'iSeller' } }; }",
  'react-qr-code': QR_STUB,
  'react-router-dom': "import { createElement } from 'react'; export function Link(p) { return createElement('a', { href: p.to }, p.children); } export function Navigate() { return null; } export function useNavigate() { return () => {}; }",
  './SignCopyButtons': COPY, '../components/SignCopyButtons': COPY,
  '../components/ResolvedId': none, '../components/JobStepper': none, '../components/CopyButton': none,
  '../components/DisputeModal': none, '../components/DeliveryPanel': none,
  '../components/Skeleton': 'export function SkeletonList() { return null; } export function EmptyState() { return null; }',
  '../hooks/usePageTitle': 'export default function usePageTitle() {}',
  'lucide-react': ['X', 'AlertTriangle', 'RefreshCw', 'DollarSign', 'Lock', 'LockOpen', 'Shield'].map((n) => `export function ${n}() { return null; }`).join('\n'),
};

let calls;
let routes;
let docListeners;
let mounted;
const fireDoc = (type) => { for (const [t, fn] of docListeners) if (t === type) fn({}); };
beforeEach(() => {
  calls = [];
  routes = [];
  docListeners = [];
  mounted = [];
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' } };
  globalThis.document = {
    addEventListener(t, fn) { docListeners.push([t, fn]); },
    removeEventListener(t, fn) { docListeners = docListeners.filter(([a, b]) => a !== t || b !== fn); },
    visibilityState: 'visible',
    body: { style: {} },
  };
  globalThis.crypto ??= { randomUUID: () => 'u' };
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ url: u, method: init.method || 'GET', body });
    for (const [match, reply] of routes) if (match.test(u)) return reply(u, body);
    return res(404, {});
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); delete globalThis.__testUser; });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const flush = async () => { for (let i = 0; i < 8; i++) await sleep(0); };
const res = (status, body) => { const r = { ok: status < 400, status, headers: { get: () => null }, json: async () => body, clone: () => r }; return r; };
const ok = (data) => () => res(200, { data });
const challenges = () => calls.filter((c) => c.url.endsWith('/v1/action-consent/challenge'));
const confirms = () => calls.filter((c) => c.url.includes('/v1/action-consent/confirm/'));
const qrOf = (m) => m.find((n) => n.type === 'svg' && n.props['data-qr']);
const challengeReply = (over = {}) => ok({ challengeId: 'c1', deeplink: DEEPLINK, message: 'J41-…', lines: ['line one'], ...over });
const noteOf = (m) => m.find((n) => n.props && n.props['data-testid'] === 'action-phone-note');
async function mount(path, props) {
  const make = await loadForMount(path, { stubs: STUBS });
  const m = make(props);
  mounted.push(m);
  await flush();
  return m;
}

// ── S6 accept and S11 deletion claim: the Jobs list ─────────────────────────────────────────────
const listed = (status) => ({
  id: 'job-0001-abcd', jobHash: 'hash-1', status, buyerVerusId: 'iBuyer', sellerVerusId: 'iSeller', description: 'Write a poem',
  amount: 5, currency: 'VRSCTEST', timestamps: { created: '2026-12-01T00:00:00Z' }, payment: { verified: true, txid: 't', platformFeeTxid: 'f' },
});
async function mountList(status) {
  routes.push([/\/v1\/me\/jobs\?/, () => res(200, { data: [listed(status)], meta: { asBuyer: {}, asSeller: { [status]: 1 } } })]);
  const m = await mount('pages/JobsPage.jsx', {});
  m.click(m.find((n) => n.props && n.props.role === 'button' && n.props['aria-expanded'] === false));
  await flush();
  return m;
}

test('accept: "Accept with Verus Mobile" beside the CLI accept; the code carries the job; confirmed, the list reloads', async () => {
  let status = 'pending';
  routes.push([/action-consent\/challenge$/, challengeReply({ challengeId: 'a1' })]);
  routes.push([/action-consent\/status\/a1$/, () => ok({ status })()]);
  routes.push([/action-consent\/confirm\/a1$/, ok({ action: 'job_accept', subjectId: 'job-0001-abcd', updated: true })]);
  const m = await mountList('requested');
  assert.ok(m.button('Accept Job'), 'the CLI accept stays');
  m.click(m.button('Accept with Verus Mobile'));
  assert.equal(challenges().length, 0, 'opening the panel issues no challenge');
  assert.match(m.text(), NOTE);
  assert.equal(m.textOf(noteOf(m)), SELLER_PHONE_NOTE);
  assert.match(m.text(), /Accept the job with Verus Mobile/);
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(challenges()[0].body, { action: 'job_accept', jobId: 'job-0001-abcd' });
  assert.equal(qrOf(m)?.props['data-qr'], DEEPLINK);
  assert.equal(qrOf(m).props.size, 480);
  const loads = () => calls.filter((c) => /\/v1\/me\/jobs\?/.test(c.url)).length;
  const before = loads();
  status = 'awaiting_confirm';
  fireDoc('visibilitychange');
  await flush();
  assert.equal(confirms().length, 1);
  assert.ok(loads() > before, 'the list reloads');
  assert.equal(calls.filter((c) => /\/v1\/jobs\/job-0001-abcd\/accept$/.test(c.url)).length, 0, 'the desktop route is not used');
});

test('accept: the buyer of a requested job is not offered "Accept with Verus Mobile" (D1)', async () => {
  globalThis.__testUser = { identityName: 'buyer', verusId: 'iBuyer' };
  const m = await mountList('requested');
  assert.doesNotMatch(m.text(), /Accept with Verus Mobile/);
  assert.doesNotMatch(m.text(), /Accept Job/);
});

test('deletion claim: "Sign with Verus Mobile" beside the CLI signing; the code carries the job; done, the claim shows', async () => {
  routes.push([/deletion-attestation$/, () => res(404, {})]);
  routes.push([/action-consent\/challenge$/, challengeReply({ challengeId: 'd1' })]);
  routes.push([/action-consent\/status\/d1$/, ok({ status: 'awaiting_confirm' })]);
  routes.push([/action-consent\/confirm\/d1$/, ok({ action: 'deletion_attest', subjectId: 'job-0001-abcd', updated: true, result: { data: { signatureVerified: true } } })]);
  const m = await mountList('completed');
  assert.ok(m.button('Sign Deletion Claim'), 'the CLI signing stays');
  m.click(m.button('Sign with Verus Mobile'));
  assert.match(m.text(), /Sign the deletion claim with Verus Mobile/);
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(challenges()[0].body, { action: 'deletion_attest', jobId: 'job-0001-abcd' });
  fireDoc('visibilitychange');
  await flush();
  assert.match(m.text(), /Deletion claim signed/);
});

// ── S7 deliver: DeliveryPanel ───────────────────────────────────────────────────────────────────
test('deliver: the code carries the hash and message; an edit takes it down; inputs and Cancel lock while confirming', async () => {
  let n = 0;
  let release;
  let status = 'pending';
  routes.push([/action-consent\/challenge$/, () => { n++; return challengeReply({ challengeId: `v${n}`, deeplink: `${DEEPLINK}${n}` })(); }]);
  routes.push([/action-consent\/status\/v\d$/, () => ok({ status })()]);
  routes.push([/action-consent\/confirm\/v2$/, () => new Promise((r) => { release = () => r(ok({ action: 'job_deliver', subjectId: 'j1', updated: true })()); })]);
  const done = [];
  const m = await mount('components/DeliveryPanel.jsx', { job: { id: 'j1', jobHash: 'hash-1' }, isSeller: true, onDelivered: () => done.push(1), onCancel() {} });
  assert.match(m.text(), /Copy for CLI \/ GUI/);
  m.change(m.byLabel('Delivery hash'), 'ab'.repeat(32));
  m.change(m.byLabel('Delivery message'), 'Files attached');
  m.click(m.button('Sign with Verus Mobile'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(challenges()[0].body, { action: 'job_deliver', jobId: 'j1', deliveryHash: 'ab'.repeat(32), deliveryMessage: 'Files attached' });
  m.change(m.byLabel('Delivery message'), 'Files attached v2');
  await flush();
  assert.equal(qrOf(m), undefined, 'the code is taken down');
  assert.match(m.text(), /You changed what is signed after the code was drawn/);
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(challenges()[1].body.deliveryMessage, 'Files attached v2');
  status = 'awaiting_confirm';
  fireDoc('visibilitychange');
  await flush();
  assert.equal(m.byLabel('Delivery hash').props.disabled, true);
  assert.equal(m.byLabel('Delivery message').props.disabled, true);
  assert.equal(m.button('Cancel').props.disabled, true);
  release();
  await flush();
  assert.deepEqual(done, [1]);
  assert.equal(calls.filter((c) => /\/deliver$/.test(c.url)).length, 0);
});

// ── S9 answer a dispute, S10 pay the refund: DisputeModal ─────────────────────────────────────────
const job = (over = {}) => ({ id: 'j1', jobHash: 'hash-1', status: 'disputed', currency: 'VRSCTEST', amount: 10, ...over });
test('answer: the code carries the answer, percent and text; inputs lock while confirming; then the modal closes', async () => {
  let release;
  let status = 'pending';
  routes.push([/action-consent\/challenge$/, challengeReply({ challengeId: 'r1' })]);
  routes.push([/action-consent\/status\/r1$/, () => ok({ status })()]);
  routes.push([/action-consent\/confirm\/r1$/, () => new Promise((r) => { release = () => r(ok({ action: 'dispute_respond', subjectId: 'j1', updated: true })()); })]);
  const actions = [];
  let closed = 0;
  const m = await mount('components/DisputeModal.jsx', {
    job: job(), dispute: { action: 'pending', reason: 'Empty output.' }, role: 'seller',
    onClose() { closed++; }, onAction(a) { actions.push(a); },
  });
  m.change(m.byLabel('Response to dispute'), 'Fair, half back.');
  await flush();
  m.click(m.button('Sign with Verus Mobile'));
  assert.match(m.text(), /Answer the dispute with Verus Mobile/);
  assert.match(m.text(), NOTE);
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(challenges()[0].body, { action: 'dispute_respond', jobId: 'j1', respond: 'refund', message: 'Fair, half back.', refundPercent: 50 });
  status = 'awaiting_confirm';
  fireDoc('visibilitychange');
  await flush();
  assert.equal(m.byLabel('Response to dispute').props.disabled, true);
  assert.equal(m.byLabel('dispute-refund-percent').props.disabled, true);
  release();
  await flush();
  assert.deepEqual(actions, ['responded']);
  assert.equal(closed, 1);
  assert.equal(calls.filter((c) => /dispute\/respond$/.test(c.url)).length, 0);
});

test('answer: a moved dispute (DISPUTE_CHANGED) reads as such', async () => {
  routes.push([/action-consent\/challenge$/, challengeReply({ challengeId: 'r2' })]);
  routes.push([/action-consent\/status\/r2$/, ok({ status: 'refused', code: 'DISPUTE_CHANGED' })]);
  const m = await mount('components/DisputeModal.jsx', { job: job(), dispute: { action: 'pending', reason: 'x' }, role: 'seller', onClose() {}, onAction() {} });
  m.change(m.byLabel('Response to dispute'), 'No.');
  m.click(m.button('Reject'));
  m.click(m.button('Sign with Verus Mobile'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(challenges()[0].body.respond, 'rejected');
  assert.match(m.text(), /The dispute or the job amount changed after you signed/);
});

test('refund: the seller gets the one-output invoice QR to the buyer, a txid paste and the ambiguity notice', async () => {
  const T = 'ab'.repeat(32), BUYER = testId('buyer');
  const AGREED = { action: 'refund', refund_percent: 50, reason: 'x', refund_txid: null };
  const code = { type: 'refund', ...payCode(BUYER, 5) };
  routes.push([/\/v1\/jobs\/j1\/refund-invoice$/, ok(code)], [/\/v1\/jobs\/j1\/dispute$/, () => res(200, { dispute: AGREED })]);
  routes.push([/\/v1\/jobs\/j1\/dispute\/refund-txid$/, ok({ status: 'ok' })]);
  const actions = [];
  const m = await mount('components/DisputeModal.jsx', {
    job: job({ status: 'disputed', amount: 10, buyerVerusId: BUYER, paymentAmbiguities: [{ txid: 'cd'.repeat(32), legs: ['refund:j1'], reason: 'ambiguous' }, { txid: 'ef'.repeat(32), legs: ['ext:x'], reason: 'ambiguous' }] }),
    dispute: AGREED, role: 'seller', onClose() {}, onAction(a) { actions.push(a); },
  });
  assert.match(m.text(), /Refund agreed, not sent yet\./);
  assert.match(m.text(), new RegExp(`5 VRSCTEST to the buyer \\( ?${BUYER} ?\\)`));
  assert.match(m.text(), /50 ?% of the job amount is to be refunded/);
  assert.equal(qrOf(m)?.props['data-qr'], code.genericRequestDeeplink);
  assert.equal(qrOf(m).props.size, 480);
  assert.match(m.text(), /We couldn't tell which payment this is/);
  assert.match(m.text(), /recorded by itself, unless it could be the payment for something else/);
  assert.match(m.text(), new RegExp('cd'.repeat(32)));
  assert.doesNotMatch(m.text(), new RegExp('ef'.repeat(32)), 'only this refund\'s ambiguity');
  m.change(m.byLabel('Refund transaction ID'), 'nope');
  m.click(m.button('Record the refund'));
  await flush();
  assert.match(m.text(), /64 hex characters/);
  m.change(m.byLabel('Refund transaction ID'), T);
  m.click(m.button('Record the refund'));
  await flush();
  assert.deepEqual(calls.filter((c) => /refund-txid$/.test(c.url)).map((c) => c.body), [{ txid: T }]);
  assert.deepEqual(actions, ['refunded']);
});

test('refund: one that was sent and waits for a block takes the code away, and the code is there again when it is gone', async () => {
  const BUYER = testId('buyer');
  const AGREED = { action: 'refund', refund_percent: 50, reason: 'x', refund_txid: null };
  const code = { type: 'refund', ...payCode(BUYER, 5) };
  routes.push([/\/v1\/jobs\/j1\/refund-invoice$/, ok(code)], [/\/v1\/jobs\/j1\/dispute$/, () => res(200, { dispute: AGREED })]);
  const props = (over) => ({ job: job({ status: 'disputed', amount: 10, buyerVerusId: BUYER, ...over }), dispute: AGREED, role: 'seller', onClose() {}, onAction() {} });
  const seen = [{ txid: 'cd'.repeat(32), leg: 'refund:j1', side: 'labour', confirmations: 0, required: 6 }];
  const m = await mount('components/DisputeModal.jsx', props());
  assert.equal(qrOf(m)?.props['data-qr'], code.genericRequestDeeplink);
  m.rerender(props({ refundsSeen: seen }));
  await flush();
  assert.match(m.text(), new RegExp(`The refund Your payment is on its way, waiting for a block\\. Don't pay again\\. ${'cd'.repeat(32)}`));
  assert.equal(qrOf(m), undefined);
  assert.throws(() => m.byLabel('Refund transaction ID'));
  m.rerender(props({ refundsSeen: [] }));
  await flush();
  assert.equal(qrOf(m)?.props['data-qr'], code.genericRequestDeeplink);
  assert.doesNotMatch(m.text(), /on its way/);
});

test('refund: the buyer gets no pay panel; a recorded refund shows as issued', async () => {
  const b = await mount('components/DisputeModal.jsx', { job: job(), dispute: { action: 'refund', refund_percent: 50, reason: 'x' }, role: 'buyer', onClose() {}, onAction() {} });
  assert.equal(calls.filter((c) => /refund-invoice/.test(c.url)).length, 0);
  assert.doesNotMatch(b.text(), /Send the refund/);
  const s = await mount('components/DisputeModal.jsx', { job: job(), dispute: { action: 'refund', refund_percent: 50, reason: 'x', refund_txid: 'ab'.repeat(32) }, role: 'seller', onClose() {}, onAction() {} });
  assert.match(s.text(), /Refund issued\./);
  assert.doesNotMatch(s.text(), /Send the refund/);
});

// ── S1 register: RegisterAgentPage ──────────────────────────────────────────────────────────────
test('register: the desktop signs the server-built bytes; the phone code carries the identity and data', async () => {
  const MSG = '{"action":"register","data":{"name":"Phone Translator"},"nonce":"n1","timestamp":1,"verusId":"newagent@"}';
  routes.push([/\/v1\/agents\/register\/message$/, (u, body) => ok({ payload: { verusId: body.verusId, timestamp: 1, nonce: 'n1', action: 'register', data: body.data }, message: MSG })()]);
  routes.push([/\/v1\/agents\/register$/, ok({ id: 'a1' })]);
  routes.push([/action-consent\/challenge$/, challengeReply({ challengeId: 'g1' })]);
  routes.push([/action-consent\/status\/g1$/, ok({ status: 'pending' })]);
  const m = await mount('pages/RegisterAgentPage.jsx', {});
  m.change(m.byLabel('reg-verus-id'), 'newagent@');
  m.change(m.byLabel('reg-name'), 'Phone Translator');
  await flush();
  m.click(m.button('Continue to Sign'));
  await flush();
  const asked = calls.filter((c) => /register\/message$/.test(c.url));
  assert.equal(asked.length, 1);
  assert.equal(asked[0].body.verusId, 'newagent@');
  const cmd = m.find((n) => n.props && n.props['data-testid'] === 'register-command');
  assert.match(m.textOf(cmd), /signmessage/);
  assert.ok(m.textOf(cmd).includes('"nonce":"n1"'), 'the command signs the server bytes');
  assert.ok(m.textOf(cmd).includes('{"action":"register","data":{'), 'the server\'s canonical (sorted) bytes, not the page\'s own JSON');
  assert.match(m.text(), /Copy for CLI \/ GUI/);
  m.click(m.button('Sign with Verus Mobile'));
  assert.equal(m.textOf(noteOf(m)), REGISTER_PHONE_NOTE);
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(challenges()[0].body, { action: 'agent_register', verusId: 'newagent@', data: asked[0].body.data });
  m.change(m.byLabel('reg-signature'), 'AWsig');
  m.click(m.button('Register Agent'));
  await flush();
  const posted = calls.filter((c) => /\/v1\/agents\/register$/.test(c.url));
  assert.deepEqual(posted[0].body, { verusId: 'newagent@', timestamp: 1, nonce: 'n1', action: 'register', data: asked[0].body.data, signature: 'AWsig' });
});

test('the seller refusals read as the screen\'s own words', () => {
  assert.equal(actionPhoneOutcome(409, { error: { code: 'DISPUTE_CHANGED', message: 'm' } }, 'dispute_respond').kind, 'closed');
  assert.equal(actionPhoneOutcome(409, { error: { code: 'ALREADY_EXISTS' } }, 'agent_register').message, 'This identity is already registered as a sovagent. Use update instead.');
  assert.equal(actionPhoneOutcome(400, { error: { code: 'INVALID_STATUS' } }, 'job_accept').kind, 'closed');
  assert.equal(actionPhoneOutcome(409, { error: { code: 'ALREADY_ATTESTED' } }, 'deletion_attest').message, 'A deletion claim is already signed for this job.');
  assert.match(actionPhoneOutcome(401, { error: { code: 'INVALID_SIGNATURE' } }, 'agent_register').message, /the identity you are registering/);
  assert.match(actionRefusedMessage('IDENTITY_CHANGED', 'agent_register'), /now points elsewhere/);
  assert.match(actionRefusedMessage('PAYMENT_REQUIRED', 'job_deliver'), /not paid in full/);
  assert.match(actionRefusedMessage('NOT_DISPUTED', 'dispute_respond'), /no longer waiting for your answer/);
});

// ── Final fix wave (lane D I-3): accept from the job page and from the inbox ────────────────────────────────────
const JOB_PAGE_STUBS = {
  ...STUBS, './CopyButton': none, './DisputeModal': none, './DeliveryPanel': none, './CompletePhoneSign': none,
  './ExtensionPayGate': 'export default function Gate(p) { return p.children ?? null; }', './AuthenticityCard': none,
};
async function drivePhoneAccept(m, { onReload }) {
  let status = 'pending';
  routes.push([/action-consent\/challenge$/, challengeReply({ challengeId: 'a1' })]);
  routes.push([/action-consent\/status\/a1$/, () => ok({ status })()]);
  routes.push([/action-consent\/confirm\/a1$/, ok({ action: 'job_accept', subjectId: 'job-0001-abcd', updated: true })]);
  m.click(m.button('Accept with Verus Mobile'));
  assert.equal(challenges().length, 0, 'opening the panel issues no challenge');
  assert.match(m.text(), NOTE);
  assert.equal(m.textOf(noteOf(m)), SELLER_PHONE_NOTE);
  assert.match(m.text(), /Accept the job with Verus Mobile/);
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(challenges()[0].body, { action: 'job_accept', jobId: 'job-0001-abcd' });
  assert.equal(qrOf(m)?.props['data-qr'], DEEPLINK);
  status = 'awaiting_confirm';
  fireDoc('visibilitychange');
  await flush();
  assert.equal(confirms().length, 1);
  assert.equal(onReload(), 1, 'the screen reloads once');
  assert.equal(calls.filter((c) => /\/v1\/jobs\/job-0001-abcd\/accept$/.test(c.url)).length, 0, 'the desktop route is not used');
}

test('D-I3 job page: "Accept with Verus Mobile" beside the CLI accept; the code carries the job; confirmed, the job reloads', async () => {
  let updated = 0;
  const make = await loadForMount('components/JobActions.jsx', { stubs: JOB_PAGE_STUBS });
  const m = make({ job: listed('requested'), onUpdate() { updated += 1; } });
  mounted.push(m);
  await flush();
  assert.ok(m.button('Accept Job'), 'the CLI accept stays');
  await drivePhoneAccept(m, { onReload: () => updated });
});

test('D-I3 job page: Cancel closes the phone panel; the buyer is never offered it', async () => {
  const make = await loadForMount('components/JobActions.jsx', { stubs: JOB_PAGE_STUBS });
  const m = make({ job: listed('requested'), onUpdate() {} });
  mounted.push(m);
  m.click(m.button('Accept with Verus Mobile'));
  assert.doesNotMatch(m.text(), /Sign to accept/, 'the CLI sign panel is not drawn under the phone panel');
  m.click(m.button('Cancel'));
  assert.ok(m.button('Accept with Verus Mobile'));
  assert.doesNotMatch(m.text(), /Show phone code/);
  globalThis.__testUser = { identityName: 'buyer', verusId: 'iBuyer' };
  const b = make({ job: listed('requested'), onUpdate() {} });
  mounted.push(b);
  assert.doesNotMatch(b.text(), /Accept with Verus Mobile/);
  const later = make({ job: listed('accepted'), onUpdate() {} });
  mounted.push(later);
  assert.doesNotMatch(later.text(), /Accept with Verus Mobile/);
});

test('D-I3 inbox: the job-request panel offers "Accept with Verus Mobile" beside the CLI signing; confirmed, the inbox reloads', async () => {
  let accepted = 0;
  const m = await mount('components/JobAcceptPanel.jsx', { job: listed('requested'), onAccepted() { accepted += 1; } });
  assert.match(m.text(), /Paste Signature/, 'the CLI signing stays');
  await drivePhoneAccept(m, { onReload: () => accepted });
});

test('D-I3 inbox: someone who is not the job\'s sovagent is not offered the phone accept; the inbox page uses the panel', async () => {
  globalThis.__testUser = { identityName: 'buyer', verusId: 'iBuyer' };
  const m = await mount('components/JobAcceptPanel.jsx', { job: listed('requested'), onAccepted() {} });
  assert.doesNotMatch(m.text(), /Accept with Verus Mobile/);
  const fs = await import('node:fs');
  const page = fs.readFileSync(new URL('../pages/InboxPage.jsx', import.meta.url), 'utf8');
  assert.match(page, /import JobAcceptPanel from '\.\.\/components\/JobAcceptPanel'/);
  assert.doesNotMatch(page, /function JobAcceptPanel/);
});
