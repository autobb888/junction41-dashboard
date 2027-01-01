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

test('under a delivery stands how long is left: of the time to look at it, and of a rented computer how long it still runs', async () => {
  const left = (ms) => new Date(Date.now() + ms).toISOString();
  const line = async (over) => (await mountActions({ job: job(over), onUpdate() {} })).text().match(/(?:Review window|Time left): (?:Expired|\d+ \w+(?: \d+ (?:h|min|s)\b)*)/g);
  const [runs, isOver] = [{ reviewWindowExpiresAt: left(90.5 * 60_000) }, { reviewWindowExpiresAt: left(-1_000) }];
  assert.deepEqual(await line({ serviceType: 'gpu-rental', ...runs }), ['Time left: 1 h 30 min']);
  // A month in days, and seconds only in the last hour.
  assert.deepEqual(await line({ serviceType: 'gpu-rental', reviewWindowExpiresAt: left((30 * 24 + 5) * 3_600_000 + 30_000) }), ['Time left: 30 days 5 h']);
  assert.match((await line({ reviewWindowExpiresAt: left(10.5 * 60_000) }))[0], /^Review window: 10 min \d+ s$/);
  assert.deepEqual(await line({ serviceType: 'gpu-rental', sellerVerusId: 'iBuyer', buyerVerusId: 'iOther', ...runs }), ['Time left: 1 h 30 min'], 'its seller too');
  // Everything else has its time to look at it. Once that is over, a sentence says so in place of a count.
  for (const serviceType of ['agent', 'api-endpoint', 'dataset', undefined]) {
    assert.deepEqual(await line({ serviceType, ...runs }), ['Review window: 1 h 30 min'], serviceType);
  }
  for (const serviceType of ['gpu-rental', 'agent', 'api-endpoint', 'dataset', undefined]) {
    const m = await mountActions({ job: job({ serviceType, ...isOver }), onUpdate() {} });
    assert.match(m.text(), /The time is over\. If you do nothing, this hire ends by itself\./, serviceType);
    assert.doesNotMatch(m.text(), /Review window|Time left|Expired/, serviceType);
  }
  // No time that can be read: no line.
  for (const reviewWindowExpiresAt of ['soon', null]) assert.equal((await mountActions({ job: job({ reviewWindowExpiresAt }), onUpdate() {} })).text().match(/Review window|NaN/), null);
});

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
  assert.match(m.text(), /You changed the review after the code was drawn, so that code will not be used\. If you already approved it on the phone, show a new code and scan again\./);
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
  assert.doesNotMatch(m.text(), /will not be used/, 'no code was drawn, so no approval can have been lost');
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
  let reviewAsked = 0;
  const props = { job: job(), onUpdate() { updated++; }, onReviewRequested() { reviewAsked++; } };
  const m = await mountActions(props);
  m.click(m.button('Confirm with Verus Mobile'));
  m.click(m.byLabel('2 stars'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(updated, 1, 'the job page is refreshed as soon as the job is complete');
  // The refreshed job is completed; the panel stays to say what happened to the review.
  m.rerender({ ...props, job: job({ status: 'completed' }) });
  assert.match(m.text(), /Job confirmed complete/);
  assert.match(m.text(), /your review was not saved: This job already has a rating/);
  m.click(m.button('Done'));
  assert.equal(m.text(), '', 'Done closes the panel; a completed job shows no actions');
  assert.equal(reviewAsked, 0, 'the job already has a rating: no review window');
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
  assert.equal(updated, 1, 'refreshed at once');
  m.click(m.button('Save the review'));
  await flush();
  assert.equal(confirms().length, 2, 'the retry is the same confirm (the server retries the review alone)');
  assert.equal(updated, 1, 'completing nothing again, it refreshes nothing again');
  assert.doesNotMatch(m.text(), /Job confirmed complete/, 'the review saved: the panel closed');
  assert.equal(reviewAsked, 0);
});

