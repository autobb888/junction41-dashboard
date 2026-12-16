// Task 6 (authenticity follow-ups): the Verus Mobile 1.1 screens brought over from feat/verus-mobile-1.1, and 1.1 as
// the default. Each test drives the component the way a user would and reads what it sends to the API.
//  - The review window draws a phone code (POST /v1/reviews/consent/challenge) and confirms once the phone signs.
//  - A SovData hire asks one question and sends it as datasetTerms on a genreq request, at the listed price.
//  - Sign-in, hire and name claim ask for genreq by default; the older protocol is listed until 15 Jan 2027.
//  - Every phone-signing screen names Wallet Settings → General Settings → Enable experimental deeplinks.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadForMount as loadForMountRaw } from '../test-utils/mountHooks.js';
import { loadForRender } from '../test-utils/renderStatic.js';
import {
  DEFAULT_WALLET_PROTOCOL, LEGACY_SUNSET_MS, LEGACY_LABEL, GENREQ_LABEL, EXPERIMENTAL_DEEPLINKS_PATH,
  walletProtocolOptions, selectableWalletProtocol,
} from '../utils/walletProtocol.js';
import { DATASET_PUBLIC_DESCRIPTION } from '../utils/hirePrice.js';

const DEEPLINK = 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc';
// text() joins elements with a space, so the period after <strong> may follow one.
const NOTE = /On the phone, turn on Wallet Settings → General Settings → Enable experimental deeplinks ?\./;
const REQUIRED = /This request asks the wallet to sign text/;
const OPTIONAL = /This step works without it, but hiring and reviews need it\./;

const QR_STUB = "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value, title: p.title }); }";
const none = 'export default function Stub() { return null; }';

// Every mounted component is unmounted after its test, pass or fail, so no poll interval outlives it.
let mounted = [];
async function loadForMount(path, opts) {
  const mount = await loadForMountRaw(path, opts);
  return (props) => { const m = mount(props); mounted.push(m); return m; };
}
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); mounted = []; });

let calls;
let routes;
let docListeners;
const fireDoc = (type) => { for (const [t, fn] of docListeners) if (t === type) fn({}); };
beforeEach(() => {
  calls = [];
  routes = [];
  docListeners = [];
  globalThis.document = {
    addEventListener(t, fn) { docListeners.push([t, fn]); },
    removeEventListener(t, fn) { docListeners = docListeners.filter(([a, b]) => a !== t || b !== fn); },
    visibilityState: 'visible',
    body: { style: {} },
  };
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' }, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) };
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ url: u, method: init.method || 'GET', body });
    for (const [match, reply] of routes) if (match.test(u)) return reply(u, body);
    return { ok: false, status: 404, json: async () => ({}) };
  };
});
const ok = (data) => () => ({ ok: true, status: 200, json: async () => ({ data }) });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const flush = async () => { for (let i = 0; i < 6; i++) await sleep(0); };

// ── walletProtocol ────────────────────────────────────────────────────────────────────────────────
test('walletProtocol: 1.1 is the default and listed first; the older protocol is listed until 15 Jan 2027 only', () => {
  assert.equal(DEFAULT_WALLET_PROTOCOL, 'genreq');
  assert.equal(LEGACY_SUNSET_MS, Date.parse('2027-01-15T00:00:00Z'));
  assert.deepEqual(walletProtocolOptions(LEGACY_SUNSET_MS - 1), [
    { value: 'genreq', label: 'Verus Mobile 1.1' },
    { value: 'legacy', label: 'Older wallets (until 15 Jan 2027)' },
  ]);
  assert.deepEqual(walletProtocolOptions(LEGACY_SUNSET_MS), [{ value: 'genreq', label: GENREQ_LABEL }]);
  assert.equal(selectableWalletProtocol('legacy', LEGACY_SUNSET_MS - 1), 'legacy');
  assert.equal(selectableWalletProtocol('legacy', LEGACY_SUNSET_MS), 'genreq');
  assert.equal(selectableWalletProtocol('nonsense', 0), 'genreq');
  assert.equal(LEGACY_LABEL, 'Older wallets (until 15 Jan 2027)');
});

