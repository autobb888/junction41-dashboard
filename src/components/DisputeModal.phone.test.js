// Follow-up Task 9: "Sign with Verus Mobile" in DisputeModal — file a dispute (B14), accept a rework offer (B15),
// withdraw a dispute (B17). Mounted the way a buyer drives it, reading what it sends to the API:
//  - a phone code is drawn only on "Show phone code"; the switch is named; the CLI / GUI signing stays;
//  - filing: the challenge carries the reason; editing the reason takes a drawn code down and says so; the reason is
//    locked while the confirm runs; a seller gets no phone filing;
//  - rework accept: the challenge names the action only (the server binds the offer); a priced offer points to the
//    rework panel's one-output scans;
//  - withdraw: the challenge names the action; Back is locked while the confirm runs;
//  - once the phone has signed, the browser confirms, then the modal does what the desktop button does.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadForMount } from '../test-utils/mountHooks.js';
import { disputePhoneOutcome, disputeChallengeBody, disputeRefusedMessage, QR_MAX_CHARS, QR_SIZE } from '../utils/disputePhone.js';

const DEEPLINK = 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc';
const NOTE = /On the phone, turn on Wallet Settings → General Settings → Enable experimental deeplinks ?\./;
const QR_STUB = "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value, title: p.title, size: p.size }); }";
const STUBS = {
  'context/AuthContext': "export function useAuth() { return { user: { identityName: 'buyer', verusId: 'iBuyer' } }; }",
  'react-qr-code': QR_STUB,
  './SignCopyButtons': "import { createElement } from 'react'; export default function S() { return createElement('span', null, 'Copy for CLI / GUI'); }",
};
const REASON = 'The output was empty and the sovagent stopped answering.';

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
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ url: u, method: init.method || 'GET', body });
    for (const [match, reply] of routes) if (match.test(u)) return reply(u, body);
    return res(404, {});
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const flush = async () => { for (let i = 0; i < 6; i++) await sleep(0); };
const res = (status, body) => { const r = { ok: status < 400, status, headers: { get: () => null }, json: async () => body, clone: () => r }; return r; };
const ok = (data) => () => res(200, { data });
const challenges = () => calls.filter((c) => c.url.endsWith('/v1/jobs/dispute-consent/challenge'));
const confirms = () => calls.filter((c) => c.url.includes('/v1/jobs/dispute-consent/confirm/'));
const desktop = () => calls.filter((c) => /\/v1\/jobs\/j1\/dispute/.test(c.url));
const qrOf = (m) => m.find((n) => n.type === 'svg' && n.props['data-qr']);

const job = (over = {}) => ({ id: 'j1', jobHash: 'hash-1', status: 'delivered', currency: 'VRSCTEST', amount: 5, ...over });
const REWORK = { id: 'd1', action: 'rework', rework_accepted: null, response: 'I will redo it', rework_cost: 2, reason: 'x', dispute_cycle: 1 };
const PENDING = { id: 'd1', action: 'pending', reason: 'x', created_at: '2026-12-10T00:00:00Z', dispute_cycle: 1 };

async function mountModal(props) {
  const mount = await loadForMount('components/DisputeModal.jsx', { stubs: STUBS });
  const actions = [];
  let closed = 0;
  const m = mount({ role: 'buyer', onClose() { closed++; }, onAction(a) { actions.push(a); }, ...props });
  mounted.push(m);
  await flush();
  return { m, actions, closed: () => closed };
}

const challengeReply = (over = {}) => ok({ challengeId: 'c1', deeplink: DEEPLINK, message: 'J41-DISPUTE|Job:hash-1|…', lines: ['File a dispute: Junction41 job hash-1'], ...over });

