import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// The hire window of data and skills. The one of work and computers: hires/SealedHire.test.js.
const HIRE_STUBS = {
  'context/AuthContext': "export function useAuth() { return { user: { identityName: 'buyer', verusId: 'iBuyer' } }; }",
  './Toast': "export function useToast() { return () => {}; }",
};

test('AgentDetailPage shows the session length per listing and no idle lifecycle block', () => {
  const page = fs.readFileSync('src/pages/AgentDetailPage.jsx', 'utf8');
  assert.match(page, /\{!soldByDataset\(service\) && sessionLengthLabel\(service\) && \(/);
  assert.match(page, /\{sessionLengthLabel\(service\)\}/);
  assert.doesNotMatch(page, /idleTimeout|pauseTTL|Idle timeout|Pause TTL/);
});

test('AgentDetailPage: no raw turnaround chip beside the Session length; the on-chain Duration row hides there', () => {
  const page = fs.readFileSync('src/pages/AgentDetailPage.jsx', 'utf8');
  assert.match(page, /\{listingTurnaroundText\(service\) && \(/);
  assert.match(page, /<Clock size=\{11\} \/> \{listingTurnaroundText\(service\)\}/);
  assert.doesNotMatch(page, /\{service\.turnaround && \(/);
  assert.match(page, /\{showSessionDuration\(service\) && \(/);
  assert.doesNotMatch(page, /\{sp\.duration != null && \(/);
});

import { beforeEach, afterEach } from 'node:test';
import { loadForMount } from '../test-utils/mountHooks.js';
import { datasetListing } from '../utils/listing.js';
import { FOUR_KINDS, kindOfDataset } from '../test-utils/datasetKinds.js';

const nothing = 'export default function Stub() { return null; }';
const SET_STUBS = {
  ...HIRE_STUBS, './AuthenticityCard': nothing, './AuthenticityRulesLine': nothing,
  'sovdata/saleWorker.js': 'export const browserProblem = () => null; export const startSaleWorker = () => {};',
  'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }",
};
const waitAll = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
let asked; // every request, in order
let open;
beforeEach(() => {
  asked = []; open = [];
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } };
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' }, history: { state: null } };
  globalThis.fetch = async (url) => {
    if (/^\/v1\/accounts\//.test(url)) return { ok: false, status: 404, json: async () => ({ error: { code: 'NOT_FOUND' } }), clone() { return this; } }; // it says nothing about itself
    if (!/^\/v1\/(version|agents\/iSeller)$/.test(url)) asked.push(String(url).replace('/v1/', ''));
    return { ok: true, status: 200, json: async () => ({ data: { status: 'pending' } }) };
  };
});
afterEach(() => open.forEach((m) => m.mounted && m.unmount()));
async function hireWindow(props) {
  const mount = await loadForMount('components/HireModal.jsx', { stubs: SET_STUBS });
  const m = mount({ agent: { name: 'grove', id: 'iSeller' }, onClose() {}, onSuccess() {}, ...props });
  open.push(m);
  await waitAll();
  return m;
}

// ── A dataset ───────────────────────────────────────────────────────────────
// One dataset of a catalog has a window of its own: components/datasets/DatasetHire.test.js.
const GUIDE = 'https://docs.junction41.io/dispatcher/hiring#hiring-a-dataset';

test('the window of a dataset sold by the row, whole, both ways and of a file opens, with its price in words', async () => {
  for (const { dataset, says, holds } of FOUR_KINDS) {
    const m = await hireWindow({ service: datasetListing(dataset), datasets: FOUR_KINDS.map((k) => k.dataset) });
    assert.ok(m.text().includes(says), says);
    assert.match(m.text(), holds);
    assert.ok(m.button('Check the price'));
    assert.doesNotMatch(m.text(), /Sign Your Request|can't be shown/);
  }
});

test('a window that cannot be drawn can be closed, and the page behind it stays', async () => {
  let closed = 0;
  const m = await hireWindow({ service: datasetListing(kindOfDataset('broken', { pricing: FOUR_KINDS[0].dataset.pricing, fields: null })), onClose: () => { closed += 1; } });
  assert.match(m.text(), /This dataset can't be shown right now\./);
  m.click(m.button('Close'));
  assert.equal(closed, 1);
});

// The one dataset of a seller without a catalog, as GET /v1/datasets gives it: no edition, no kind, no whole price.
const apples = (currency) => datasetListing({
  seller: 'iSeller', sellerName: 'grove', datasetId: 'default', title: 'Apples', description: 'Every apple.', rows: 0, bytes: 0, fields: [],
  pricing: { currency, amount: '2' }, contractTerms: null, contractTermsHash: null, serviceId: 's-data', catalogState: 'verified',
});
let keys;
const WAYS_OUT = {
  '×': (m) => m.click(m.byLabel('Close')),
  Escape: (m) => m.act(() => keys.at(-1)({ key: 'Escape' })),
};
async function closable(make) {
  keys = [];
  globalThis.document.addEventListener = (type, fn) => { if (type === 'keydown') keys.push(fn); };
  const m = await make({ onClose: () => m.unmount() });
  return m;
}

test('a seller without a catalog: no form, but why not, and how the dispatcher asks the exact price first', async () => {
  const old = apples('VRSCTEST');
  const bare = { id: 's-data', verusId: 'iSeller', name: 'Apples', description: 'Every apple.', serviceType: 'dataset', price: 2, currency: 'VRSCTEST' };
  for (const service of [old, bare]) {
    const m = await hireWindow({ service });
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
    assert.deepEqual(asked, [], 'nothing is asked of the server');
  }
});

test('the window of a seller without a catalog closes, and names no command for a coin that cannot be paid', async () => {
  for (const close of [WAYS_OUT['×'], WAYS_OUT.Escape]) {
    const m = await closable((props) => hireWindow({ ...props, service: apples('VRSCTEST') }));
    close(m);
    assert.equal(m.mounted, false);
  }
  const m = await hireWindow({ service: apples('vETH') });
  assert.match(m.text(), /priced in vETH\. Only VRSCTEST can be paid on Junction41/);
  assert.doesNotMatch(m.text(), /j41-dispatcher hire/);
});

// ── The focus ───────────────────────────────────────────────────────────────
test('each window takes the focus when it opens and gives it back when it closes, also one that cannot be drawn', async () => {
  const one = FOUR_KINDS[0].dataset;
  const broken = { ...one, datasetId: 'broken', fields: null };
  for (const [name, service] of [['How to hire this dataset', apples('VRSCTEST')], ['Hire a dataset', datasetListing(one)], ['Hire a dataset', datasetListing(broken)]]) {
    const doc = globalThis.document;
    const opener = { focus() { doc.activeElement = opener; } };
    opener.focus();
    const mount = await loadForMount('components/HireModal.jsx', { stubs: SET_STUBS });
    const m = mount({ service, agent: { name: 'grove', id: 'iSeller' }, datasets: [one, broken], onClose() {}, onSuccess() {} }, { focus: true });
    open.push(m);
    await waitAll();
    assert.equal(m.focused()?.props['aria-label'], name);
    if (service.dataset === one) {
      m.change(m.byLabel('Dataset'), 'broken');
      await waitAll();
      assert.match(m.text(), /can't be shown/);
      assert.equal(m.focused()?.props['aria-label'], name, 'one window took the place of another');
    }
    m.unmount();
    assert.equal(doc.activeElement, opener, name);
  }
});