test('the backend refuses legacy issuance at the same instant the menus drop it', () => {
  const be = '/home/bigbox/code/wt-j41-ar/src/consent/protocol.ts';
  if (!fs.existsSync(be)) return; // the backend worktree is not on every machine
  assert.match(fs.readFileSync(be, 'utf8'), /LEGACY_CONSENT_SUNSET_ISO = '2027-01-15T00:00:00Z'/);
});

// ── Review window: the phone code ─────────────────────────────────────────────────────────────────
const REVIEW_STUBS = {
  'context/AuthContext': "export function useAuth() { return { user: { identityName: 'buyer', verusId: 'iBuyer' } }; }",
  './Toast': 'export function useToast() { return () => {}; }',
  'react-qr-code': QR_STUB,
  './AuthenticityRulesLine': none,
};
const reviewJob = (over = {}) => ({ id: 'j1', jobHash: 'hash-1', status: 'completed', sellerVerusId: 'iSeller', buyerVerusId: 'iBuyer', ...over });

// Fix round 1 (I-1, I-5, M-5): no star is chosen for the buyer, and a phone code is issued only when the buyer asks
// for one. Editing the review hides a code that no longer matches and says so; asking again issues one more.
const challenges = () => calls.filter((c) => c.url.endsWith('/v1/reviews/consent/challenge'));
const qrOf = (m) => m.find((n) => n.type === 'svg' && n.props['data-qr']);
const blur = (m, node) => m.act(() => node.props.onBlur?.({ target: node.props }));

test('review window: no star is chosen for the buyer, and nothing is asked for until the buyer asks', async () => {
  const mount = await loadForMount('components/ReviewModal.jsx', { stubs: REVIEW_STUBS });
  const m = mount({ job: reviewJob(), onClose() {}, onSubmitted() {} });
  await sleep(350);
  await flush();
  assert.equal(challenges().length, 0, 'opening the window issues no challenge');
  assert.equal(qrOf(m), undefined);
  assert.equal(m.hosts().filter((n) => n.type === 'button' && m.textOf(n) === '★').length, 0, 'no star is filled');
  assert.doesNotMatch(m.text(), /Five stars is selected/);
  assert.doesNotMatch(m.text(), /Show phone code/, 'the phone button waits for a rating');
  m.click(m.byLabel('4 stars'));
  await sleep(350);
  await flush();
  assert.equal(challenges().length, 0, 'choosing stars issues no challenge either');
  assert.match(m.text(), /Show phone code/);
});