test('filing: the phone button needs a reason; opening asks for nothing; the code comes on "Show phone code" with the reason', async () => {
  routes.push([/dispute-consent\/challenge$/, challengeReply()]);
  routes.push([/dispute-consent\/status\//, ok({ status: 'pending' })]);
  const { m } = await mountModal({ job: job(), dispute: null });
  assert.doesNotMatch(m.text(), /Sign with Verus Mobile/, 'no reason yet');
  m.change(m.byLabel('Dispute reason'), REASON);
  assert.match(m.text(), /Copy for CLI \/ GUI/, 'the CLI / GUI signing stays');
  m.click(m.button('Sign with Verus Mobile'));
  await flush();
  assert.equal(challenges().length, 0, 'opening the panel issues no challenge');
  assert.match(m.text(), NOTE);
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(challenges()[0].body, { jobId: 'j1', action: 'file', reason: REASON });
  const qr = qrOf(m);
  assert.equal(qr?.props['data-qr'], DEEPLINK);
  assert.equal(qr.props.size, 480);
  assert.match(m.text(), /J41-DISPUTE\|Job:hash-1/);
  assert.match(m.text(), /File a dispute: Junction41 job hash-1/);
});

test('filing: a seller gets no phone filing (the backend refuses it); the desktop signing is still there', async () => {
  const { m } = await mountModal({ job: job(), dispute: null, role: 'seller' });
  m.change(m.byLabel('Dispute reason'), REASON);
  assert.doesNotMatch(m.text(), /Sign with Verus Mobile/);
  assert.match(m.text(), /Copy for CLI \/ GUI/);
});

test('filing: editing the reason takes a drawn code down and says so; the next code carries the new reason', async () => {
  let n = 0;
  routes.push([/dispute-consent\/challenge$/, () => { n++; return challengeReply({ challengeId: `c${n}`, deeplink: `${DEEPLINK}${n}` })(); }]);
  routes.push([/dispute-consent\/status\//, ok({ status: 'pending' })]);
  const { m } = await mountModal({ job: job(), dispute: null });
  m.change(m.byLabel('Dispute reason'), REASON);
  m.click(m.button('Sign with Verus Mobile'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(qrOf(m)?.props['data-qr'], `${DEEPLINK}1`);
  m.change(m.byLabel('Dispute reason'), `${REASON} Also late.`);
  await flush();
  assert.equal(qrOf(m), undefined, 'the code is taken down');
  assert.match(m.text(), /You changed the reason after the code was drawn, so that code will not be used\./);
  assert.equal(challenges().length, 1, 'an edit issues nothing');
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(challenges()[1].body.reason, `${REASON} Also late.`);
  assert.equal(qrOf(m)?.props['data-qr'], `${DEEPLINK}2`);
});

test('filing: an edit while the code is being prepared: the late answer is not drawn, and the button works again', async () => {
  let release;
  let n = 0;
  routes.push([/dispute-consent\/challenge$/, () => {
    n++;
    const reply = challengeReply({ challengeId: `c${n}`, deeplink: `${DEEPLINK}${n}` })();
    return n === 1 ? new Promise((r) => { release = () => r(reply); }) : reply;
  }]);
  routes.push([/dispute-consent\/status\//, ok({ status: 'pending' })]);
  const { m } = await mountModal({ job: job(), dispute: null });
  m.change(m.byLabel('Dispute reason'), REASON);
  m.click(m.button('Sign with Verus Mobile'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.match(m.text(), /Preparing the phone code…/);
  m.change(m.byLabel('Dispute reason'), `${REASON} Edited.`);
  release();
  await flush();
  assert.equal(qrOf(m), undefined, 'the answer to the old request is not drawn');
  assert.doesNotMatch(m.text(), /will not be used/, 'no code was drawn, so no approval can have been lost');
  const b = m.button('Show phone code');
  assert.ok(!b.props.disabled, 'the button works again');
  m.click(b);
  await flush();
  assert.equal(challenges()[1].body.reason, `${REASON} Edited.`);
  assert.equal(qrOf(m)?.props['data-qr'], `${DEEPLINK}2`);
});

test('filing: once the phone signs the browser confirms; the reason is locked meanwhile; then "filed" and close', async () => {
  let release;
  let status = 'pending';
  routes.push([/dispute-consent\/challenge$/, challengeReply({ challengeId: 'c9' })]);
  routes.push([/dispute-consent\/status\/c9$/, () => ok({ status })()]);
  routes.push([/dispute-consent\/confirm\/c9$/, () => new Promise((r) => { release = () => r(ok({ action: 'file', jobId: 'j1', updated: true })()); })]);
  const { m, actions, closed } = await mountModal({ job: job(), dispute: null });
  m.change(m.byLabel('Dispute reason'), REASON);
  m.click(m.button('Sign with Verus Mobile'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(confirms().length, 0, 'nothing is confirmed before the phone signs');
  status = 'awaiting_confirm';
  fireDoc('visibilitychange');
  await flush();
  assert.equal(confirms().length, 1);
  assert.equal(confirms()[0].method, 'POST');
  assert.match(m.text(), /Confirming…/);
  assert.equal(m.byLabel('Dispute reason').props.disabled, true, 'the reason is locked while confirming');
  // Even if an edit got through, the code stays up and the answer is kept.
  m.change(m.byLabel('Dispute reason'), 'changed');
  assert.ok(qrOf(m), 'an edit mid-confirm does not take the code down');
  release();
  await flush();
  assert.deepEqual(actions, ['filed']);
  assert.equal(closed(), 1);
  assert.equal(desktop().length, 0, 'the desktop route is not used');
});

test('rework accept: the challenge names the action only; a priced offer points to the rework panel; confirm → rework_accepted', async () => {
  routes.push([/dispute-consent\/challenge$/, challengeReply({ challengeId: 'c5', message: 'J41-REWORK-ACCEPT|Job:hash-1|Ts:1', lines: ['Offer 0123456789abcdef: 2 VRSCTEST plus a 0.1 VRSCTEST fee, paid before the rework starts'] })]);
  routes.push([/dispute-consent\/status\/c5$/, ok({ status: 'awaiting_confirm' })]);
  routes.push([/dispute-consent\/confirm\/c5$/, ok({ action: 'rework_accept', jobId: 'j1', updated: true })]);
  const { m, actions, closed } = await mountModal({ job: job({ status: 'disputed' }), dispute: REWORK });
  assert.match(m.text(), /Copy for CLI \/ GUI/);
  m.click(m.button('Sign with Verus Mobile'));
  assert.match(m.text(), NOTE);
  assert.match(m.text(), /You then pay for it on the page of the job, with two codes: one for the sovagent, and one for Junction41's fee\./);
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(challenges()[0].body, { jobId: 'j1', action: 'rework_accept' });
  assert.deepEqual(actions, ['rework_accepted']);
  assert.equal(closed(), 1);
  assert.equal(desktop().length, 0);
});

test('rework accept: a free offer has no payment note; an offer changed after the scan says so and the code comes down', async () => {
  routes.push([/dispute-consent\/challenge$/, challengeReply({ challengeId: 'c6' })]);
  routes.push([/dispute-consent\/status\/c6$/, ok({ status: 'awaiting_confirm' })]);
  routes.push([/dispute-consent\/confirm\/c6$/, () => res(409, { error: { code: 'OFFER_CHANGED', message: 'The rework offer changed after you signed. Reload the job and sign again.' } })]);
  const { m, actions } = await mountModal({ job: job({ status: 'disputed' }), dispute: { ...REWORK, rework_cost: 0 } });
  m.click(m.button('Sign with Verus Mobile'));
  assert.doesNotMatch(m.text(), /rework panel/);
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(qrOf(m), undefined);
  assert.match(m.text(), /The rework offer changed after you signed/);
  assert.deepEqual(actions, []);
});

test('withdraw: the challenge names the action; Back is locked while confirming; confirm → withdrawn', async () => {
  let release;
  routes.push([/dispute-consent\/challenge$/, challengeReply({ challengeId: 'c7', message: 'J41-DISPUTE-WITHDRAW|Job:hash-1|Ts:1', lines: ['Dispute cycle 1: closed with no fault recorded'] })]);
  routes.push([/dispute-consent\/status\/c7$/, ok({ status: 'awaiting_confirm' })]);
  routes.push([/dispute-consent\/confirm\/c7$/, () => new Promise((r) => { release = () => r(ok({ action: 'withdraw', jobId: 'j1', updated: true })()); })]);
  const { m, actions, closed } = await mountModal({ job: job({ status: 'disputed' }), dispute: PENDING });
  m.click(m.button('Withdraw dispute'));
  assert.match(m.text(), /Copy for CLI \/ GUI/);
  m.click(m.button('Sign with Verus Mobile'));
  assert.match(m.text(), NOTE);
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(challenges()[0].body, { jobId: 'j1', action: 'withdraw' });
  assert.match(m.text(), /Dispute cycle 1: closed with no fault recorded/);
  assert.equal(m.button('Back').props.disabled, true, 'Back is locked while confirming');
  assert.equal(m.button(/Verus Mobile signing/).props.disabled, true, 'the panel cannot be closed mid-confirm');
  release();
  await flush();
  assert.deepEqual(actions, ['withdrawn']);
  assert.equal(closed(), 1);
  assert.equal(desktop().length, 0);
});

test('withdraw: a dispute answered meanwhile is refused for good; a passing failure offers "Try the confirm again"', async () => {
  routes.push([/dispute-consent\/challenge$/, challengeReply({ challengeId: 'c8' })]);
  routes.push([/dispute-consent\/status\/c8$/, ok({ status: 'refused', code: 'DISPUTE_ANSWERED' })]);
  const { m, actions } = await mountModal({ job: job({ status: 'disputed' }), dispute: PENDING });
  m.click(m.button('Withdraw dispute'));
  m.click(m.button('Sign with Verus Mobile'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(qrOf(m), undefined);
  assert.match(m.text(), /This dispute can no longer be withdrawn: the sovagent answered/);

  routes.length = 0;
  let n = 0;
  routes.push([/dispute-consent\/challenge$/, challengeReply({ challengeId: 'c10' })]);
  routes.push([/dispute-consent\/status\/c10$/, ok({ status: 'awaiting_confirm' })]);
  routes.push([/dispute-consent\/confirm\/c10$/, () => (++n === 1 ? res(503, { error: { code: 'VERIFICATION_UNAVAILABLE' } }) : ok({ action: 'withdraw', jobId: 'j1', updated: true })())]);
  m.click(m.button('Show phone code'));
  await flush();
  assert.match(m.text(), /Junction41 could not check this just now/);
  assert.ok(qrOf(m), 'the code stays for the retry');
  m.click(m.button('Try the confirm again'));
  await flush();
  assert.equal(confirms().length, 2);
  assert.deepEqual(actions, ['withdrawn']);
});

test('a code from another sign-in (404) or a signed-out session (401) stops the polling and says so', async () => {
  routes.push([/dispute-consent\/challenge$/, challengeReply({ challengeId: 'c2' })]);
  routes.push([/dispute-consent\/status\/c2$/, () => res(404, { error: { code: 'NOT_FOUND' } })]);
  const { m } = await mountModal({ job: job({ status: 'disputed' }), dispute: REWORK });
  m.click(m.button('Sign with Verus Mobile'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(qrOf(m), undefined);
  assert.match(m.text(), /This phone code is not on this sign-in/);
  const polls = calls.filter((c) => c.url.includes('/dispute-consent/status/')).length;
  fireDoc('visibilitychange');
  await flush();
  assert.equal(calls.filter((c) => c.url.includes('/dispute-consent/status/')).length, polls, 'no more polling');
  routes.length = 0;
  routes.push([/dispute-consent\/challenge$/, challengeReply({ challengeId: 'c3' })]);
  routes.push([/dispute-consent\/status\/c3$/, () => res(401, { error: { code: 'UNAUTHORIZED' } })]);
  m.click(m.button('Show phone code'));
  await flush();
  assert.match(m.text(), /You were signed out/);
});

test('a link past QR capacity shows only the "Open in Verus Mobile" button', async () => {
  const long = `${DEEPLINK}/${'a'.repeat(QR_MAX_CHARS)}`;
  routes.push([/dispute-consent\/challenge$/, challengeReply({ deeplink: long })]);
  routes.push([/dispute-consent\/status\//, ok({ status: 'pending' })]);
  const { m } = await mountModal({ job: job(), dispute: null });
  m.change(m.byLabel('Dispute reason'), REASON);
  m.click(m.button('Sign with Verus Mobile'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(qrOf(m), undefined);
  assert.match(m.text(), /This request is too long for a QR code/);
  assert.equal(m.find((n) => n.type === 'a' && n.props.href === long) != null, true);
  assert.equal(QR_SIZE, 480);
  assert.equal(QR_MAX_CHARS, 1700);
});

test('the outcome mapping, the refused messages and the challenge body', () => {
  assert.equal(disputePhoneOutcome(401, { error: { code: 'INVALID_SIGNATURE' } }, 'file').kind, 'resign');
  assert.equal(disputePhoneOutcome(400, { error: { code: 'EXPIRED' } }, 'file').kind, 'expired');
  assert.equal(disputePhoneOutcome(409, { error: { code: 'INVALID_STATUS' } }, 'file').kind, 'closed');
  assert.equal(disputePhoneOutcome(409, { error: { code: 'OFFER_CHANGED' } }, 'rework_accept').kind, 'closed');
  assert.equal(disputePhoneOutcome(409, { error: { code: 'DISPUTE_CHANGED' } }, 'withdraw').kind, 'closed');
  assert.equal(disputePhoneOutcome(409, { error: { code: 'CHALLENGE_USED' } }, 'withdraw').kind, 'resign');
  assert.equal(disputePhoneOutcome(503, { error: { code: 'VERIFICATION_UNAVAILABLE' } }, 'file').kind, 'retry');
  assert.match(disputePhoneOutcome(409, { error: { code: 'INVALID_STATUS' } }, 'file').message, /can no longer be disputed/);
  assert.match(disputeRefusedMessage('STALLED', 'file'), /nothing was changed/);
  assert.match(disputeRefusedMessage('SELLERS_COMPLAINT', 'withdraw'), /^The seller made this complaint, so you can't take it back\. You can complain yourself/);
  const theirs = { error: { code: 'SELLERS_COMPLAINT', message: 'The seller made this complaint.' } };
  assert.deepEqual(disputePhoneOutcome(409, theirs, 'withdraw'), { kind: 'error', message: theirs.error.message }, 'the server\'s own sentence');
  assert.match(disputeRefusedMessage('HIRE_PAYMENT_UNSETTLED', 'rework_accept'), /hasn't settled/);
  assert.deepEqual(disputeChallengeBody('j', 'file', 'r'), { jobId: 'j', action: 'file', reason: 'r' });
  assert.deepEqual(disputeChallengeBody('j', 'withdraw', 'r'), { jobId: 'j', action: 'withdraw' }, 'a reason only for a filing');
});

test('the panel is a phone-signing screen: it names the switch, and its requests go through utils/disputePhone.js', () => {
  const src = fs.readFileSync('src/components/DisputePhoneSign.jsx', 'utf8');
  assert.match(src, /<ExperimentalDeeplinksNote required/);
  assert.doesNotMatch(src, /fetch\(/);
  assert.match(fs.readFileSync('src/hooks/useDisputePhone.js', 'utf8'), /from '\.\.\/utils\/disputePhone'/);
});

// ── An order for a dataset ──────────────────────────────────────────────────
// What is sold is one fixed edition: it can't be made again, and the server takes no second delivery of it.
test('a dispute about a dataset offers no rework, to neither side; other work keeps it', async () => {
  const named = (m) => { const found = []; m.find((n) => { if (n.type === 'button') found.push(m.textOf(n).trim()); return false; }); return found; };
  for (const [order, rework] of [[job({ status: 'disputed' }), true], [job({ status: 'disputed', sale: { stage: 'released' } }), false]]) {
    const { m } = await mountModal({ job: order, dispute: PENDING, role: 'seller' });
    assert.deepEqual(named(m).filter((name) => ['Refund', 'Rework', 'Reject'].includes(name)), rework ? ['Refund', 'Rework', 'Reject'] : ['Refund', 'Reject']);

    const waits = (await mountModal({ job: order, dispute: PENDING })).m;
    assert.match(waits.text(), rework ? /can respond with a refund, rework offer, or rejection\./ : /can respond with a refund or a rejection\./);

    const offered = (await mountModal({ job: order, dispute: REWORK })).m;
    assert.equal(named(offered).includes('Accept Rework'), rework);
    assert.equal(/rework panel|Sign with Verus Mobile/.test(offered.text()), rework);
    assert.match(offered.text(), /I will redo it/, 'what the seller wrote is there');
  }
});

// ── The keyboard ────────────────────────────────────────────────────────────
test('whoever is typing the reason stays in it while the page reads the job again', async () => {
  const mount = await loadForMount('components/DisputeModal.jsx', { stubs: STUBS });
  const props = () => ({ job: job(), dispute: null, role: 'buyer', onClose() {}, onAction() {} }); // a page draws with a new onClose
  const m = mount(props(), { focus: true });
  mounted.push(m);
  await sleep(80);
  assert.equal(m.focused()?.props.role, 'dialog', 'the window takes the focus when it opens');
  const reason = m.find((n) => n.type === 'textarea');
  m.focusOn(reason);
  m.rerender(props());
  await sleep(80);
  assert.equal(m.focused()?.type, 'textarea');
});
