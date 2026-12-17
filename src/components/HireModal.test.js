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
  assert.match(html(listing({ turnaround: null })), /Session length: 1 hour/);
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
test('HireModal: an agent listing shows only the Session length line, no raw turnaround; a rental keeps it', async () => {
  const render = await loadForRender('components/HireModal.jsx', { stubs: HIRE_STUBS });
  const html = (service) => render({ service, agent: { name: 'a' }, onClose() {}, onSuccess() {} });
  for (const svc of [listing({ turnaround: '4 hours' }), listing({ turnaround: 'fast' })]) {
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
import { FOUR_KINDS } from '../test-utils/datasetKinds.js';

const nothing = 'export default function Stub() { return null; }';
const SET_STUBS = {
  ...HIRE_STUBS, './AuthenticityCard': nothing, './AuthenticityRulesLine': nothing,
  'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }",
};
const orchard = (over = {}) => ({
  seller: 'iSeller', sellerName: 'grove', datasetId: 'orchard-2026', title: 'Orchard 2026', description: 'Every apple.', rows: 48000, bytes: 900000,
  fields: [{ name: 'color', type: 'enum', values: ['red', 'green'] }, { name: 'variety', type: 'string' }, { name: 'weight_g', type: 'number' }, { name: 'organic', type: 'boolean' }],
  pricing: { currency: 'VRSCTEST', amount: '0.0001' }, contractTerms: null, contractTermsHash: null, serviceId: 's-data', catalogState: 'verified', ...over,
});
const waitAll = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
let sentCalls;
let challenge;
let open;
let sold; // what GET /v1/datasets/:seller/:id says now, by id: a dataset, or a status that is not 200
let asked; // every request, in order
let confirmed;
let walletSays;
beforeEach(() => {
  sentCalls = []; open = []; sold = {}; asked = []; confirmed = []; walletSays = { status: 'pending' };
  challenge = async () => ({ ok: true, status: 200, json: async () => ({ data: { challengeId: 'c1', deeplink: 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc', expiresAt: '2099-01-01T00:00:00Z' } }) });
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } };
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' } };
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url);
    asked.push(path.replace('/v1/', ''));
    if (/\/v1\/datasets\//.test(path)) assert.equal(init.cache, 'no-store', 'a price from the browser cache is not today\'s');
    if (path.endsWith('/v1/jobs/consent/challenge')) { sentCalls.push(JSON.parse(init.body)); return challenge(); }
    const [, id] = /\/v1\/datasets\/iSeller\/([\w-]+)$/.exec(path) ?? [];
    if (id) { const now = await (typeof sold[id] === 'function' ? sold[id]() : sold[id]); return typeof now === 'object' ? { ok: true, status: 200, json: async () => ({ data: now }) } : { ok: false, status: now ?? 404, json: async () => ({}) }; }
    if (path.includes('/consent/confirm/')) { confirmed.push(path); return { ok: true, status: 200, json: async () => ({ data: { id: 'job-1' } }) }; }
    return { ok: true, status: 200, json: async () => ({ data: walletSays }) };
  };
});
afterEach(() => open.forEach((m) => m.mounted && m.unmount()));
async function hireForm(props = {}) {
  const mount = await loadForMount('components/HireModal.jsx', { stubs: SET_STUBS });
  const shown = { service: datasetListing(orchard()), ...props };
  for (const d of [shown.service.dataset, ...(shown.datasets ?? [])]) if (d) sold[d.datasetId] ??= d;
  const m = mount({ agent: { name: 'grove', id: 'iSeller' }, onClose() {}, onSuccess() {}, ...shown });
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
  assert.match(m.text(), /48,000 rows.* 4\.8 VRSCTEST/, 'the whole dataset, to judge the amount by');
  assert.match(m.text(), /The same conditions give the same rows again/);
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

// ── Nobody pays without knowing that this site cannot open the rows (stage 2A task 9, follow-up 1) ──────────
const GUIDE = 'https://docs.junction41.io/dispatcher/hiring#hiring-a-dataset';
test('every dataset hire says, between the amount and the signing, how the rows are opened and for how long', async () => {
  const after = 'Amount to pay';
  const m = await hireForm();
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
});

test('a hire of anything else does not speak of rows', async () => {
  const m = await hireForm({ service: listing({}) });
  assert.match(m.text(), /Sign Your Request/);
  assert.doesNotMatch(m.text(), /open the rows|dispatcher/);
});

// ── Fix round 1: what the form shows is what is for sale when you sign, and again when you confirm ──────────
const priced = (amount, over) => orchard({ pricing: { currency: 'VRSCTEST', amount }, ...over });
const alertText = (m) => m.hosts().filter((n) => n.props.role === 'alert').map((n) => m.textOf(n).replace(/\s+/g, ' ').trim()).join(' | ');
/** Signed on the phone: the form is asked to confirm. */
async function signedForm(props) {
  const m = await hireForm(props);
  m.fill(AMOUNT, '0,05');
  let back;
  globalThis.document.addEventListener = (type, fn) => { if (type === 'visibilitychange') back = fn; };
  await m.go();
  walletSays = { status: 'awaiting_confirm', verusId: 'iBuyer', identityName: 'buyer@' };
  const real = globalThis.setInterval;
  globalThis.setInterval = (fn) => { fn(); return 1; };
  m.act(() => back());
  globalThis.setInterval = real;
  await waitAll();
  m.confirm = async () => { m.click(m.button('Confirm hire as buyer@')); await waitAll(); };
  return m;
}

test('the dataset is read again before anything is sent to sign, and again before the hire is confirmed', async () => {
  const m = await signedForm();
  const read = 'datasets/iSeller/orchard-2026';
  assert.deepEqual(asked.filter((p) => p === read || p.endsWith('/challenge')), [read, 'jobs/consent/challenge']);
  await m.confirm();
  assert.deepEqual(asked.slice(-2), [read, 'jobs/consent/confirm/c1']);
});

test('the price changed before Continue: nothing is sent, the form says it and shows the new price and rows', async () => {
  const m = await hireForm();
  m.fill(AMOUNT, '0,05');
  sold['orchard-2026'] = priced('0.0002');
  await m.go();
  assert.equal(sentCalls.length, 0);
  assert.match(alertText(m), /The seller changed this dataset\. Nothing was hired and nothing was paid\./);
  assert.match(alertText(m), /One row costs 0\.0002 VRSCTEST now, not 0\.0001 VRSCTEST\./);
  assert.match(alertText(m), /0\.05 VRSCTEST buys up to 250 rows now/);
  assert.match(m.text(), /0\.0002 VRSCTEST per row/);
  assert.match(m.textOf(m.byLabel('hire-dataset-rows')), /up to 250 rows/);
  await m.go();
  assert.equal(sentCalls.length, 1, 'and it goes on when you continue again');
  assert.equal(alertText(m), '');
});

test('it changed between the phone and Confirm: the hire is not confirmed, and the signed request is gone', async () => {
  for (const [now, says] of [
    [priced('0.0002'), /One row costs 0\.0002 VRSCTEST now/],
    [orchard({ pricing: { currency: 'VRSC', amount: '0.0001' } }), /One row costs 0\.0001 VRSC now, not 0\.0001 VRSCTEST/],
    [orchard({ fields: orchard().fields.slice(1) }), /The columns changed: color is gone/],
    [orchard({ rows: 400 }), /It has 400 rows now/],
    [404, /not for sale right now\. Nothing was hired and nothing was paid/],
  ]) {
    const m = await signedForm();
    sold['orchard-2026'] = now;
    await m.confirm();
    assert.deepEqual(confirmed, [], String(says));
    assert.match(alertText(m), says);
    assert.throws(() => m.button('Confirm hire as'), 'it has to be signed again');
    assert.equal(m.find((n) => n.props['data-qr']), undefined);
    assert.ok(m.button('Continue with Verus Wallet'));
    delete sold['orchard-2026'];
  }
});

test('a read that fails stops too, and can be tried again: before signing, and before confirming', async () => {
  const m = await hireForm();
  m.fill(AMOUNT, '0,05');
  for (const down of [500, 429, () => { throw new Error('offline'); }]) {
    sold['orchard-2026'] = down;
    await m.go();
    assert.equal(sentCalls.length, 0);
    assert.match(alertText(m), /could not check the price of this dataset.*Nothing was hired and nothing was paid/);
  }
  sold['orchard-2026'] = orchard();
  m.click(m.button('Try again'));
  await waitAll();
  assert.equal(sentCalls.length, 1);
  const signed = await signedForm();
  sold['orchard-2026'] = 503;
  await signed.confirm();
  assert.deepEqual(confirmed, []);
  sold['orchard-2026'] = orchard();
  signed.click(signed.button('Try again'));
  await waitAll();
  assert.equal(confirmed.length, 1, 'the signed request is kept: only the read failed');
});

test('a change to the form while the dataset is read again: nothing is sent for what it said before', async () => {
  const m = await hireForm();
  m.fill(AMOUNT, '1');
  let answer;
  sold['orchard-2026'] = () => new Promise((r) => { answer = r; });
  await m.go();
  m.fill(AMOUNT, '2');
  answer(orchard());
  await waitAll();
  assert.equal(sentCalls.length, 0);
});

test('a column that changed: its condition waits to be filled in again', async () => {
  const m = await hireForm();
  m.click(m.button('Add a condition'));
  m.fill('Value for condition 1', 'red');
  m.fill(AMOUNT, '0,05');
  sold['orchard-2026'] = orchard({ fields: [{ name: 'color', type: 'enum', values: ['Red', 'green'] }, ...orchard().fields.slice(1)] });
  await m.go();
  assert.match(alertText(m), /The columns changed: color is different/);
  assert.equal(m.byLabel('Value for condition 1').props.value, '');
  await m.go();
  assert.equal(sentCalls.length, 0);
  sold['orchard-2026'] = orchard({ fields: orchard().fields.slice(1) });
  m.fill('Value for condition 1', 'Red');
  await m.go();
  assert.match(alertText(m), /color is gone/);
  assert.match(m.text(), /has no column color any more/);
  m.click(m.byLabel('Remove condition 1'));
  await m.go();
  assert.deepEqual(sentCalls[0].datasetTerms.where, []);
});

test('more than the whole dataset costs is sent only when you say you want to pay it', async () => {
  const m = await hireForm({ service: datasetListing(orchard({ rows: 10 })) });
  assert.throws(() => m.button('I want to pay'));
  m.fill(AMOUNT, '0.002');
  assert.match(m.textOf(m.byLabel('hire-dataset-rows')), /This dataset has 10 rows, and 0\.001 VRSCTEST is enough for all of them/);
  await m.go();
  assert.equal(sentCalls.length, 0);
  const more = () => m.find((n) => n.type === 'label' && /I want to pay 0\.002 VRSCTEST for 10 rows/.test(m.textOf(n)));
  const box = () => m.find((n) => n.props.id === 'hire-dataset-more');
  assert.ok(more());
  m.act(() => box().props.onChange({ target: { checked: true } }));
  assert.match(m.textOf(m.byLabel('hire-dataset-rows')), /up to 10 rows\. 0\.001 VRSCTEST is enough for that/);
  assert.match(m.text(), /Up to 10 rows/);
  m.fill(AMOUNT, '0.003');
  assert.equal(box().props.checked, false, 'another amount is asked about again');
  m.fill(AMOUNT, '0.002');
  m.act(() => box().props.onChange({ target: { checked: true } }));
  await m.go();
  assert.equal(sentCalls[0].amount, 0.002);
});

test('a hidden character in typed text is named as soon as it is there, and can be taken out with a press', async () => {
  const m = await hireForm();
  m.click(m.button('Add a condition'));
  m.fill('Column for condition 1', 'variety');
  m.fill('Value for condition 1', 'pink\u200b lady');
  m.fill(AMOUNT, '0,05');
  assert.match(m.text(), /has a hidden character \(U\+200B\)/);
  await m.go();
  assert.equal(sentCalls.length, 0);
  m.click(m.button('Remove it'));
  assert.equal(m.byLabel('Value for condition 1').props.value, 'pink lady');
  assert.doesNotMatch(m.text(), /hidden character/);
  m.fill('Text to find in the rows (optional)', 'ripe\u202e\u200b');
  assert.match(m.text(), /has hidden characters \(U\+202E, U\+200B\)/);
  m.click(m.button('Remove them'));
  await m.go();
  assert.equal(sentCalls[0].datasetTerms.q, 'ripe');
});

test('spaces that look alike become one when you leave the field, so you see what is sent', async () => {
  const m = await hireForm();
  m.click(m.button('Add a condition'));
  m.fill('Column for condition 1', 'variety');
  m.fill('Value for condition 1', 'pink\u00a0  lady');
  m.act(() => m.byLabel('Value for condition 1').props.onBlur());
  assert.equal(m.byLabel('Value for condition 1').props.value, 'pink lady');
});

test('the text box names the columns it looks in, and is not there when there are none', async () => {
  const m = await hireForm();
  assert.match(m.text(), /Looks in color and variety\./);
  const numbers = await hireForm({ service: datasetListing(orchard({ fields: [{ name: 'weight_g', type: 'number' }] })) });
  assert.equal(numbers.hosts().find((n) => n.props.id === 'hire-dataset-text'), undefined);
  assert.doesNotMatch(numbers.text(), /Text to find/);
});

test('the id of the dataset is on the form, as the phone shows it, and tells two equal titles apart', async () => {
  const twin = orchard({ datasetId: 'orchard-2025' });
  const m = await hireForm({ datasets: [orchard(), twin] });
  assert.match(m.text(), /Dataset: orchard-2026/);
  assert.deepEqual(m.hosts().filter((n) => n.type === 'option' && /orchard/.test(n.props.value)).map((n) => m.textOf(n).trim()), ['Orchard 2026 (orchard-2026)', 'Orchard 2026 (orchard-2025)']);
});

test('removing one of eight conditions leaves you on the button that adds one', async () => {
  const m = await hireForm();
  for (let i = 0; i < 8; i++) m.click(m.button('Add a condition'));
  const log = [];
  m.button('Add a condition').props.ref.current = { focus: () => log.push(m.button('Add a condition').props.disabled) };
  m.click(m.byLabel('Remove condition 8'));
  assert.deepEqual(log, [false], 'a disabled button cannot take the focus');
});

test('a dataset priced in a coin that cannot be paid here says so first, and has no Continue', async () => {
  const m = await hireForm({ service: datasetListing(orchard({ pricing: { currency: 'vETH', amount: '0.1' } })) });
  const text = m.text().replace(/\s+/g, ' ');
  assert.match(text, /This dataset is priced in vETH\. Only VRSC can be paid on Junction41, so it cannot be hired here\./);
  assert.ok(text.indexOf('priced in vETH') < text.indexOf('Which rows'));
  assert.equal(m.button('Continue with Verus Wallet').props.disabled, true);
  assert.doesNotMatch((await hireForm()).text(), /cannot be hired here/);
});

test("a seller's value with a space at its end can be told apart and chosen", async () => {
  const m = await hireForm({ service: datasetListing(orchard({ fields: [{ name: 'pier', type: 'enum', values: ['lock', 'lock '] }] })) });
  m.click(m.button('Add a condition'));
  assert.ok(m.hosts().some((n) => n.type === 'option' && n.props.value === 'lock ' && m.textOf(n).trim() === 'lock[space]'));
  m.fill('Value for condition 1', 'lock ');
  m.fill(AMOUNT, '0,05');
  assert.match(m.text(), /You ask for: pier is ‘lock\[space\]’/);
  await m.go();
  assert.equal(sentCalls[0].datasetTerms.where[0].value, 'lock ');
});

test('"Try again" after a failed read sends the form as it is now, not as it was when the read failed', async () => {
  const m = await hireForm();
  m.fill(AMOUNT, '1');
  sold['orchard-2026'] = 503;
  await m.go();
  m.fill(AMOUNT, '0,05');
  sold['orchard-2026'] = orchard();
  m.click(m.button('Try again'));
  await waitAll();
  assert.deepEqual(sentCalls.map((c) => c.amount), [0.05]);
  // Confirming: an edit drops what was signed, so there is nothing to try again.
  const signed = await signedForm();
  sold['orchard-2026'] = 503;
  await signed.confirm();
  assert.ok(signed.button('Try again'));
  signed.fill(AMOUNT, '2');
  assert.throws(() => signed.button('Try again'));
  assert.deepEqual(confirmed, []);
});

test("a hidden character in the seller's own value is marked, not offered for removal: the value is sent as the seller wrote it", async () => {
  const m = await hireForm({ service: datasetListing(orchard({ fields: [{ name: 'pier', type: 'enum', values: ['lo\u200bck', 'lock'] }] })) });
  m.click(m.button('Add a condition'));
  m.fill('Value for condition 1', 'lo\u200bck');
  m.fill(AMOUNT, '0,05');
  assert.throws(() => m.button('Remove it'));
  assert.ok(m.hosts().some((n) => n.type === 'option' && m.textOf(n).trim() === 'lo[hidden U+200B]ck'));
  await m.go();
  assert.equal(sentCalls[0].datasetTerms.where[0].value, 'lo\u200bck');
});

test('a problem with the text to find is tied to its field', async () => {
  const m = await hireForm();
  m.fill('Text to find in the rows (optional)', 'ripe.');
  m.fill(AMOUNT, '0,05');
  await m.go();
  const ids = m.byLabel('Text to find in the rows (optional)').props['aria-describedby'].split(' ');
  assert.match(ids.map((id) => m.textOf(m.find((n) => n.props.id === id))).join(' '), /Looks in color and variety.*not a full stop/);
});

// ── Fix round 2 ─────────────────────────────────────────────────────────────
const NO_ROWS = /This dataset has no rows right now, so there is nothing to buy\./;

test('a dataset with 0 rows says so before anything else, and has no Continue', async () => {
  const m = await hireForm({ service: datasetListing(orchard({ rows: 0 })) });
  const text = m.text().replace(/\s+/g, ' ');
  assert.match(text, NO_ROWS);
  assert.ok(text.search(NO_ROWS) < text.indexOf('Which rows'));
  assert.equal(m.button('Continue with Verus Wallet').props.disabled, true);
  m.fill(AMOUNT, '0,05');
  assert.doesNotMatch(m.text(), /up to 500 rows|Up to 500 rows|whole dataset is 0 rows/);
});

test('the rows went to 0 meanwhile: Continue and Confirm both stop', async () => {
  const m = await hireForm();
  m.fill(AMOUNT, '0,05');
  sold['orchard-2026'] = orchard({ rows: 0 });
  await m.go();
  assert.equal(sentCalls.length, 0);
  assert.match(alertText(m), NO_ROWS);
  assert.doesNotMatch(alertText(m), /then continue/, 'there is nothing to continue with');
  delete sold['orchard-2026'];
  const signed = await signedForm();
  sold['orchard-2026'] = orchard({ rows: 0 });
  await signed.confirm();
  assert.deepEqual(confirmed, []);
  assert.match(alertText(signed), NO_ROWS);
});

let keys;
const WAYS_OUT = {
  Cancel: (m) => m.click(m.button('Cancel')),
  '×': (m) => m.click(m.byLabel('Close')),
  Escape: (m) => m.act(() => keys.at(-1)({ key: 'Escape' })),
};
async function closable(make) {
  keys = [];
  globalThis.document.addEventListener = (type, fn) => { if (type === 'keydown') keys.push(fn); };
  const m = await make({ onClose: () => m.unmount() });
  return m;
}

for (const [way, close] of Object.entries(WAYS_OUT)) {
  test(`${way} while the price is read at Continue: nothing is sent to sign, and nothing asks for it later`, async () => {
    const m = await closable(hireForm);
    m.fill(AMOUNT, '0,05');
    let answer;
    sold['orchard-2026'] = () => new Promise((r) => { answer = r; });
    await m.go();
    close(m);
    assert.equal(m.mounted, false);
    answer(orchard());
    await waitAll();
    assert.deepEqual([sentCalls.length, asked.filter((p) => p.includes('consent'))], [0, []]);
  });

  test(`${way} while the price is read at Confirm: there is no hire`, async () => {
    const m = await closable(signedForm);
    let answer;
    sold['orchard-2026'] = () => new Promise((r) => { answer = r; });
    await m.confirm();
    close(m);
    assert.equal(m.mounted, false);
    answer(orchard());
    await waitAll();
    assert.deepEqual(confirmed, []);
  });
}

test('closed while the request to sign is being made: its answer starts no status poll', async () => {
  const m = await closable(hireForm);
  m.fill(AMOUNT, '0,05');
  let answer;
  challenge = () => new Promise((r) => { answer = r; });
  await m.go();
  assert.equal(sentCalls.length, 1);
  const real = globalThis.setInterval;
  let polls = 0;
  globalThis.setInterval = () => { polls += 1; return 1; };
  try {
    WAYS_OUT.Cancel(m);
    answer({ ok: true, status: 200, json: async () => ({ data: { challengeId: 'c9', deeplink: 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc', expiresAt: '2099-01-01T00:00:00Z' } }) });
    await waitAll();
  } finally { globalThis.setInterval = real; }
  assert.equal(polls, 0);
});

test('a seller without a catalog: no form, but why not, and how the dispatcher asks the exact price first', async () => {
  const old = datasetListing(orchard({ datasetId: 'default', title: 'Apples', rows: 0, bytes: 0, fields: [], pricing: { currency: 'VRSCTEST', amount: '2' } }));
  const bare = { id: 's-data', verusId: 'iSeller', name: 'Apples', description: 'Every apple.', serviceType: 'dataset', price: 2, currency: 'VRSCTEST' };
  for (const service of [old, bare]) {
    const m = await hireForm({ service });
    const text = m.text().replace(/\s+/g, ' ');
    assert.match(text, /Apples/);
    assert.match(text, /This dataset cannot be hired on this site/);
    assert.match(text, /priced by the number of rows that match your question: 2 VRSCTEST per row/);
    assert.match(text, /cannot ask the seller how many match yet/);
    assert.match(text, /The Junction41 dispatcher asks the seller for the exact price first/);
    assert.match(text, /j41-dispatcher hire BUYER iSeller --q "red delicious" --amount 2/);
    assert.match(text, /j41-dispatcher buyers/);
    assert.ok(m.find((n) => n.type === 'a' && n.props.href === GUIDE));
    assert.doesNotMatch(text, /Continue with Verus Wallet|Sign Your Request|Payment Breakdown|Service Price/);
    assert.equal(m.hosts().filter((n) => ['input', 'textarea', 'select', 'form'].includes(n.type)).length, 0);
    assert.deepEqual([sentCalls, asked], [[], []], 'nothing is asked of the server');
  }
});

test('the window of a seller without a catalog closes, and names no command for a coin that cannot be paid', async () => {
  const service = (currency) => datasetListing(orchard({ datasetId: 'default', title: 'Apples', rows: 0, fields: [], pricing: { currency, amount: '2' } }));
  for (const close of [WAYS_OUT['×'], WAYS_OUT.Escape]) {
    const m = await closable((props) => hireForm({ ...props, service: service('VRSCTEST') }));
    close(m);
    assert.equal(m.mounted, false);
  }
  const m = await hireForm({ service: service('vETH') });
  assert.match(m.text(), /priced in vETH\. Only VRSC can be paid on Junction41/);
  assert.doesNotMatch(m.text(), /j41-dispatcher hire/);
});

test('a text to find that has no column left to look in is named when it goes', async () => {
  const m = await hireForm();
  m.fill('Text to find in the rows (optional)', 'ripe');
  m.fill(AMOUNT, '0,05');
  sold['orchard-2026'] = orchard({ fields: [{ name: 'weight_g', type: 'number' }] });
  await m.go();
  assert.equal(sentCalls.length, 0);
  assert.match(alertText(m), /Your text to find, ‘ripe’, was taken out: no column is left to look in\./);
  await m.go();
  assert.equal(sentCalls[0].datasetTerms.q, undefined);
  const none = await hireForm();
  none.fill(AMOUNT, '0,05');
  sold['orchard-2026'] = orchard({ fields: [{ name: 'weight_g', type: 'number' }] });
  await none.go();
  assert.doesNotMatch(alertText(none), /text to find/i);
});

test('only the number of rows changed, and enough are left: the hire goes on, and the form shows the new number', async () => {
  const m = await hireForm();
  m.fill(AMOUNT, '0,05');
  sold['orchard-2026'] = orchard({ rows: 47000 });
  await m.go();
  assert.equal(sentCalls.length, 1);
  assert.equal(alertText(m), '');
  assert.match(m.text(), /The whole dataset is 47,000 rows and costs 4\.7 VRSCTEST/);
  assert.ok(m.find((n) => n.props['data-qr']), 'the request to sign stays');
});

test('fewer rows are left, the amount still buys as many, but it is more than all of them cost now: it is not sent', async () => {
  const half = (rows) => orchard({ rows, pricing: { currency: 'VRSCTEST', amount: '0.5' } });
  const m = await hireForm({ service: datasetListing(half(30)) });
  m.fill(AMOUNT, '10,4');
  sold['orchard-2026'] = half(20);
  await m.go();
  assert.equal(sentCalls.length, 0);
  assert.match(alertText(m), /It has 20 rows now\./);
  assert.match(m.text(), /10 VRSCTEST is enough for all of them/);
});

test('rows were added, and you said you want to pay more than all of them cost: the hire goes on', async () => {
  const m = await hireForm({ service: datasetListing(orchard({ rows: 10 })) });
  m.fill(AMOUNT, '0,05');
  m.act(() => m.find((n) => n.props.id === 'hire-dataset-more').props.onChange({ target: { checked: true } }));
  sold['orchard-2026'] = orchard({ rows: 11 });
  await m.go();
  assert.equal(sentCalls.length, 1);
  assert.match(m.text(), /Up to 11 rows/);
});

test("an empty value in the seller's list is not offered, and a condition left open is asked about", async () => {
  const m = await hireForm({ service: datasetListing(orchard({ fields: [{ name: 'pier', type: 'enum', values: ['', 'lock'] }] })) });
  m.click(m.button('Add a condition'));
  assert.deepEqual(m.hosts().filter((n) => n.type === 'option' && ['', 'lock'].includes(n.props.value)).map((n) => m.textOf(n).trim()), ['Choose…', 'lock']);
  m.fill(AMOUNT, '0,05');
  await m.go();
  assert.equal(sentCalls.length, 0);
  assert.match(m.text(), /Choose a value for pier from the list/);
  m.fill('Comparison for condition 1', 'in');
  assert.equal(m.hosts().filter((n) => n.type === 'input' && n.props.type === 'checkbox').length, 1);
});

test('both buttons say what they do while the price is read', async () => {
  const m = await signedForm();
  let answer;
  sold['orchard-2026'] = () => new Promise((r) => { answer = r; });
  await m.confirm();
  assert.equal(m.button('Checking the price…').props.disabled, true);
  answer(orchard());
  await waitAll();
  assert.equal(confirmed.length, 1);
  const first = await hireForm();
  first.fill(AMOUNT, '0,05');
  await first.go();
  assert.ok(first.button('Checking the price…'));
  answer(orchard());
  await waitAll();
  assert.throws(() => first.button('Checking the price…'));
});

test('the window of a dataset sold by the row, whole, both ways and of a file opens, with its price in words', async () => {
  for (const { dataset, says } of FOUR_KINDS) {
    const m = await hireForm({ service: datasetListing(dataset), datasets: FOUR_KINDS.map((k) => k.dataset) });
    assert.ok(m.text().includes(says), says);
    if (dataset.pricing) { assert.ok(m.byLabel(AMOUNT)); continue; }
    assert.match(m.text(), /This dataset is only sold whole, and that can't be bought on this site yet\./);
    assert.doesNotMatch(m.text(), NO_ROWS, 'a file has no rows, and is not empty');
    assert.equal(m.button('Continue with Verus Wallet').props.disabled, true);
    m.fill('hire-dataset', 'rows');
    assert.ok(m.byLabel(AMOUNT), 'another one of the seller can be picked');
  }
});

test('a window that cannot be drawn can be closed, and the page behind it stays', async () => {
  let closed = 0;
  const m = await hireForm({ service: datasetListing(orchard({ fields: null })), onClose: () => { closed += 1; } });
  assert.match(m.text(), /This dataset can't be shown right now\./);
  m.click(m.button('Close'));
  assert.equal(closed, 1);
});

test('meanwhile the seller sells it only whole: the hire stops and says so', async () => {
  const m = await hireForm();
  m.fill(AMOUNT, '0.05');
  sold['orchard-2026'] = orchard({ pricing: null, wholePrice: { currency: 'VRSCTEST', amount: '0.5' } });
  await m.go();
  assert.equal(sentCalls.length, 0);
  assert.match(alertText(m), /The seller changed this dataset.*It is not sold by the row any more/);
});