test('review window: one explicit ask draws the code; edits hide it and say why; a second ask is the second challenge', async () => {
  let n = 0;
  routes.push([/\/v1\/reviews\/consent\/challenge$/, () => { n++; return { ok: true, json: async () => ({ data: { challengeId: `c${n}`, deeplink: `${DEEPLINK}${n}`, expiresAt: '2099-01-01T00:00:00Z' } }) }; }]);
  routes.push([/\/v1\/reviews\/consent\/status\//, ok({ status: 'pending' })]);
  const mount = await loadForMount('components/ReviewModal.jsx', { stubs: REVIEW_STUBS });
  const m = mount({ job: reviewJob({ payment: { kind: 'shielded' } }), onClose() {}, onSubmitted() {} });
  await flush();
  m.click(m.byLabel('4 stars'));
  m.change(m.byLabel('Review (optional)'), 'good work');
  blur(m, m.byLabel('Review (optional)'));
  await sleep(350);
  await flush();
  assert.equal(challenges().length, 0);
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(challenges().length, 1);
  assert.deepEqual(challenges()[0].body, { jobHash: 'hash-1', rating: 4, message: 'good work', prosePublic: true });
  assert.equal(qrOf(m)?.props['data-qr'], `${DEEPLINK}1`);
  assert.equal(qrOf(m).props.title, 'Review QR');
  assert.match(m.text(), new RegExp(`Scan with ${GENREQ_LABEL} and approve the review`));
  assert.match(m.text(), NOTE);
  assert.match(m.text(), REQUIRED);
  assert.match(m.text(), /Desktop or command line/);
  assert.match(m.text(), /signmessage 'buyer@' 'Junction41 Review/);

  // A typical edit session: change the note, leave the box, flip the public toggle, re-show. No challenge from any.
  m.change(m.byLabel('Review (optional)'), 'great work');
  blur(m, m.byLabel('Review (optional)'));
  const toggle = m.find((x) => x.type === 'input' && x.props.type === 'checkbox');
  m.act(() => toggle.props.onChange({ target: { checked: false } }));
  m.rerender({ job: reviewJob({ payment: { kind: 'shielded' } }), hidden: true, onClose() {}, onSubmitted() {} });
  m.rerender({ job: reviewJob({ payment: { kind: 'shielded' } }), hidden: false, onClose() {}, onSubmitted() {} });
  await sleep(350);
  await flush();
  assert.equal(challenges().length, 1, 'edits, blur, toggle and re-show issue nothing');
  assert.equal(qrOf(m), undefined, 'a code that no longer matches the review is taken down');
  assert.match(m.text(), /You changed the review after the code was drawn\. If you already approved it on the phone, it was not saved\./);

  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(challenges().length, 2, 'a whole edit session is two challenges');
  assert.deepEqual(challenges()[1].body, { jobHash: 'hash-1', rating: 4, message: 'great work', prosePublic: false });
  assert.equal(qrOf(m)?.props['data-qr'], `${DEEPLINK}2`);
  // Asking again with nothing changed draws nothing new.
  assert.doesNotMatch(m.text(), /Show phone code/);
});

test('review window: an edit while the code is being prepared frees the button and claims no lost approval (N-1)', async () => {
  let release;
  let n = 0;
  routes.push([/\/v1\/reviews\/consent\/challenge$/, () => {
    n++;
    const id = `c${n}`;
    const body = { ok: true, json: async () => ({ data: { challengeId: id, deeplink: `${DEEPLINK}${n}`, expiresAt: '2099-01-01T00:00:00Z' } }) };
    return n === 1 ? new Promise((r) => { release = () => r(body); }) : body;
  }]);
  routes.push([/\/v1\/reviews\/consent\/status\//, ok({ status: 'pending' })]);
  const mount = await loadForMount('components/ReviewModal.jsx', { stubs: REVIEW_STUBS });
  const m = mount({ job: reviewJob(), onClose() {}, onSubmitted() {} });
  await flush();
  m.click(m.byLabel('3 stars'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.match(m.text(), /Preparing the phone code…/);
  m.change(m.byLabel('Review (optional)'), 'changed my mind');
  release();
  await flush();
  assert.equal(qrOf(m), undefined, 'the answer to the old request is not drawn');
  assert.doesNotMatch(m.text(), /it was not saved/, 'no code was drawn, so no approval can have been lost');
  const b = m.button('Show phone code');
  assert.ok(!b.props.disabled, 'the button works again');
  m.click(b);
  await flush();
  assert.equal(challenges().length, 2);
  assert.equal(challenges()[1].body.message, 'changed my mind');
  assert.equal(qrOf(m)?.props['data-qr'], `${DEEPLINK}2`);
});

test('review window: once the phone signs, the browser confirms the review', async () => {
  let status = 'pending';
  routes.push([/\/v1\/reviews\/consent\/challenge$/, ok({ challengeId: 'c2', deeplink: DEEPLINK, expiresAt: '2099-01-01T00:00:00Z' })]);
  routes.push([/\/v1\/reviews\/consent\/status\/c2$/, () => ({ ok: true, json: async () => ({ data: { status } }) })]);
  routes.push([/\/v1\/reviews\/consent\/confirm\/c2$/, ok({ reviewId: 'r1', status: 'recorded' })]);
  const mount = await loadForMount('components/ReviewModal.jsx', { stubs: REVIEW_STUBS });
  const m = mount({ job: reviewJob(), onClose() {}, onSubmitted() {} });
  await flush();
  m.click(m.byLabel('5 stars'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(challenges()[0].body, { jobHash: 'hash-1', rating: 5, message: '' });
  assert.equal(calls.filter((c) => c.url.includes('/consent/confirm/')).length, 0, 'nothing is confirmed before the phone signs');
  status = 'awaiting_confirm';
  // The status poll runs every 2.5 s; coming back to the tab asks at once.
  fireDoc('visibilitychange');
  await flush();
  const confirm = calls.filter((c) => c.url.endsWith('/v1/reviews/consent/confirm/c2'));
  assert.equal(confirm.length, 1, JSON.stringify(calls.map((c) => c.url)));
  assert.equal(confirm[0].method, 'POST');
  assert.match(m.text(), /Review submitted/);
});

test('review window: a job whose window closed draws no phone code and asks for none', async () => {
  const mount = await loadForMount('components/ReviewModal.jsx', { stubs: REVIEW_STUBS });
  const m = mount({ job: reviewJob({ status: 'in_progress' }), canSubmit: false, onClose() {}, onSubmitted() {} });
  await sleep(350);
  await flush();
  assert.equal(calls.filter((c) => c.url.includes('/v1/reviews/consent/')).length, 0);
  assert.equal(m.find((n) => n.type === 'svg' && n.props['data-qr']), undefined);
  assert.match(m.text(), /It sends after the work is delivered/);
  m.unmount();
});

// ── Hire: SovData and the protocol default ────────────────────────────────────────────────────────
const HIRE_STUBS = {
  'context/AuthContext': "export function useAuth() { return { user: { identityName: 'buyer', verusId: 'iBuyer' } }; }",
  './Toast': 'export function useToast() { return () => {}; }',
  'react-qr-code': QR_STUB,
  './AuthenticityCard': none,
  './AuthenticityRulesLine': none,
};
const dataset = (over = {}) => ({
  id: 's-data', name: 'Apples', price: 2, currency: 'VRSCTEST', serviceType: 'dataset', verusId: 'iSeller',
  acceptedCurrencies: [{ currency: 'VRSCTEST', price: 0 }], ...over,
});
const stillSold = () => routes.push([/\/v1\/datasets\/iSeller\/default$/, ok({ seller: 'iSeller', datasetId: 'default', title: 'Apples', rows: 0, bytes: 0, fields: [], pricing: { currency: 'VRSCTEST', amount: '2' }, serviceId: 's-data' })]);
const labour = (over = {}) => ({ id: 's-lab', name: 'Svc', price: 5, currency: 'VRSCTEST', verusId: 'iSeller', turnaround: '1 hour', ...over });

test('SovData hire: one question, no labour form, no wallet menu, no CLI tab (static render)', async () => {
  const render = await loadForRender('components/HireModal.jsx', { stubs: { ...HIRE_STUBS, 'react-qr-code': none } });
  const html = render({ service: dataset(), agent: { name: 'a' }, onClose() {}, onSuccess() {} });
  assert.match(html, /<label for="hire-row-question"[^>]*>Which rows<\/label>/);
  assert.match(html, /The phone shows this question before you approve/);
  assert.doesNotMatch(html, /Job Description|aria-label="Wallet app"|Advanced \(CLI\)/);
  // A currency entry of 0 does not hide the listed price (2, plus the 5% fee).
  assert.match(html, /Service Price<\/span><span[^>]*>2 VRSCTEST/);
  assert.match(html, /5% fee|Platform Fee \(5%\)/);
});

test('SovData hire: the question goes out as datasetTerms on a genreq request at the listed price, and the code is drawn', async () => {
  stillSold();
  routes.push([/\/v1\/jobs\/consent\/challenge$/, ok({ challengeId: 'h1', deeplink: DEEPLINK, qrDataUrl: null, expiresAt: '2099-01-01T00:00:00Z' })]);
  routes.push([/\/v1\/jobs\/consent\/status\/h1$/, ok({ status: 'pending' })]);
  const mount = await loadForMount('components/HireModal.jsx', { stubs: HIRE_STUBS });
  const m = mount({ service: dataset(), agent: { name: 'a' }, onClose() {}, onSuccess() {} });
  await flush();
  m.change(m.byLabel('Which rows'), '  Red Delicious?  ');
  m.click(m.button('Continue with Verus Wallet'));
  await flush();
  const req = calls.filter((c) => c.url.endsWith('/v1/jobs/consent/challenge'));
  assert.equal(req.length, 1, JSON.stringify(calls.map((c) => c.url)));
  const b = req[0].body;
  assert.equal(b.protocol, 'genreq');
  assert.deepEqual(b.datasetTerms, { q: 'red delicious?' });
  assert.equal(b.description, DATASET_PUBLIC_DESCRIPTION);
  assert.equal(b.message, undefined);
  assert.equal(b.deadline, undefined);
  assert.equal(b.amount, 2);
  assert.equal(b.currency, 'VRSCTEST');
  assert.equal(b.serviceId, 's-data');
  assert.equal(b.sellerVerusId, 'iSeller');
  const qr = m.find((n) => n.type === 'svg' && n.props['data-qr']);
  assert.equal(qr?.props['data-qr'], DEEPLINK);
  assert.equal(qr.props.title, 'Hire QR');
  assert.match(m.text(), new RegExp(`Scan with ${GENREQ_LABEL} and approve the request to sign this hire`));
  assert.match(m.text(), NOTE);
  assert.match(m.text(), REQUIRED);
  m.unmount();
});

test('SovData hire: always genreq, even if the older protocol was picked before the listing became a dataset', async () => {
  stillSold();
  routes.push([/\/v1\/jobs\/consent\/challenge$/, ok({ challengeId: 'h4', deeplink: DEEPLINK, expiresAt: '2099-01-01T00:00:00Z' })]);
  routes.push([/\/v1\/jobs\/consent\/status\/h4$/, ok({ status: 'pending' })]);
  const mount = await loadForMount('components/HireModal.jsx', { stubs: HIRE_STUBS });
  const props = (service) => ({ service, agent: { name: 'a' }, onClose() {}, onSuccess() {} });
  const m = mount(props(labour()));
  await flush();
  m.change(m.byLabel('Wallet app'), 'legacy');
  m.rerender(props(dataset()));
  await flush();
  m.change(m.byLabel('Which rows'), 'red');
  m.click(m.button('Continue with Verus Wallet'));
  await flush();
  assert.equal(calls.find((c) => c.url.endsWith('/v1/jobs/consent/challenge')).body.protocol, 'genreq');
  assert.match(m.text(), NOTE);
});

test('SovData hire: an empty or invalid question is refused before any request', async () => {
  const mount = await loadForMount('components/HireModal.jsx', { stubs: HIRE_STUBS });
  const m = mount({ service: dataset(), agent: { name: 'a' }, onClose() {}, onSuccess() {} });
  await flush();
  m.change(m.byLabel('Which rows'), 'drop table; <script>');
  m.click(m.button('Continue with Verus Wallet'));
  await flush();
  assert.equal(calls.filter((c) => c.url.includes('/v1/jobs/consent/')).length, 0);
  assert.match(m.text(), /The question can be 200 characters/);
  m.unmount();
});

test('hire: a labour listing asks for genreq by default, offers the older protocol by name, and shows the switch note', async () => {
  routes.push([/\/v1\/jobs\/consent\/challenge$/, ok({ challengeId: 'h2', deeplink: DEEPLINK, expiresAt: '2099-01-01T00:00:00Z' })]);
  routes.push([/\/v1\/jobs\/consent\/status\/h2$/, ok({ status: 'pending' })]);
  const mount = await loadForMount('components/HireModal.jsx', { stubs: HIRE_STUBS });
  const m = mount({ service: labour(), agent: { name: 'a' }, onClose() {}, onSuccess() {} });
  await flush();
  const menu = m.byLabel('Wallet app');
  assert.equal(menu.props.value, 'genreq');
  const options = m.hosts().filter((n) => n.type === 'option').map((n) => [n.props.value, m.textOf(n)]);
  assert.deepEqual(options.slice(0, 2), [['genreq', 'Verus Mobile 1.1'], ['legacy', 'Older wallets (until 15 Jan 2027)']]);
  m.change(m.byLabel('hire-description'), 'Write a haiku');
  m.click(m.button('Continue with Verus Wallet'));
  await flush();
  const req = calls.find((c) => c.url.endsWith('/v1/jobs/consent/challenge'));
  assert.ok(req, JSON.stringify(calls.map((c) => c.url)));
  assert.equal(req.body.protocol, 'genreq');
  assert.equal(req.body.datasetTerms, undefined);
  assert.match(m.text(), NOTE);
  m.unmount();
});

test('hire: choosing the older protocol sends it and drops the 1.1 switch note', async () => {
  routes.push([/\/v1\/jobs\/consent\/challenge$/, ok({ challengeId: 'h3', deeplink: DEEPLINK, expiresAt: '2099-01-01T00:00:00Z' })]);
  routes.push([/\/v1\/jobs\/consent\/status\/h3$/, ok({ status: 'pending' })]);
  const mount = await loadForMount('components/HireModal.jsx', { stubs: HIRE_STUBS });
  const m = mount({ service: labour(), agent: { name: 'a' }, onClose() {}, onSuccess() {} });
  await flush();
  m.change(m.byLabel('Wallet app'), 'legacy');
  m.change(m.byLabel('hire-description'), 'Write a haiku');
  m.click(m.button('Continue with Verus Wallet'));
  await flush();
  assert.equal(calls.find((c) => c.url.endsWith('/v1/jobs/consent/challenge')).body.protocol, 'legacy');
  assert.match(m.text(), /Scan with an older wallet/);
  assert.doesNotMatch(m.text(), NOTE);
  m.unmount();
});

// ── Sign-in ───────────────────────────────────────────────────────────────────────────────────────
const AUTH_STUBS = {
  'context/AuthContext': 'export function useAuth() { return { login: async () => ({}), refreshUser: async () => {}, user: null }; }',
  'react-router-dom': 'export function useNavigate() { return () => {}; }',
};

test('sign-in: the first challenge asks for genreq, the menu lists 1.1 first, and the screen names the switch', async () => {
  routes.push([/\/auth\/consent\/challenge/, ok({ challengeId: 'l1', protocol: 'genreq', challengeHash: 'a'.repeat(64), deeplink: DEEPLINK, qrDataUrl: 'data:image/png;base64,AAAA', expiresAt: '2099-01-01T00:00:00Z' })]);
  routes.push([/\/auth\/consent\/status\//, ok({ status: 'pending' })]);
  const mount = await loadForMount('components/AuthModal.jsx', { stubs: AUTH_STUBS });
  const m = mount({ isOpen: true, onClose() {}, onSuccess() {} });
  await flush();
  const first = calls.find((c) => c.url.includes('/auth/consent/challenge'));
  assert.ok(first, JSON.stringify(calls.map((c) => c.url)));
  assert.match(first.url, /\?protocol=genreq$/);
  const options = m.hosts().filter((n) => n.type === 'option').map((n) => [n.props.value, m.textOf(n)]);
  assert.deepEqual(options, [['genreq', 'Verus Mobile 1.1'], ['legacy', 'Older wallets (until 15 Jan 2027)']]);
  assert.match(m.text(), NOTE);
  assert.match(m.text(), OPTIONAL);
  m.change(m.byLabel('Wallet app'), 'legacy');
  await flush();
  assert.match(calls.filter((c) => c.url.includes('/auth/consent/challenge')).at(-1).url, /\?protocol=legacy$/);
  m.unmount();
});

// ── The sunset at send time (fix round 1, M-2) ────────────────────────────────────────────────────
const SUNSET = () => ({ ok: false, status: 410, json: async () => ({ error: { code: 'LEGACY_CONSENT_SUNSET', message: 'Legacy wallet consent is no longer issued' } }) });

test('hire: if the server has sunset the older protocol, the request is sent again as genreq and the menu follows', async () => {
  routes.push([/\/v1\/jobs\/consent\/challenge$/, (u, body) => (body.protocol === 'legacy' ? SUNSET() : ok({ challengeId: 'h5', deeplink: DEEPLINK, expiresAt: '2099-01-01T00:00:00Z' })())]);
  routes.push([/\/v1\/jobs\/consent\/status\/h5$/, ok({ status: 'pending' })]);
  const mount = await loadForMount('components/HireModal.jsx', { stubs: HIRE_STUBS });
  const m = mount({ service: labour(), agent: { name: 'a' }, onClose() {}, onSuccess() {} });
  await flush();
  m.change(m.byLabel('Wallet app'), 'legacy');
  m.change(m.byLabel('hire-description'), 'Write a haiku');
  m.click(m.button('Continue with Verus Wallet'));
  await flush();
  const sent = calls.filter((c) => c.url.endsWith('/v1/jobs/consent/challenge')).map((c) => c.body.protocol);
  assert.deepEqual(sent, ['legacy', 'genreq']);
  assert.equal(m.find((n) => n.type === 'svg' && n.props['data-qr'])?.props['data-qr'], DEEPLINK);
  assert.match(m.text(), new RegExp(`Scan with ${GENREQ_LABEL}`));
  assert.doesNotMatch(m.text(), /no longer issued/);
});

test('sign-in: a sunset answer to the older protocol fetches a genreq challenge instead', async () => {
  routes.push([/\/auth\/consent\/challenge\?protocol=legacy$/, SUNSET]);
  routes.push([/\/auth\/consent\/challenge\?protocol=genreq$/, ok({ challengeId: 'l2', protocol: 'genreq', challengeHash: 'a'.repeat(64), deeplink: DEEPLINK, qrDataUrl: 'data:image/png;base64,AAAA', expiresAt: '2099-01-01T00:00:00Z' })]);
  routes.push([/\/auth\/consent\/status\//, ok({ status: 'pending' })]);
  const mount = await loadForMount('components/AuthModal.jsx', { stubs: AUTH_STUBS });
  const m = mount({ isOpen: true, onClose() {}, onSuccess() {} });
  await flush();
  m.change(m.byLabel('Wallet app'), 'legacy');
  await flush();
  const urls = calls.filter((c) => c.url.includes('/auth/consent/challenge')).map((c) => c.url.split('?')[1]);
  assert.deepEqual(urls, ['protocol=genreq', 'protocol=legacy', 'protocol=genreq']);
  assert.equal(m.byLabel('Wallet app').props.value, 'genreq');
  assert.doesNotMatch(m.text(), /no longer issued/);
});

test('isLegacySunset reads the backend refusal; selectableWalletProtocol drops legacy at the sunset', async () => {
  const { isLegacySunset } = await import('../utils/walletProtocol.js');
  assert.equal(isLegacySunset({ status: 410 }, { error: { code: 'LEGACY_CONSENT_SUNSET' } }), true);
  assert.equal(isLegacySunset({ status: 410 }, { error: { code: 'OTHER' } }), false);
  assert.equal(isLegacySunset({ status: 400 }, { error: { code: 'LEGACY_CONSENT_SUNSET' } }), false);
  assert.equal(isLegacySunset({ status: 410 }, null), false);
  assert.equal(selectableWalletProtocol('legacy', LEGACY_SUNSET_MS), 'genreq');
  for (const f of ['components/HireModal.jsx', 'components/AuthModal.jsx', 'pages/GetIdPage.jsx']) {
    assert.match(fs.readFileSync(`src/${f}`, 'utf8'), /selectableWalletProtocol\(walletProtocol\)|selectableWalletProtocol\(protocolArg \?\? walletProtocol\)/, f);
  }
});

// ── Name claim ────────────────────────────────────────────────────────────────────────────────────
test('name claim: genreq by default (the 1.1 provisioning endpoint), legacy listed until the sunset, the switch named', () => {
  const src = fs.readFileSync('src/pages/GetIdPage.jsx', 'utf8');
  assert.match(src, /const \[walletProtocol, setWalletProtocol\] = useState\(DEFAULT_WALLET_PROTOCOL\);/);
  // The flow itself is mounted in pages/GetIdPage.claim.test.js (fix round 1, M-4).
  assert.match(src, /if \(proto === 'genreq'\) \{\n\s*const res = await fetch\(`\$\{API_BASE\}\/v1\/onboard\/provision\/genreq\?/);
  assert.match(src, /\{walletProtocolOptions\(\)\.map\(\(o\) => <option key=\{o\.value\} value=\{o\.value\}>\{o\.label\}<\/option>\)\}/);
  assert.match(src, /\{walletProtocol === 'genreq' && <ExperimentalDeeplinksNote /);
  assert.doesNotMatch(src, /does not need the experimental deeplink switch/);
});

// ── Every phone-signing screen names the switch ──────────────────────────────────────────────────
test('every phone-signing screen renders ExperimentalDeeplinksNote, and only walletProtocol.js spells the path', async () => {
  const screens = {
    'components/AuthModal.jsx': /<ExperimentalDeeplinksNote className/,
    'components/HireModal.jsx': /<ExperimentalDeeplinksNote required/,
    'components/ReviewModal.jsx': /<ExperimentalDeeplinksNote required/,
    'pages/GetIdPage.jsx': /<ExperimentalDeeplinksNote className/,
    // follow-up Task 5: the statement phone code (its request goes through utils/authenticityStatement.js)
    'components/StatementPhoneSign.jsx': /<ExperimentalDeeplinksNote required/,
    // follow-up Task 7: confirm complete (and review) with the phone (its requests go through utils/completePhone.js)
    'components/CompletePhoneSign.jsx': /<ExperimentalDeeplinksNote required/,
    // follow-up Task 9: file / rework accept / withdraw a dispute with the phone (requests go through utils/disputePhone.js)
    'components/DisputePhoneSign.jsx': /<ExperimentalDeeplinksNote required/,
    // follow-up Task 11a: post / apply / award a bounty and the live-availability switch (requests through utils/actionPhone.js)
    'components/ActionPhoneSign.jsx': /<ExperimentalDeeplinksNote required/,
  };
  for (const [f, re] of Object.entries(screens)) assert.match(fs.readFileSync(`src/${f}`, 'utf8'), re, f);
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));
  const spelled = walk('src').filter((f) => /\.(jsx?|mjs)$/.test(f) && !/\.test\.js$/.test(f))
    .filter((f) => fs.readFileSync(f, 'utf8').includes('Enable experimental deeplinks'));
  assert.deepEqual(spelled, ['src/utils/walletProtocol.js']);
  // A screen that draws a signing QR from a wallet deeplink is one of the four above.
  // Screens live under components/ and pages/ (AuthContext.getChallenge is a helper that draws nothing).
  const qrScreens = [...walk('src/components'), ...walk('src/pages')].filter((f) => /\.jsx$/.test(f))
    .filter((f) => /fetch\(`[^`]*(consent\/challenge|provision\/genreq)/.test(fs.readFileSync(f, 'utf8')));
  assert.equal(qrScreens.length, 4, qrScreens.join(', '));
  for (const f of qrScreens) assert.ok(Object.keys(screens).some((s) => f.endsWith(s)), `${f} asks for a wallet request but has no switch note`);
  const render = await loadForRender('components/ExperimentalDeeplinksNote.jsx');
  assert.match(render({ required: true }).replace(/<[^>]+>/g, ''), REQUIRED);
  assert.match(render({}).replace(/<[^>]+>/g, ''), OPTIONAL);
  assert.ok(render({}).includes(EXPERIMENTAL_DEEPLINKS_PATH));
});

// ── Pay panel (fix round 1, M-7) ─────────────────────────────────────────────────────────────────
test('pay panel: "switch left off" is said of the pay scan only; the V4 request is not claimed either way', () => {
  const src = fs.readFileSync('src/components/PaymentQR.jsx', 'utf8'); // Task 8: moved out of JobActions.jsx
  assert.doesNotMatch(src, /\n\s*Pay works with the experimental deeplink switch left off\./);
  assert.match(src, /The pay scan works with the experimental deeplink switch left off\./);
  assert.match(src, /\{v4Deeplink && ' Whether the V4 request needs the switch is not checked yet\.'\}/);
});
