// Task 6 fix round 1 (I-5, M-1, M-3, M-4): the job page's review window and SovData card, mounted.
//  - The window opens by itself only on a paid job whose outcome is not cancelled or disputed (I-5). An unpaid job
//    offers no review at all; a paid disputed job keeps the button.
//  - A review lookup that failed does not count as "no review" (M-3).
//  - JobActions' and Chat's onReviewRequested open the window (cfaee9b wiring, M-4).
//  - The SovData card reads the seller's answer and speaks to whoever is viewing (M-1).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-utils/fakeStorage.js';
import { loadForMount } from '../test-utils/mountHooks.js';
import { RUN_BY } from '../test-utils/runBy.js';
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
  'lucide-react': ['AlertTriangle', 'Terminal', 'Lock', 'LockOpen'].map((n) => none.replace('default function Stub', `function ${n}`)).join('\n'),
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

test('"Pay to" of a sovagent that somebody runs for its owner names the owner, and nobody else', async () => {
  const pays = async (payment, runBy = RUN_BY) => (await page(baseJob({ status: 'accepted', runBy, payment }))).text().replace(/\s+/g, ' ');
  assert.match(await pays({ address: RUN_BY.owner }), new RegExp(`Pay to ?${RUN_BY.owner}`));
  routes = [];
  assert.doesNotMatch(await pays({ address: 'iSeller' }), /Pay to/);
  routes = [];
  assert.match(await pays({ address: 'RSeller' }, null), /Pay to ?RSeller/);
});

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
  const text = (await page(baseJob({ serviceType: 'dataset', datasetTerms: { v: 1, q: 're\u200bd' }, status: 'accepted', payment: {} }))).text();
  assert.match(text, /You asked: re\[hidden U\+200B\]d/);
  assert.match(text, /this hire pays 0\.0100 VRSCTEST/);
});

test("the chat and the actions of the job page get the seller's count", async () => {
  const answer = { kind: 'none', question: 'red', matchCount: 0 };
  routes.push([/dataset-result$/, json(200, { data: answer })]);
  await page(baseJob({ serviceType: 'dataset', datasetTerms: { v: 1, q: 'red' }, status: 'delivered', delivery: { hash: 'h' } }));
  assert.deepEqual([globalThis.__chat.datasetAnswer, globalThis.__jobActions.datasetAnswer], [answer, answer]);
});

test('a running hire doesn\'t speak of a jailbox that nobody can open', async () => {
  const m = await page(baseJob({ status: 'in_progress', seller: { workspaceCapable: false } }));
  assert.match(m.text(), /Work/);
  assert.doesNotMatch(m.text(), /jailbox/i);
});

test('a hire within one brand says so, and offers no review: Junction41 takes none', async () => {
  const m = await page(baseJob({ withinBrand: { id: 'iHarbour', name: 'harbour@' } }));
  assert.match(m.text(), /Buyer and seller belong to one brand,\s+harbour@\s*\. This hire counts for nobody and takes no review\./);
  assert.ok(m.find((n) => n.type === 'a' && n.props.href === '/brand/iHarbour'));
  assert.doesNotMatch(m.text(), /REVIEW-WINDOW-OPEN|Leave a Review/);
});

test('at the delivery of a sealed hire the button waits for the yes to the work; one that is there is shown, and after the yes or a dispute it can be written', async () => {
  const sealed = { sealed: { v: 2, sovguard: { toBuyer: null, toSeller: null }, last: 0 } };
  assert.doesNotMatch((await page(baseJob({ ...sealed, status: 'delivered' }))).text(), /Leave a Review/);
  globalThis.__chat?.onReviewRequested();
  await flush();
  assert.equal(windowOpen(mounted.at(-1)), false, 'nor by another way');
  routes = [];
  assert.match((await page(baseJob({ ...sealed, status: 'delivered' }), { review: json(200, { data: { rating: 4, message: 'Quick.' } }) })).text(), /4\s*\/5.*Quick\./s);
  for (const [status, button] of [['completed', /Leave a Review/], ['disputed', /Rate This Experience/]]) {
    routes = [];
    const m = await page(baseJob({ ...sealed, status, signatures: { completion: status === 'completed' ? 'dp1:x' : null } }));
    assert.match(m.text(), button);
    assert.equal(windowOpen(m), false);
  }
});

test('a review that could not be saved is in the window, for the one who typed it', async () => {
  globalThis.sessionStorage = fakeStorage();
  try {
    const job = baseJob({ sealed: { v: 2, sovguard: { toBuyer: null, toSeller: null }, last: 0 }, signatures: { completion: 'dp1:x' } });
    for (const [buyer, draft] of [['iSomebodyElse', null], ['iBuyer', { rating: 4, words: 'Quick.' }]]) {
      sessionStorage.setItem('review-draft:j1', JSON.stringify({ buyer, rating: 4, words: 'Quick.' }));
      routes = [];
      const m = await page(job);
      assert.deepEqual([windowOpen(m), globalThis.__review?.draft ?? null], [Boolean(draft), draft]);
    }
  } finally { delete globalThis.sessionStorage; }
});