test('fix round 1 (m-2): a review left pending past expiry points to the review window, with no dead "Save" button', async () => {
  routes.push([/complete-consent\/challenge$/, ok({ challengeId: 'c6', deeplink: DEEPLINK, completionMessage: 'J41-COMPLETE|…', reviewMessage: 'J41-REVIEW|…' })]);
  routes.push([/complete-consent\/status\/c6$/, ok({ status: 'awaiting_confirm' })]);
  routes.push([/complete-consent\/confirm\/c6$/, ok({ job: { id: 'j1', status: 'completed' }, review: { state: 'expired', reviewId: null, code: 'EXPIRED' }, updated: false })]);
  let reviewAsked = 0;
  const m = await mountActions({ job: job(), onUpdate() {}, onReviewRequested() { reviewAsked++; } });
  m.click(m.button('Confirm with Verus Mobile'));
  m.click(m.byLabel('4 stars'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.match(m.text(), /The job is complete\. The review was not saved in time: leave it from the review window\./);
  assert.doesNotMatch(m.text(), /Save the review/);
  m.click(m.button('Done'));
  assert.equal(reviewAsked, 1, 'Done opens the review window');
});

test('fix round 1 (I-2): the review cannot be edited while the confirm is in flight, and a successful answer is kept', async () => {
  let release;
  routes.push([/complete-consent\/challenge$/, ok({ challengeId: 'c8', deeplink: DEEPLINK, completionMessage: 'J41-COMPLETE|…', reviewMessage: 'J41-REVIEW|…' })]);
  routes.push([/complete-consent\/status\/c8$/, ok({ status: 'awaiting_confirm' })]);
  routes.push([/complete-consent\/confirm\/c8$/, () => new Promise((r) => { release = () => r(ok({ job: { id: 'j1', status: 'completed' }, review: { state: 'recorded', reviewId: 'r8' }, updated: true })()); })]);
  let updated = 0;
  let reviewAsked = 0;
  const m = await mountActions({ job: job(), onUpdate() { updated++; }, onReviewRequested() { reviewAsked++; } });
  m.click(m.button('Confirm with Verus Mobile'));
  m.click(m.byLabel('3 stars'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.match(m.text(), /Confirming…/);
  assert.equal(m.byLabel('5 stars').props.disabled, true, 'stars are locked while confirming');
  assert.equal(m.byLabel('Review note').props.disabled, true, 'the note is locked while confirming');
  assert.equal(m.button('No review').props.disabled, true);
  // Even if an edit got through (the harness clicks a disabled button), the answer that comes back is kept.
  m.click(m.byLabel('5 stars'));
  assert.ok(qrOf(m), 'an edit that got through does not take the code down mid-confirm');
  assert.doesNotMatch(m.text(), /will not be used/);
  release();
  await flush();
  assert.equal(updated, 1, 'the completed job is refreshed');
  assert.equal(reviewAsked, 0, 'the review was saved');
  assert.doesNotMatch(m.text(), /will not be used/, 'no claim that nothing was confirmed');
  assert.doesNotMatch(m.text(), /Confirming…/, 'not stuck on saving');
});

test('fix round 1 (m-1): a code from another sign-in (404) stops the polling; a stalled confirm says nothing was completed', async () => {
  routes.push([/complete-consent\/challenge$/, ok({ challengeId: 'c2', deeplink: DEEPLINK, completionMessage: 'J41-COMPLETE|…', reviewMessage: null })]);
  routes.push([/complete-consent\/status\/c2$/, () => res(404, { error: { code: 'NOT_FOUND' } })]);
  const m = await mountActions({ job: job(), onUpdate() {} });
  m.click(m.button('Confirm with Verus Mobile'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(qrOf(m), undefined, 'the code is taken down');
  assert.match(m.text(), /This phone code is not on this sign-in\. Show a new phone code\./);
  const polls = calls.filter((c) => c.url.includes('/complete-consent/status/')).length;
  fireDoc('visibilitychange');
  await flush();
  assert.equal(calls.filter((c) => c.url.includes('/complete-consent/status/')).length, polls, 'no more polling');

  routes.length = 0;
  routes.push([/complete-consent\/challenge$/, ok({ challengeId: 'c1', deeplink: DEEPLINK, completionMessage: 'J41-COMPLETE|…', reviewMessage: null })]);
  routes.push([/complete-consent\/status\/c1$/, ok({ status: 'refused', code: 'STALLED' })]);
  m.click(m.button('Show phone code'));
  await flush();
  assert.match(m.text(), /That confirm stopped before it finished, and nothing was completed\. Show a new phone code and approve it again\./);
});

test('fix round 1 (m-1): signed out (401) stops the polling and says so', async () => {
  routes.push([/complete-consent\/challenge$/, ok({ challengeId: 'c2', deeplink: DEEPLINK, completionMessage: 'J41-COMPLETE|…', reviewMessage: null })]);
  routes.push([/complete-consent\/status\/c2$/, () => res(401, { error: { code: 'UNAUTHORIZED' } })]);
  const m = await mountActions({ job: job(), onUpdate() {} });
  m.click(m.button('Confirm with Verus Mobile'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.match(m.text(), /You were signed out\. Sign in again, then show a new phone code\./);
  assert.equal(qrOf(m), undefined);
});

test('fix round 1 (m-7): a shielded hire offers "prose public", as the review window does; it is sent only there', async () => {
  routes.push([/complete-consent\/challenge$/, ok({ challengeId: 'c1', deeplink: DEEPLINK, completionMessage: 'J41-COMPLETE|…', reviewMessage: 'J41-REVIEW|…' })]);
  routes.push([/complete-consent\/status\//, ok({ status: 'pending' })]);
  const plain = await mountActions({ job: job(), onUpdate() {} });
  plain.click(plain.button('Confirm with Verus Mobile'));
  plain.click(plain.byLabel('4 stars'));
  assert.equal(plain.find((n) => n.type === 'input' && n.props.type === 'checkbox'), undefined, 'not offered on a transparent hire');
  plain.click(plain.button('Show phone code'));
  await flush();
  assert.deepEqual(challenges()[0].body, { jobId: 'j1', review: { rating: 4 } });

  const m = await mountActions({ job: job({ payment: { verified: true, txid: 't', platformFeeTxid: 'f', kind: 'shielded' } }), onUpdate() {} });
  m.click(m.button('Confirm with Verus Mobile'));
  m.click(m.byLabel('4 stars'));
  const toggle = m.find((n) => n.type === 'input' && n.props.type === 'checkbox');
  assert.ok(toggle, 'offered on a shielded hire');
  assert.equal(toggle.props.checked, true, 'public by default, as in the review window');
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(challenges()[1].body, { jobId: 'j1', review: { rating: 4, prosePublic: true } });
  m.act(() => toggle.props.onChange({ target: { checked: false } }));
  await flush();
  assert.equal(qrOf(m), undefined, 'changing it takes the code down');
  assert.match(m.text(), /Stars only/);
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(challenges()[2].body, { jobId: 'j1', review: { rating: 4, prosePublic: false } });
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
  assert.deepEqual(completeChallengeBody('j', { rating: 3, prosePublic: false }), { jobId: 'j', review: { rating: 3 } }, 'prose flag only on a shielded hire');
  assert.deepEqual(completeChallengeBody('j', { rating: 3, prosePublic: false, shielded: true }), { jobId: 'j', review: { rating: 3, prosePublic: false } });
});

test('the panel is a phone-signing screen: it names the switch, and its requests go through utils/completePhone.js', () => {
  const src = fs.readFileSync('src/components/CompletePhoneSign.jsx', 'utf8');
  assert.match(src, /<ExperimentalDeeplinksNote required/);
  assert.doesNotMatch(src, /fetch\(/);
  assert.match(fs.readFileSync('src/hooks/useCompletePhone.js', 'utf8'), /from '\.\.\/utils\/completePhone'/);
});

test('the yes to something rented that runs ends it: that stands beside both buttons before one is pressed, they say what they do, and they come last', async () => {
  const buttons = (m) => m.hosts().filter((n) => n.type === 'button').map((n) => m.textOf(n).trim());
  for (const [serviceType, ends, [now, phone], scan] of [
    ['gpu-rental', /If you end the rental now, what is left of the time isn't paid back\. You don't have to: it ends by itself when the time is over\./, ['End the rental now', 'End it with Verus Mobile'], /End the rental with Verus Mobile.*One scan ends the rental\./s],
    ['api-endpoint', /If you stop using the model, this hire ends: it takes no more of your calls, and what is left of what you paid isn't paid back\./, ['Stop using the model', 'Stop with Verus Mobile'], /Stop using the model with Verus Mobile.*One scan ends your use of the model\./s],
  ]) {
    for (const status of ['in_progress', 'delivered']) {
      const m = await mountActions({ job: job({ serviceType, status }), onUpdate() {} });
      assert.match(m.text(), ends);
      assert.deepEqual(buttons(m).filter((name) => /^(Dispute|Confirm|End|Stop)/.test(name)), ['Dispute', now, phone], `${serviceType} ${status}`);
      assert.match(m.button(now).props.className, /btn-secondary/);
      m.click(m.button(phone));
      assert.match(m.text(), ends);
      assert.match(m.text(), scan);
      assert.doesNotMatch(m.text(), /confirms the work|Confirm complete|confirm only/);
      m.unmount();
    }
    const seller = await mountActions({ job: job({ serviceType, buyerVerusId: 'iOther', sellerVerusId: 'iBuyer' }), onUpdate() {} });
    assert.doesNotMatch(seller.text(), ends);
    const over = await mountActions({ job: job({ serviceType, status: 'delivered', reviewWindowExpiresAt: new Date(Date.now() - 60_000).toISOString() }), onUpdate() {} });
    assert.ok(over.button('Confirm Complete'), 'nothing is left that it would end');
    assert.doesNotMatch(over.text(), ends);
  }
  const work = await mountActions({ job: job(), onUpdate() {} });
  assert.doesNotMatch(work.text(), /rental|the model,/);
  assert.match(work.button('Confirm Complete').props.className, /btn-primary/);
  assert.ok(buttons(work).indexOf('Confirm Complete') < buttons(work).indexOf('Dispute'));
  work.click(work.button('Confirm with Verus Mobile'));
  assert.match(work.text(), /One scan confirms the work was delivered\./);
});
