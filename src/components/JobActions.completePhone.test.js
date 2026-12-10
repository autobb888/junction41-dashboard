// Follow-up Task 7: "Confirm with Verus Mobile" beside Confirm Complete (delivered and in progress). Mounted through
// JobActions the way a buyer drives it, reading what it sends to the API:
//  - a phone code is drawn only on "Show phone code"; no star is chosen for the buyer, and stars are optional;
//  - with stars, the challenge carries the review, so one scan confirms and reviews;
//  - changing the stars or the note takes a drawn code down and says so;
//  - once the phone has signed, the browser confirms; a saved review means no review window afterwards;
//  - the panel names the experimental-deeplinks switch.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadForMount } from '../test-utils/mountHooks.js';
import { completePhoneOutcome, completeChallengeBody } from '../utils/completePhone.js';

const DEEPLINK = 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc';
const NOTE = /On the phone, turn on Wallet Settings → General Settings → Enable experimental deeplinks ?\./;
const QR_STUB = "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value, title: p.title }); }";
const none = 'export default function Stub() { return null; }';
const STUBS = {
  'context/AuthContext': "export function useAuth() { return { user: { identityName: 'buyer', verusId: 'iBuyer' } }; }",
  'react-qr-code': QR_STUB, './CopyButton': none, './DisputeModal': none, './DeliveryPanel': none, './ExtensionPayGate': none,
  './SignCopyButtons': none,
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
// apiFetch hands a GET's caller res.clone(); a stand-in response clones to itself.
const res = (status, body) => { const r = { ok: status < 400, status, headers: { get: () => null }, json: async () => body, clone: () => r }; return r; };
const ok = (data) => () => res(200, { data });
const challenges = () => calls.filter((c) => c.url.endsWith('/v1/jobs/complete-consent/challenge'));
const confirms = () => calls.filter((c) => c.url.includes('/v1/jobs/complete-consent/confirm/'));
const qrOf = (m) => m.find((n) => n.type === 'svg' && n.props['data-qr']);

const job = (over = {}) => ({
  id: 'j1', jobHash: 'hash-1', status: 'delivered', buyerVerusId: 'iBuyer', sellerVerusId: 'iSeller',
  currency: 'VRSCTEST', amount: 5, payment: { verified: true, txid: 't', platformFeeTxid: 'f' }, ...over,
});

async function mountActions(props) {
  const mount = await loadForMount('components/JobActions.jsx', { stubs: STUBS });
  const m = mount(props);
  mounted.push(m);
  await flush();
  return m;
}

test('delivered and in progress: the buyer sees "Confirm with Verus Mobile"; the seller and other statuses do not', async () => {
  for (const status of ['delivered', 'in_progress']) {
    const m = await mountActions({ job: job({ status }), onUpdate() {} });
    assert.match(m.text(), /Confirm with Verus Mobile/, status);
  }
  const seller = await mountActions({ job: job({ buyerVerusId: 'iOther', sellerVerusId: 'iBuyer' }), onUpdate() {} });
  assert.doesNotMatch(seller.text(), /Confirm with Verus Mobile/);
  for (const status of ['requested', 'accepted', 'completed', 'disputed']) {
    const m = await mountActions({ job: job({ status }), onUpdate() {} });
    assert.doesNotMatch(m.text(), /Confirm with Verus Mobile/, status);
  }
});

test('opening the panel asks for nothing; no star is chosen; the switch is named; the code comes on "Show phone code"', async () => {
  routes.push([/complete-consent\/challenge$/, ok({ challengeId: 'c1', deeplink: DEEPLINK, completionMessage: 'J41-COMPLETE|Job:hash-1|Ts:1|I confirm the work has been delivered satisfactorily.', reviewMessage: null })]);
  routes.push([/complete-consent\/status\//, ok({ status: 'pending' })]);
  const m = await mountActions({ job: job(), onUpdate() {} });
  m.click(m.button('Confirm with Verus Mobile'));
  await sleep(50);
  await flush();
  assert.equal(challenges().length, 0, 'opening the panel issues no challenge');
  assert.equal(m.hosts().filter((n) => n.type === 'button' && m.textOf(n) === '★').length, 0, 'no star is filled');
  assert.match(m.text(), NOTE);
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(challenges().length, 1);
  assert.deepEqual(challenges()[0].body, { jobId: 'j1' }, 'no stars: confirm only');
  assert.equal(qrOf(m)?.props['data-qr'], DEEPLINK);
  assert.equal(qrOf(m).props.title, 'Confirm complete QR');
  assert.match(m.text(), /J41-COMPLETE\|Job:hash-1/);
});

test('with stars: the challenge carries the review; an edit takes the code down and says so; a second ask is the second code', async () => {
  let n = 0;
  routes.push([/complete-consent\/challenge$/, (_u, body) => { n++; return ok({ challengeId: `c${n}`, deeplink: `${DEEPLINK}${n}`, completionMessage: 'J41-COMPLETE|…', reviewMessage: body.review ? 'J41-REVIEW|…' : null })(); }]);
  routes.push([/complete-consent\/status\//, ok({ status: 'pending' })]);
  const m = await mountActions({ job: job(), onUpdate() {} });
  m.click(m.button('Confirm with Verus Mobile'));
  m.click(m.byLabel('4 stars'));
  m.change(m.byLabel('Review note'), '  good work ');
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(challenges()[0].body, { jobId: 'j1', review: { rating: 4, message: 'good work' } });
  assert.equal(qrOf(m)?.props['data-qr'], `${DEEPLINK}1`);
  assert.match(m.text(), /J41-REVIEW/);

  m.click(m.byLabel('5 stars'));
  await flush();
  assert.equal(qrOf(m), undefined, 'changing the stars takes the code down');
  m.click(m.byLabel('4 stars'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(challenges().length, 2);
  m.change(m.byLabel('Review note'), 'great work');
  await flush();
  assert.equal(qrOf(m), undefined, 'a code that no longer matches is taken down');
  assert.match(m.text(), /You changed the review after the code was drawn\. If you already approved it on the phone, nothing was confirmed\./);
  assert.equal(challenges().length, 2, 'an edit issues nothing');
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(challenges().length, 3);
  assert.deepEqual(challenges()[2].body, { jobId: 'j1', review: { rating: 4, message: 'great work' } });

  m.click(m.button('No review'));
  await flush();
  assert.equal(qrOf(m), undefined, 'dropping the stars takes the code down too');
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(challenges()[3].body, { jobId: 'j1' });
});

test('an edit while the code is being prepared: the late answer is not drawn, and the button works again', async () => {
  let release;
  let n = 0;
  routes.push([/complete-consent\/challenge$/, () => {
    n++;
    const reply = ok({ challengeId: `c${n}`, deeplink: `${DEEPLINK}${n}`, completionMessage: 'J41-COMPLETE|…', reviewMessage: 'J41-REVIEW|…' })();
    return n === 1 ? new Promise((r) => { release = () => r(reply); }) : reply;
  }]);
  routes.push([/complete-consent\/status\//, ok({ status: 'pending' })]);
  const m = await mountActions({ job: job(), onUpdate() {} });
  m.click(m.button('Confirm with Verus Mobile'));
  m.click(m.byLabel('3 stars'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.match(m.text(), /Preparing the phone code…/);
  m.change(m.byLabel('Review note'), 'changed my mind');
  release();
  await flush();
  assert.equal(qrOf(m), undefined, 'the answer to the old request is not drawn');
  assert.doesNotMatch(m.text(), /nothing was confirmed/, 'no code was drawn, so no approval can have been lost');
  const b = m.button('Show phone code');
  assert.ok(!b.props.disabled, 'the button works again');
  m.click(b);
  await flush();
  assert.equal(challenges().length, 2);
  assert.equal(challenges()[1].body.review.message, 'changed my mind');
  assert.equal(qrOf(m)?.props['data-qr'], `${DEEPLINK}2`);
});

test('once the phone signs, the browser confirms; a saved review means no review window afterwards', async () => {
  let status = 'pending';
  routes.push([/complete-consent\/challenge$/, ok({ challengeId: 'c9', deeplink: DEEPLINK, completionMessage: 'J41-COMPLETE|…', reviewMessage: 'J41-REVIEW|…' })]);
  routes.push([/complete-consent\/status\/c9$/, () => ok({ status })()]);
  routes.push([/complete-consent\/confirm\/c9$/, ok({ job: { id: 'j1', status: 'completed' }, review: { state: 'recorded', reviewId: 'r1' }, updated: true })]);
  let updated = 0;
  let reviewAsked = 0;
  const m = await mountActions({ job: job(), onUpdate() { updated++; }, onReviewRequested() { reviewAsked++; } });
  m.click(m.button('Confirm with Verus Mobile'));
  m.click(m.byLabel('5 stars'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(confirms().length, 0, 'nothing is confirmed before the phone signs');
  status = 'awaiting_confirm';
  fireDoc('visibilitychange');
  await flush();
  assert.equal(confirms().length, 1, JSON.stringify(calls.map((c) => c.url)));
  assert.equal(confirms()[0].method, 'POST');
  assert.equal(updated, 1);
  assert.equal(reviewAsked, 0, 'the review was saved in the same scan');
  assert.equal(calls.filter((c) => c.url.endsWith('/v1/jobs/j1/complete')).length, 0, 'the desktop route is not used');
});

test('confirm only: the review window opens afterwards, as after the desktop confirm', async () => {
  routes.push([/complete-consent\/challenge$/, ok({ challengeId: 'c7', deeplink: DEEPLINK, completionMessage: 'J41-COMPLETE|…', reviewMessage: null })]);
  routes.push([/complete-consent\/status\/c7$/, ok({ status: 'awaiting_confirm' })]);
  routes.push([/complete-consent\/confirm\/c7$/, ok({ job: { id: 'j1', status: 'completed' }, review: null, updated: true })]);
  let reviewAsked = 0;
  const m = await mountActions({ job: job({ status: 'in_progress' }), onUpdate() {}, onReviewRequested() { reviewAsked++; } });
  m.click(m.button('Confirm with Verus Mobile'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(confirms().length, 1);
  assert.equal(reviewAsked, 1);
});

test('a refused review: the job is complete and the panel says why, until the buyer moves on', async () => {
  routes.push([/complete-consent\/challenge$/, ok({ challengeId: 'c5', deeplink: DEEPLINK, completionMessage: 'J41-COMPLETE|…', reviewMessage: 'J41-REVIEW|…' })]);
  routes.push([/complete-consent\/status\/c5$/, ok({ status: 'awaiting_confirm' })]);
  routes.push([/complete-consent\/confirm\/c5$/, ok({ job: { id: 'j1', status: 'completed' }, review: { state: 'refused', code: 'RATING_ALREADY_SET', message: 'This job already has a rating. A later submit cannot replace it' }, updated: true })]);
  let updated = 0;
  const m = await mountActions({ job: job(), onUpdate() { updated++; }, onReviewRequested() {} });
  m.click(m.button('Confirm with Verus Mobile'));
  m.click(m.byLabel('2 stars'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.match(m.text(), /Job confirmed complete/);
  assert.match(m.text(), /your review was not saved: This job already has a rating/);
  assert.equal(updated, 0, 'the panel stays until the buyer reads it');
  m.click(m.button('Done'));
  assert.equal(updated, 1);
});

test('a review the server could not save just now: the job is complete, "Save the review" confirms again, then the panel closes', async () => {
  let n = 0;
  routes.push([/complete-consent\/challenge$/, ok({ challengeId: 'c4', deeplink: DEEPLINK, completionMessage: 'J41-COMPLETE|…', reviewMessage: 'J41-REVIEW|…' })]);
  routes.push([/complete-consent\/status\/c4$/, () => ok({ status: n === 0 ? 'awaiting_confirm' : 'completed' })()]);
  routes.push([/complete-consent\/confirm\/c4$/, () => {
    n++;
    return ok(n === 1
      ? { job: { id: 'j1', status: 'completed' }, review: { state: 'pending', code: 'RPC_UNAVAILABLE', message: 'Backend RPC unavailable, retry' }, updated: true }
      : { job: { id: 'j1', status: 'completed' }, review: { state: 'recorded', reviewId: 'r2' }, updated: false })();
  }]);
  let updated = 0;
  let reviewAsked = 0;
  const m = await mountActions({ job: job(), onUpdate() { updated++; }, onReviewRequested() { reviewAsked++; } });
  m.click(m.button('Confirm with Verus Mobile'));
  m.click(m.byLabel('3 stars'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.match(m.text(), /The job is complete\. The review could not be saved just now\./);
  assert.equal(updated, 0);
  m.click(m.button('Save the review'));
  await flush();
  assert.equal(confirms().length, 2, 'the retry is the same confirm (the server retries the review alone)');
  assert.equal(updated, 1);
  assert.equal(reviewAsked, 0);
});

test('a job that can no longer be confirmed: the code comes down and the panel says so', async () => {
  routes.push([/complete-consent\/challenge$/, ok({ challengeId: 'c3', deeplink: DEEPLINK, completionMessage: 'J41-COMPLETE|…', reviewMessage: null })]);
  routes.push([/complete-consent\/status\/c3$/, ok({ status: 'awaiting_confirm' })]);
  routes.push([/complete-consent\/confirm\/c3$/, () => res(409, { error: { code: 'INVALID_STATUS', message: 'Cannot complete job in status: disputed' } })]);
  const m = await mountActions({ job: job(), onUpdate() {} });
  m.click(m.button('Confirm with Verus Mobile'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(qrOf(m), undefined);
  assert.match(m.text(), /This job can no longer be confirmed/);
});

test('the outcome mapping and the challenge body', () => {
  assert.equal(completePhoneOutcome(401, { error: { code: 'TERMS_MISMATCH' } }).kind, 'resign');
  assert.equal(completePhoneOutcome(400, { error: { code: 'EXPIRED' } }).kind, 'expired');
  assert.equal(completePhoneOutcome(409, { error: { code: 'INVALID_STATUS' } }).kind, 'closed');
  assert.equal(completePhoneOutcome(409, { error: { code: 'STATE_CONFLICT' } }).kind, 'closed');
  assert.equal(completePhoneOutcome(409, { error: { code: 'RATING_ALREADY_SET' } }).kind, 'rated');
  assert.equal(completePhoneOutcome(503, { error: { code: 'VERIFICATION_UNAVAILABLE' } }).kind, 'retry');
  assert.deepEqual(completeChallengeBody('j', {}), { jobId: 'j' });
  assert.deepEqual(completeChallengeBody('j', { rating: 0, message: 'x' }), { jobId: 'j' }, 'no stars, no review');
  assert.deepEqual(completeChallengeBody('j', { rating: 3, message: '   ' }), { jobId: 'j', review: { rating: 3 } });
});

test('the panel is a phone-signing screen: it names the switch, and its requests go through utils/completePhone.js', () => {
  const src = fs.readFileSync('src/components/CompletePhoneSign.jsx', 'utf8');
  assert.match(src, /<ExperimentalDeeplinksNote required/);
  assert.doesNotMatch(src, /fetch\(/);
  assert.match(fs.readFileSync('src/hooks/useCompletePhone.js', 'utf8'), /from '\.\.\/utils\/completePhone'/);
});
