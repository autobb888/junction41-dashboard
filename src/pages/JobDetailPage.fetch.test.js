// Final fix wave, the real job page in the hooks stand-in (mountHooks.js), children stubbed:
//  - lane C M1: the review is fetched on the first load and when the status changes, not on
//    every poll tick (the 5 s and 30 s polls each refetched it).
//  - lane C M2: an older fetchJob response never overwrites a newer one (the polls and the chat
//    callback overlap), and a response for the previous job id is dropped.
//  - lane C I1: a hire the session clock closed says "Session ended at its listed length." where
//    the Delivery card would be (a clock close has no delivery hash, so there is none).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount, installFakeTimers } from '../test-utils/mountHooks.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'react-router-dom': `
    export function Navigate() { return null; }
    export function useParams() { return { id: globalThis.__jdpId }; }
    export function useSearchParams() { return [new URLSearchParams(), () => {}]; }
    export function Link(p) { return p.children ?? null; }`,
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__jdpUser }; }',
  'utils/api': 'export function apiFetch(url) { return globalThis.__jdpApi(url); }',
  'lucide-react': ['AlertTriangle', 'Terminal', 'Lock', 'LockOpen'].map((n) => `export function ${n}() { return null; }`).join('\n'),
  '/ResolvedId': none, '/JobStepper': none, '/Chat': none, '/AlertBanner': none, '/JobActions': none,
  '/DisputeTimeline': none,
  '/ReviewModal': 'export default function ReviewModal(p) { globalThis.__jdpReviewModal = p; return null; }', '/WorkspacePanel': none, '/GpuRentalAccess': 'export default function GpuRentalAccess(p) { globalThis.__jdpRental = p.jobId; return null; }',
  '/JobSessionLine': none,
};

let calls;
let clock;
let mounted;
beforeEach(() => {
  calls = [];
  mounted = [];
  // The page's 5 s poll is a real interval otherwise: a failing assertion would leave it running.
  clock = installFakeTimers(Date.parse('2026-12-08T10:00:00Z'));
  globalThis.__jdpId = 'j1';
  globalThis.__jdpUser = { verusId: 'iBuyer', identityName: 'buyer' };
  globalThis.__jdpApi = (url) => new Promise((resolve) => { calls.push({ url, resolve, answered: false }); });
});

afterEach(() => {
  for (const m of mounted) { if (m.mounted) m.unmount(); }
  clock.restore();
});

const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
const jobBody = (status, over = {}) => ({ data: { id: 'j1', jobHash: 'hash1', status, buyerVerusId: 'iBuyer', sellerVerusId: 'iSeller', amount: 1, currency: 'VRSC', timestamps: {}, ...over } });
const jobCalls = () => calls.filter((c) => c.url.startsWith('/v1/jobs/'));
const reviewCalls = () => calls.filter((c) => c.url.startsWith('/v1/reviews/job/'));
const pendingJob = () => jobCalls().filter((c) => !c.answered);
async function answer(call, body) {
  call.answered = true;
  call.resolve({ ok: true, status: 200, json: async () => body });
  await flush();
}
async function answerPendingReviews() {
  for (const c of reviewCalls().filter((r) => !r.answered)) await answer(c, { data: null });
}

async function mountPage(first) {
  const mount = await loadForMount('pages/JobDetailPage.jsx', { stubs: STUBS });
  const m = mount({});
  mounted.push(m);
  await flush();
  for (const c of pendingJob()) await answer(c, first);
  await answerPendingReviews();
  return m;
}

test('M1: the review is fetched on the first load and on a status change, not on each poll tick', async () => {
  {
    const m = await mountPage(jobBody('delivered'));
    assert.equal(reviewCalls().length, 1, 'first load');
    for (let i = 0; i < 3; i++) {
      clock.advance(5000);
      await flush();
      for (const c of pendingJob()) await answer(c, jobBody('delivered'));
    }
    assert.equal(jobCalls().length, 4, 'one on load, then three ticks');
    assert.equal(reviewCalls().length, 1, 'no review fetch on a tick with the same status');
    clock.advance(5000);
    await flush();
    for (const c of pendingJob()) await answer(c, jobBody('completed'));
    assert.equal(reviewCalls().length, 2, 'the status changed');
    m.unmount();
  }
});

test('M1: submitting a review refetches it, though the status stays the same', async () => {
  {
    // A paid job: an unpaid one offers no review (task 6 fix round 1, I-5).
    const paid = { payment: { verified: true } };
    const m = await mountPage(jobBody('completed', paid));
    assert.equal(reviewCalls().length, 1);
    m.click(m.button(/Leave a Review/));
    globalThis.__jdpReviewModal.onSubmitted();
    await flush();
    for (const c of pendingJob()) await answer(c, jobBody('completed', paid));
    assert.equal(reviewCalls().length, 2);
    m.unmount();
  }
});

test('M2: an older response that lands after a newer one is dropped', async () => {
  {
    const m = await mountPage(jobBody('delivered'));
    clock.advance(5000);
    await flush();
    clock.advance(5000);
    await flush();
    const [older, newer] = pendingJob();
    assert.ok(older && newer, 'two fetches in flight');
    await answer(newer, jobBody('completed'));
    assert.match(m.text(), /completed/);
    await answer(older, jobBody('delivered'));
    assert.match(m.text(), /completed/, 'the older answer must not put the job back to delivered');
    assert.doesNotMatch(m.text(), /\bdelivered\b/);
    m.unmount();
  }
});

test('M2: an older response that lands first is still shown until the newer one lands', async () => {
  {
    const m = await mountPage(jobBody('delivered'));
    clock.advance(5000);
    await flush();
    clock.advance(5000);
    await flush();
    const [older, newer] = pendingJob();
    await answer(older, jobBody('rework'));
    assert.match(m.text(), /rework/);
    await answer(newer, jobBody('completed'));
    assert.match(m.text(), /completed/);
    m.unmount();
  }
});

test('M2: after the page moves to another job, a late answer for the previous one is dropped', async () => {
  const mount = await loadForMount('pages/JobDetailPage.jsx', { stubs: STUBS });
  const m = mount({});
  mounted.push(m);
  await flush();
  const forJ1 = pendingJob();
  globalThis.__jdpId = 'j2';
  m.rerender({});
  await flush();
  const forJ2 = pendingJob().filter((c) => !forJ1.includes(c));
  assert.ok(forJ2.length > 0 && forJ2.every((c) => c.url === '/v1/jobs/j2'));
  for (const c of forJ2) await answer(c, jobBody('in_progress', { id: 'j2' }));
  await answerPendingReviews();
  for (const c of forJ1) await answer(c, jobBody('delivered', { id: 'j1' }));
  await answerPendingReviews();
  assert.match(m.text(), /j2/);
  assert.doesNotMatch(m.text(), /\bj1\b/);
  m.unmount();
});

test('M2: a poll still running for the previous job (its interval outlives the id change) is dropped', async () => {
  {
    const m = await mountPage(jobBody('delivered'));
    globalThis.__jdpId = 'j2';
    m.rerender({});
    await flush();
    const forJ2 = pendingJob();
    assert.ok(forJ2.length > 0 && forJ2.every((c) => c.url === '/v1/jobs/j2'));
    // The 5 s poll was set up for j1 and is not reset until j2 loads: it fetches j1 again.
    clock.advance(5000);
    await flush();
    const late = pendingJob().filter((c) => !forJ2.includes(c));
    assert.deepEqual(late.map((c) => c.url), ['/v1/jobs/j1']);
    // j2 lands, then the later-started j1 poll: a newer number, but for a job the page left.
    for (const c of forJ2) await answer(c, jobBody('in_progress', { id: 'j2' }));
    await answerPendingReviews();
    assert.match(m.text(), /j2/);
    await answer(late[0], jobBody('delivered', { id: 'j1' }));
    await answerPendingReviews();
    assert.match(m.text(), /j2/);
    assert.doesNotMatch(m.text(), /\bj1\b/, 'the old job must not come back');
    m.unmount();
  }
});

test('M1: moving to another job fetches its review, though the status is the same', async () => {
  {
    const m = await mountPage(jobBody('delivered'));
    assert.deepEqual(reviewCalls().map((c) => c.url), ['/v1/reviews/job/hash1']);
    globalThis.__jdpId = 'j2';
    m.rerender({});
    await flush();
    for (const c of pendingJob()) await answer(c, jobBody('delivered', { id: 'j2', jobHash: 'hash2' }));
    assert.deepEqual(reviewCalls().map((c) => c.url), ['/v1/reviews/job/hash1', '/v1/reviews/job/hash2']);
    m.unmount();
  }
});

test('I1: a hire the clock closed says the session ended, for the buyer and the seller', async () => {
  const session = { minutes: 60, startedAt: '2026-12-08T09:00:00Z', endsAt: '2026-12-08T10:00:00Z', graceEndsAt: '2026-12-08T10:10:00Z' };
  const buyer = await mountPage(jobBody('delivered', { session: { ...session, closedByClock: true } }));
  assert.match(buyer.text(), /Session ended at its listed length\. Review what you received, then confirm, reject or dispute it in Job Actions below\./);
  buyer.unmount();
  globalThis.__jdpUser = { verusId: 'iSeller', identityName: 'seller' };
  calls = [];
  const seller = await mountPage(jobBody('delivered', { session: { ...session, closedByClock: true } }));
  assert.match(seller.text(), /Session ended at its listed length\. Waiting for the buyer to confirm, reject or dispute\./);
  seller.unmount();
  for (const s of [{ ...session, closedByClock: false }, session]) {
    calls = [];
    const m = await mountPage(jobBody('delivered', { session: s }));
    assert.doesNotMatch(m.text(), /Session ended at its listed length/);
    m.unmount();
  }
});

test('the login to a rented computer is asked of Junction41 only for a hire that Junction41 can read', async () => {
  for (const [more, asks] of [[{}, 'j1'], [{ sealed: { v: 2 } }, null]]) {
    globalThis.__jdpRental = null;
    const m = await mountPage(jobBody('in_progress', { serviceType: 'gpu-rental', ...more }));
    assert.equal(globalThis.__jdpRental, asks);
    m.unmount();
  }
});
