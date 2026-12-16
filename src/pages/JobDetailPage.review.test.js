// Task 6 fix round 1 (I-5, M-1, M-3, M-4): the job page's review window and SovData card, mounted.
//  - The window opens by itself only on a paid job whose outcome is not cancelled or disputed (I-5). An unpaid job
//    offers no review at all; a paid disputed job keeps the button.
//  - A review lookup that failed does not count as "no review" (M-3).
//  - JobActions' and Chat's onReviewRequested open the window (cfaee9b wiring, M-4).
//  - The SovData card reads the seller's answer and speaks to whoever is viewing (M-1).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { shortTime } from '../utils/date.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'react-router-dom': `
    import { createElement } from 'react';
    export function Navigate() { return null; }
    export function useParams() { return { id: 'j1' }; }
    export function useSearchParams() { return [new URLSearchParams(''), () => {}]; }
    export function Link(p) { return createElement('a', { href: p.to }, p.children); }`,
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__viewer }; }',
  'utils/api': 'export async function apiFetch(url, init) { return globalThis.fetch(url, init); }',
  '/ReviewModal': `
    import { createElement } from 'react';
    export default function ReviewModal(p) { globalThis.__review = p; return p.hidden ? null : createElement('div', { 'data-review': 'open' }, 'REVIEW-WINDOW-OPEN'); }`,
  '/JobActions': 'export default function JobActions(p) { globalThis.__jobActions = p; return null; }',
  '/Chat': 'export default function Chat(p) { globalThis.__chat = p; return null; }',
  '/DisputeTimeline': none, '/WorkspacePanel': none, '/GpuRentalAccess': none, '/JobSessionLine': none,
  '/AuthenticityCard': none, '/AlertBanner': none, '/JobStepper': none, '/ResolvedId': none,
  '/StrongLanguage': 'export default function StrongLanguage(p) { return p.children ?? p.text ?? null; }',
  'lucide-react': none.replace('export default function Stub', 'export function Terminal'),
};

const BUYER = { verusId: 'iBuyer', identityName: 'buyer' };
const SELLER = { verusId: 'iSeller', identityName: 'seller' };
let routes;
let mounted;
beforeEach(() => {
  routes = [];
  mounted = [];
  globalThis.__viewer = BUYER;
  globalThis.__review = undefined;
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' }, scrollTo() {} };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } };
  globalThis.fetch = async (url) => {
    for (const [re, reply] of routes) if (re.test(String(url))) return reply();
    return { ok: false, status: 404, json: async () => ({}) };
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });

const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
const json = (status, body) => () => ({ ok: status < 400, status, json: async () => body });
const paid = { verified: true, txid: 't', platformFeeTxid: 'f', kind: 'transparent' };
const baseJob = (over = {}) => ({
  id: 'j1', jobHash: 'hash-1', status: 'completed', buyerVerusId: 'iBuyer', sellerVerusId: 'iSeller',
  amount: 5, currency: 'VRSCTEST', description: 'Work', payment: paid, timestamps: { requested: '2026-12-01T00:00:00Z' }, ...over,
});

async function page(job, { review = json(404, {}) } = {}) {
  routes.push([/\/v1\/jobs\/j1$/, json(200, { data: job })]);
  routes.push([/\/v1\/reviews\/job\//, review]);
  const mount = await loadForMount('pages/JobDetailPage.jsx', { stubs: STUBS });
  const m = mount({});
  mounted.push(m);
  await flush();
  return m;
}
const windowOpen = (m) => /REVIEW-WINDOW-OPEN/.test(m.text());

test('I-5: a paid, finished job opens the review window by itself, with no stars chosen for the buyer', async () => {
  const m = await page(baseJob());
  assert.ok(windowOpen(m), m.text());
  assert.equal(globalThis.__review.canSubmit, true);
  const d = await page(baseJob({ status: 'delivered' }));
  assert.ok(windowOpen(d));
});

test('I-5: an unpaid cancelled job never opens the window and offers no review', async () => {
  const m = await page(baseJob({ status: 'cancelled', payment: { verified: false, txid: null } }));
  assert.ok(!windowOpen(m));
  assert.doesNotMatch(m.text(), /Rate This Experience|Leave a Review/);
});

test('I-5: a paid disputed or cancelled job does not open by itself; its button still opens the window', async () => {
  for (const status of ['disputed', 'cancelled']) {
    const m = await page(baseJob({ status }));
    assert.ok(!windowOpen(m), status);
    m.click(m.button('Rate This Experience'));
    assert.ok(windowOpen(m), `${status}: the button opens it`);
    m.unmount();
  }
});

test('M-3: a review lookup that failed does not count as "no review", so the window stays shut', async () => {
  const m = await page(baseJob(), { review: json(500, {}) });
  assert.ok(!windowOpen(m));
  const e = await page(baseJob(), { review: () => { throw new Error('network'); } });
  assert.ok(!windowOpen(e));
});

test('a job that already has a review does not open the window', async () => {
  const m = await page(baseJob(), { review: json(200, { data: { rating: 4, message: 'ok', reviewerVerusId: 'iBuyer' } }) });
  assert.ok(!windowOpen(m));
});

test('M-4: JobActions and Chat ask for the review through onReviewRequested', async () => {
  const m = await page(baseJob());
  m.act(() => globalThis.__review.onClose());
  assert.ok(!windowOpen(m), 'closing keeps it shut for this visit');
  m.act(() => globalThis.__jobActions.onReviewRequested());
  assert.ok(windowOpen(m), 'Confirm Complete opens it');
  m.act(() => globalThis.__review.onClose());
  m.act(() => globalThis.__chat.onReviewRequested());
  assert.ok(windowOpen(m), 'Chat opens it');
});

test('the seller never gets the review window', async () => {
  globalThis.__viewer = SELLER;
  const m = await page(baseJob());
  assert.ok(!windowOpen(m));
  m.act(() => globalThis.__jobActions.onReviewRequested());
  assert.ok(!windowOpen(m));
});

test('M-1/M-4: the SovData card reads the seller answer, and speaks to the buyer or the seller', async () => {
  routes.push([/\/v1\/jobs\/j1\/dataset-result$/, json(200, { data: { kind: 'counted', question: 'red', matchCount: 3, price: '3', paid: '1' } })]);
  const job = baseJob({ serviceType: 'dataset', datasetTerms: { q: 'red' }, status: 'in_progress', delivery: null });
  const b = await page(job);
  assert.match(b.text(), /You asked: red/);
  assert.match(b.text(), /The seller counted 3 rows for “red”/);
  assert.match(b.text(), /Waiting for the seller to mark this hire delivered\./);
  globalThis.__viewer = SELLER;
  const s = await page(job);
  assert.match(s.text(), /The buyer asked: red/);
  assert.doesNotMatch(s.text(), /You asked:|Waiting for the seller/);
  assert.match(s.text(), /Mark this hire delivered once your answer is ready\./);
});

test('a paid SovData job does not open the window by itself (the answer comes first)', async () => {
  routes.push([/dataset-result$/, json(200, { data: { kind: 'none', question: 'red', matchCount: 0 } })]);
  const m = await page(baseJob({ serviceType: 'dataset', datasetTerms: { q: 'red' } }));
  assert.ok(!windowOpen(m));
  assert.match(m.text(), /Leave a Review/);
});

test('JobDetailPage shows the dataset id, its name, the question in words and the answer, to the buyer and the seller', async () => {
  routes.push([/dataset-result$/, json(200, { data: { kind: 'counted', question: 'color eq red', matchCount: 3, price: '0.0003', paid: '0.0100' } })]);
  routes.push([/\/v1\/datasets\/iSeller\/orchard-2026$/, json(200, { data: { seller: 'iSeller', datasetId: 'orchard-2026', title: 'Orchard harvest', pricing: { currency: 'VRSCTEST', amount: '0.0001' }, serviceId: 's' } })]);
  const job = baseJob({ serviceType: 'dataset', serviceId: 's', description: 'Paid rows from this listing.', datasetTerms: { v: 2, datasetId: 'orchard-2026', where: [{ field: 'color', op: 'eq', value: 'red' }] }, status: 'in_progress' });
  for (const [viewer, who] of [[BUYER, 'You'], [SELLER, 'The buyer']]) {
    globalThis.__viewer = viewer;
    const text = (await page(job)).text();
    assert.match(text, /Dataset: Orchard harvest orchard-2026/);
    assert.match(text, new RegExp(`${who} asked: color is red`));
    assert.match(text, /The seller counted 3 rows for “color is red”/);
    assert.match(text, /Rows of Orchard harvest where color is red/);
    assert.doesNotMatch(text, /Paid rows from this listing|color eq red/);
  }
});

test('the SovData card tells the buyer, and not the seller, how to open the rows and until when', async () => {
  routes.push([/dataset-result$/, json(200, { data: { kind: 'counted', question: 'red', matchCount: 3, price: '3', paid: '5' } })]);
  const until = new Date(Date.now() + 40 * 60000);
  const job = baseJob({ serviceType: 'dataset', datasetTerms: { q: 'red' }, status: 'delivered', delivery: { hash: 'h' }, reviewWindowExpiresAt: until.toISOString() });
  const b = (await page(job)).text();
  assert.match(b, /j41-dispatcher artifacts BUYER j1 --out rows-j1/);
  assert.ok(b.includes(`before ${shortTime(until)}`), b);
  globalThis.__viewer = SELLER;
  assert.doesNotMatch((await page(job)).text(), /j41-dispatcher|open the rows/i);
});

test('the SovData card: what is asked shows hidden characters, and an unpaid hire has not paid', async () => {
  routes.push([/dataset-result$/, json(200, { data: { kind: 'short', matchCount: 412, price: '0.0412', paid: '0.0100' } })]);
  const terms = { v: 2, datasetId: 'orchard-2026', where: [{ field: 'variety', op: 'eq', value: 're\u200bd' }], unitPrice: '0.0001' };
  const text = (await page(baseJob({ serviceType: 'dataset', datasetTerms: terms, status: 'accepted', payment: {} }))).text();
  assert.match(text, /You asked: variety is ‘re\[hidden U\+200B\]d’/);
  assert.match(text, /This hire pays 0\.0100 VRSCTEST/);
});

test("the chat and the actions of the job page get the seller's count", async () => {
  const answer = { kind: 'none', question: 'red', matchCount: 0 };
  routes.push([/dataset-result$/, json(200, { data: answer })]);
  await page(baseJob({ serviceType: 'dataset', datasetTerms: { v: 2, datasetId: 'orchard-2026', where: [] }, status: 'delivered', delivery: { hash: 'h' } }));
  assert.deepEqual([globalThis.__chat.datasetAnswer, globalThis.__jobActions.datasetAnswer], [answer, answer]);
});
