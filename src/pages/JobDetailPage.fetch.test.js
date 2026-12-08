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
    export function useParams() { return { id: globalThis.__jdpId }; }
    export function useSearchParams() { return [new URLSearchParams(), () => {}]; }
    export function Link(p) { return p.children ?? null; }`,
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__jdpUser }; }',
  'utils/api': 'export function apiFetch(url) { return globalThis.__jdpApi(url); }',
  'lucide-react': 'export function Terminal() { return null; }',
  '/ResolvedId': none, '/JobStepper': none, '/Chat': none, '/AlertBanner': none, '/JobActions': none,
  '/DisputeTimeline': none,
  '/ReviewModal': 'export default function ReviewModal(p) { globalThis.__jdpReviewModal = p; return null; }', '/WorkspacePanel': none, '/GpuRentalAccess': none,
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

const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };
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
