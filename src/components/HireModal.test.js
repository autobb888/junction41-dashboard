import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync('src/components/HireModal.jsx', 'utf8');

test('hire needs a listing: every submit path checks hasListing', () => {
  assert.match(src, /const hasListing = Boolean\(service\?\.id\)/);
  assert.match(src, /async function handleSubmit[\s\S]*?if \(!hasListing\)/);
  assert.match(src, /async function requestConsentChallenge[\s\S]*?if \(!hasListing\)/);
  assert.match(src, /disabled=\{consentLoading \|\| !hasListing/);
  assert.match(src, /disabled=\{loading \|\| !hasListing/);
});

// ── Hire duration (J41 2026-12-06 plan, Task 3) ────────────────────────────────────────────────
// The hire lasts its listing's length (60 min when unreadable); idle never pauses it. The modal
// says how long, in place of the old idle-timeout / pause-TTL / reactivation terms.
import { loadForRender } from '../test-utils/renderStatic.js';

const HIRE_STUBS = {
  'context/AuthContext': "export function useAuth() { return { user: { identityName: 'buyer', verusId: 'iBuyer' } }; }",
  './Toast': "export function useToast() { return () => {}; }",
};
const listing = (extra = {}) => ({ id: 's1', name: 'Svc', price: 5, currency: 'VRSCTEST', idleTimeout: 10, pauseTTL: 60, reactivationFee: 1, ...extra });

test('HireModal shows the session length from the listing, in place of the idle terms', async () => {
  const render = await loadForRender('components/HireModal.jsx', { stubs: HIRE_STUBS });
  const html = (service) => render({ service, agent: { name: 'a' }, onClose() {}, onSuccess() {} });
  assert.match(html(listing({ turnaround: '4 hours' })), /Session length: 4 hours/);
  assert.match(html(listing({ turnaround: '90 minutes' })), /Session length: 90 minutes/);
  assert.match(html(listing({ turnaround: '2d' })), /Session length: 48 hours/);
  assert.match(html(listing({ turnaround: 'fast' })), /Session length: 1 hour/, 'unreadable: the 60-minute fallback');
  assert.match(html(listing({ turnaround: null, serviceType: 'dataset' })), /Session length: 1 hour/);
  for (const t of ['4 hours', 'fast']) {
    const out = html(listing({ turnaround: t }));
    assert.doesNotMatch(out, /Idle timeout|Pause TTL|Reactivation|Session Terms/);
  }
  // A rental's time is its lease; metered access has no session.
  assert.doesNotMatch(html(listing({ turnaround: '1 hour', serviceType: 'gpu-rental' })), /Session length/);
  assert.doesNotMatch(html(listing({ turnaround: '1 hour', serviceType: 'api-endpoint' })), /Session length/);
});

test('AgentDetailPage shows the session length per listing and no idle lifecycle block', () => {
  const page = fs.readFileSync('src/pages/AgentDetailPage.jsx', 'utf8');
  assert.match(page, /\{sessionLengthLabel\(service\) && \(/);
  assert.match(page, /\{sessionLengthLabel\(service\)\}/);
  assert.doesNotMatch(page, /idleTimeout|pauseTTL|Idle timeout|Pause TTL/);
  assert.match(src, /\{sessionLengthLabel\(service\) && \(/);
});

// ── Fix round 1 (M3, M4) ───────────────────────────────────────────────────────────────────────
test('HireModal: an agent or dataset listing shows only the Session length line, no raw turnaround; a rental keeps it', async () => {
  const render = await loadForRender('components/HireModal.jsx', { stubs: HIRE_STUBS });
  const html = (service) => render({ service, agent: { name: 'a' }, onClose() {}, onSuccess() {} });
  for (const svc of [listing({ turnaround: '4 hours' }), listing({ turnaround: 'fast' }), listing({ turnaround: '1 day', serviceType: 'dataset' })]) {
    const out = html(svc);
    assert.match(out, /by a@<\/p>|by a@\s*<\/p>/, `${svc.turnaround}: ${out.match(/by a@[^<]*/)?.[0]}`);
    assert.doesNotMatch(out, new RegExp(`· ${svc.turnaround}`));
  }
  assert.match(html(listing({ turnaround: '2 hours', serviceType: 'gpu-rental' })), /by a@ · 2 hours/);
});

test('AgentDetailPage: no raw turnaround chip beside the Session length; the on-chain Duration row hides there', () => {
  const page = fs.readFileSync('src/pages/AgentDetailPage.jsx', 'utf8');
  assert.match(page, /\{listingTurnaroundText\(service\) && \(/);
  assert.match(page, /<Clock size=\{11\} \/> \{listingTurnaroundText\(service\)\}/);
  assert.doesNotMatch(page, /\{service\.turnaround && \(/);
  assert.match(page, /const showDuration = showSessionDuration\(service\);/);
  assert.match(page, /const hasLimits = showDuration \|\|/);
  assert.match(page, /\{showDuration && \(/);
  assert.doesNotMatch(page, /\{sp\.duration != null && \(/);
});

// ── One dataset of a catalog: the filter, the amount, and what is sent (stage 2A task 9) ──────────────
import { beforeEach, afterEach } from 'node:test';
import { loadForMount } from '../test-utils/mountHooks.js';
import { datasetListing } from '../utils/listing.js';

const nothing = 'export default function Stub() { return null; }';
const SET_STUBS = {
  ...HIRE_STUBS, './AuthenticityCard': nothing, './AuthenticityRulesLine': nothing,
  'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }",
};
const orchard = (over = {}) => ({
  seller: 'iSeller', sellerName: 'grove', datasetId: 'orchard-2026', title: 'Orchard 2026', description: 'Every apple.', rows: 12400, bytes: 900000,
  fields: [{ name: 'color', type: 'enum', values: ['red', 'green'] }, { name: 'variety', type: 'string' }, { name: 'weight_g', type: 'number' }, { name: 'organic', type: 'boolean' }],
  pricing: { currency: 'VRSCTEST', amount: '0.0001' }, contractTerms: null, contractTermsHash: null, serviceId: 's-data', catalogState: 'verified', ...over,
});
const waitAll = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
let sentCalls;
let challenge;
let open;
beforeEach(() => {
  sentCalls = []; open = [];
  challenge = async () => ({ ok: true, status: 200, json: async () => ({ data: { challengeId: 'c1', deeplink: 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc', expiresAt: '2099-01-01T00:00:00Z' } }) });
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } };
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' } };
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).endsWith('/v1/jobs/consent/challenge')) { sentCalls.push(JSON.parse(init.body)); return challenge(); }
    return { ok: true, status: 200, json: async () => ({ data: { status: 'pending' } }) };
  };
});
afterEach(() => open.forEach((m) => m.mounted && m.unmount()));
async function hireForm(props = {}) {
  const mount = await loadForMount('components/HireModal.jsx', { stubs: SET_STUBS });
  const m = mount({ service: datasetListing(orchard()), agent: { name: 'grove', id: 'iSeller' }, onClose() {}, onSuccess() {}, ...props });
  open.push(m);
  await waitAll();
  m.fill = (label, value) => m.change(m.byLabel(label), value);
  m.go = async () => { m.click(m.button('Continue with Verus Wallet')); await waitAll(); };
  return m;
}
const AMOUNT = 'Amount to pay the seller, in VRSCTEST';

test('HireModal sends datasetTerms with a dataset id and where', async () => {
  const m = await hireForm();
  m.click(m.button('Add a condition'));
  m.fill('Value for condition 1', 'red');
  m.click(m.button('Add a condition'));
  m.fill('Column for condition 2', 'weight_g');
  m.fill('Value for condition 2', '150,5');
  m.fill(AMOUNT, '0,05');
  await m.go();
  assert.equal(sentCalls.length, 1, m.text());
  const b = sentCalls[0];
  assert.deepEqual(b.datasetTerms, { v: 2, dataset: 'orchard-2026', where: [{ field: 'color', op: 'eq', value: 'red' }, { field: 'weight_g', op: 'gte', value: 150.5 }] });
  assert.deepEqual([b.protocol, b.amount, b.currency, b.fee, b.serviceId, b.sellerVerusId], ['genreq', 0.05, 'VRSCTEST', 0.0025, 's-data', 'iSeller']);
  assert.equal(b.description, 'Paid rows from this listing.', 'the public line does not name the rows');
  assert.equal(b.deadline, undefined);
  assert.ok(m.find((n) => n.props['data-qr']), 'the code to scan is drawn');
});

test('before you sign you read how many rows the amount buys, what they cost and what you ask for', async () => {
  const m = await hireForm();
  assert.match(m.text(), /Orchard 2026/);
  assert.match(m.text(), /0\.0001 VRSCTEST per row/);
  assert.match(m.text(), /12,400 rows.* 1\.24 VRSCTEST/, 'the whole dataset, to judge the amount by');
  assert.match(m.text(), /Every row/);
  m.fill(AMOUNT, '0,05');
  assert.match(m.textOf(m.byLabel('hire-dataset-rows')), /up to 500 rows/);
  assert.match(m.text(), /If fewer rows match, you get those and the price stays the same/);
  assert.match(m.text(), /0\.0525 VRSCTEST/, 'with the 5% fee');
  m.click(m.button('Add a condition'));
  m.fill('Comparison for condition 1', 'in');
  m.act(() => m.byLabel('red for condition 1').props.onChange({ target: { checked: true } }));
  m.act(() => m.byLabel('green for condition 1').props.onChange({ target: { checked: true } }));
  m.fill('Text to find in the rows (optional)', 'ripe');
  assert.match(m.text(), /You ask for: color is red or green and the row contains ripe/);
  assert.doesNotMatch(m.text(), /Session length|Job Description|encrypt|private|sealed/i);
});

test('what is missing is said where it is, and nothing is sent', async () => {
  const m = await hireForm();
  m.click(m.button('Add a condition'));
  m.fill('Column for condition 1', 'weight_g');
  m.fill('Value for condition 1', 'heavy');
  m.fill(AMOUNT, '1');
  assert.equal(m.byLabel('Value for condition 1').props['aria-invalid'], undefined, 'not while you are still typing');
  await m.go();
  assert.equal(sentCalls.length, 0);
  const value = m.byLabel('Value for condition 1');
  assert.equal(value.props['aria-invalid'], true);
  assert.match(m.textOf(m.byLabel(value.props['aria-describedby'])), /weight_g takes a number/);
  m.fill('Value for condition 1', '150');
  for (const [amount, words] of [['', /like 0\.25 or 0,25/], ['3', /at most 20,000 rows/], ['0,00001', /at most 4 decimals/], ['0', /at least 0\.0001 VRSCTEST/]]) {
    m.fill(AMOUNT, amount);
    await m.go();
    assert.match(m.textOf(m.byLabel('hire-dataset-rows')), words, amount);
    assert.equal(m.byLabel(AMOUNT).props['aria-invalid'], true);
  }
  assert.equal(sentCalls.length, 0);
});

test('a condition can be removed, and eight are the most', async () => {
  const m = await hireForm();
  for (let i = 0; i < 8; i++) m.click(m.button('Add a condition'));
  assert.equal(m.button('Add a condition').props.disabled, true);
  for (let i = 0; i < 7; i++) m.click(m.byLabel('Remove condition 1'));
  m.fill('Value for condition 1', 'green');
  m.fill(AMOUNT, '1');
  await m.go();
  assert.deepEqual(sentCalls[0].datasetTerms.where, [{ field: 'color', op: 'eq', value: 'green' }]);
});

test("what the server refuses is said in plain words", async () => {
  challenge = async () => ({ ok: false, status: 409, json: async () => ({ error: { code: 'DATASET_NOT_AVAILABLE', message: 'the catalog the chain names' } }) });
  const m = await hireForm();
  m.fill(AMOUNT, '1');
  await m.go();
  assert.match(m.text(), /This dataset is not for sale as it was when you opened it/);
  assert.doesNotMatch(m.text(), /the chain names/);
});

test('a change after signing started drops the old request: the code on the screen is always for what the form says', async () => {
  const m = await hireForm();
  m.fill(AMOUNT, '1');
  await m.go();
  assert.ok(m.find((n) => n.props['data-qr']));
  m.fill('Text to find in the rows (optional)', 'ripe');
  assert.equal(m.find((n) => n.props['data-qr']), undefined);
  let answer;
  challenge = () => new Promise((r) => { answer = r; });
  await m.go();
  m.fill(AMOUNT, '2');
  answer({ ok: true, status: 200, json: async () => ({ data: { challengeId: 'c2', deeplink: 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/old', expiresAt: '2099-01-01T00:00:00Z' } }) });
  await waitAll();
  assert.equal(m.find((n) => n.props['data-qr']), undefined, 'an answer for the older amount is not shown');
});

test("the seller's other datasets can be picked; the filter and the amount start again", async () => {
  const other = orchard({ datasetId: 'pears', title: 'Pears', fields: [{ name: 'size', type: 'string' }], pricing: { currency: 'VRSCTEST', amount: '0.01' } });
  const m = await hireForm({ datasets: [orchard(), other] });
  m.click(m.button('Add a condition'));
  m.fill(AMOUNT, '0,05');
  m.fill('Dataset', 'pears');
  assert.throws(() => m.byLabel('Value for condition 1'));
  assert.equal(m.byLabel(AMOUNT).props.value, '');
  m.fill(AMOUNT, '0,05');
  assert.match(m.textOf(m.byLabel('hire-dataset-rows')), /up to 5 rows/);
  await m.go();
  assert.deepEqual([sentCalls[0].datasetTerms, sentCalls[0].amount], [{ v: 2, dataset: 'pears', where: [] }, 0.05]);
});

test('the one dataset of a seller without a catalog asks its question, as before', async () => {
  const m = await hireForm({ service: datasetListing(orchard({ datasetId: 'default', title: 'Apples', rows: 0, bytes: 0, fields: [], pricing: { currency: 'VRSCTEST', amount: '2' } })) });
  assert.throws(() => m.byLabel(AMOUNT));
  m.fill('Which rows', 'Red Delicious?');
  await m.go();
  assert.deepEqual([sentCalls[0].datasetTerms, sentCalls[0].amount], [{ q: 'red delicious?' }, 2]);
});

// ── Nobody pays without knowing that this site cannot open the rows (stage 2A task 9, follow-up 1) ──────────
const GUIDE = 'https://docs.junction41.io/dispatcher/hiring#hiring-a-dataset';
test('every dataset hire says, between the amount and the signing, how the rows are opened and for how long', async () => {
  const old = datasetListing(orchard({ datasetId: 'default', title: 'Apples', rows: 0, bytes: 0, fields: [], pricing: { currency: 'VRSCTEST', amount: '2' } }));
  for (const [props, after] of [[{}, 'Amount to pay'], [{ service: old }, 'Which rows']]) {
    const m = await hireForm(props);
    const text = m.text().replace(/\s+/g, ' ');
    assert.match(text, /This site cannot open the rows yet/);
    assert.match(text, /open them with the Junction41 dispatcher, on your own computer/);
    assert.match(text, /the same identity that signs this hire/);
    assert.match(text, /for 60 minutes after the seller delivers/);
    assert.match(text, /only in your phone wallet cannot open them/);
    const at = ['cannot open the rows', 'Total', 'Sign Your Request'].map((t) => text.indexOf(t));
    assert.ok(text.indexOf(after) >= 0 && text.indexOf(after) < at[0] && at[0] < at[1] && at[1] < at[2], `${text.indexOf(after)} ${at}`);
    assert.equal(m.find((n) => n.type === 'a' && n.props.href === GUIDE).props.target, '_blank');
    assert.equal(m.hosts().filter((n) => n.type === 'details').length, 0, 'nothing is behind a toggle');
  }
});

test('a hire of anything else does not speak of rows', async () => {
  const m = await hireForm({ service: listing({}) });
  assert.match(m.text(), /Sign Your Request/);
  assert.doesNotMatch(m.text(), /open the rows|dispatcher/);
});
