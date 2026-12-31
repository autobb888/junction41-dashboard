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

test('the window says who can read the hire before anything is typed', async () => {
  const render = await loadForRender('components/HireModal.jsx', { stubs: HIRE_STUBS });
  const html = render({ service: listing(), agent: { name: 'a' }, onClose() {}, onSuccess() {} });
  assert.ok(html.indexOf('Junction41 can read this hire') > 0 && html.indexOf('Junction41 can read this hire') < html.indexOf('<textarea'));
  for (const [serviceType, title, line] of [['gpu-rental', 'Rent a computer', 'has the login to the computer'], ['api-endpoint', 'Use a model', 'Junction41 can read what goes through it']]) {
    const other = render({ service: { ...listing(), serviceType }, agent: { name: 'a' }, onClose() {}, onSuccess() {} });
    assert.ok(other.includes(line), serviceType);
    assert.ok(other.includes(`>${title}<`), serviceType);
    assert.doesNotMatch(other, /never sealed|dispatcher of your own/, serviceType);
  }
});

test('AgentDetailPage shows the session length per listing and no idle lifecycle block', () => {
  const page = fs.readFileSync('src/pages/AgentDetailPage.jsx', 'utf8');
  assert.match(page, /\{!soldByDataset\(service\) && sessionLengthLabel\(service\) && \(/);
  assert.match(page, /\{sessionLengthLabel\(service\)\}/);
  assert.doesNotMatch(page, /idleTimeout|pauseTTL|Idle timeout|Pause TTL/);
  assert.match(src, /\{sessionLengthLabel\(service\) && \(/);
});

// ── Fix round 1 (M3, M4) ───────────────────────────────────────────────────────────────────────
test('HireModal: an agent listing shows only the Session length line, no raw turnaround; a rental keeps it', async () => {
  const render = await loadForRender('components/HireModal.jsx', { stubs: HIRE_STUBS });
  const html = (service) => render({ service: { ...service, qualifiedName: 'a.sovagent@' }, agent: { name: 'The first of all' }, onClose() {}, onSuccess() {} });
  for (const svc of [listing({ turnaround: '4 hours' }), listing({ turnaround: 'fast' })]) {
    const out = html(svc);
    assert.match(out, /by a\.sovagent@\s*<\/p>/, `${svc.turnaround}: ${out.match(/by [^<]*/)?.[0]}`);
    assert.doesNotMatch(out, new RegExp(`· ${svc.turnaround}`));
  }
  assert.match(html(listing({ turnaround: '2 hours', serviceType: 'gpu-rental' })), /by a\.sovagent@ · 2 hours/);
});

test('AgentDetailPage: no raw turnaround chip beside the Session length; the on-chain Duration row hides there', () => {
  const page = fs.readFileSync('src/pages/AgentDetailPage.jsx', 'utf8');
  assert.match(page, /\{listingTurnaroundText\(service\) && \(/);
  assert.match(page, /<Clock size=\{11\} \/> \{listingTurnaroundText\(service\)\}/);
  assert.doesNotMatch(page, /\{service\.turnaround && \(/);
  assert.match(page, /\{showSessionDuration\(service\) && \(/);
  assert.doesNotMatch(page, /\{sp\.duration != null && \(/);
});

// ── A request to sign is always for what the form says, and a closed window asks for nothing ─────────
import { beforeEach, afterEach } from 'node:test';
import { loadForMount } from '../test-utils/mountHooks.js';
import { datasetListing } from '../utils/listing.js';
import { localDay } from '../utils/date.js';
import { FOUR_KINDS, kindOfDataset } from '../test-utils/datasetKinds.js';

const nothing = 'export default function Stub() { return null; }';
const SET_STUBS = {
  ...HIRE_STUBS, './AuthenticityCard': nothing, './AuthenticityRulesLine': nothing,
  'sovdata/saleWorker.js': 'export const browserProblem = () => null; export const startSaleWorker = () => {};',
  'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }",
};
const waitAll = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
const signRequest = (challengeId) => ({ ok: true, status: 200, json: async () => ({ data: { challengeId, deeplink: 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc', expiresAt: '2099-01-01T00:00:00Z' } }) });
let asked; // every request, in order
let challenge;
let open;
beforeEach(() => {
  asked = []; open = [];
  challenge = async () => signRequest('c1');
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } };
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' }, history: { state: null } };
  globalThis.fetch = async (url) => {
    if (/^\/v1\/accounts\//.test(url)) return { ok: false, status: 404, json: async () => ({ error: { code: 'NOT_FOUND' } }), clone() { return this; } }; // it says nothing about itself
    if (!/^\/v1\/(version|services\/s1|agents\/iSeller)$/.test(url)) asked.push(String(url).replace('/v1/', ''));
    if (String(url).endsWith('/consent/challenge')) return challenge();
    if (String(url) === '/v1/services/s1') return { ok: true, status: 200, json: async () => ({ data: { id: 's1' } }) };
    // The server of these tests is an older one, so every hire here has the older order. The new one: HireModal.order.test.js.
    if (String(url).endsWith('/order')) return { ok: false, status: 404, json: async () => ({ error: { code: 'NOT_FOUND', message: `Route GET ${url} not found` } }) };
    return { ok: true, status: 200, json: async () => ({ data: { status: 'pending' } }) };
  };
});
afterEach(() => open.forEach((m) => m.mounted && m.unmount()));
async function hireForm(props = {}) {
  const mount = await loadForMount('components/HireModal.jsx', { stubs: SET_STUBS });
  const m = mount({ service: listing({ verusId: 'iSeller' }), agent: { name: 'grove', id: 'iSeller' }, onClose() {}, onSuccess() {}, ...props });
  open.push(m);
  await waitAll();
  m.fill = (label, value) => m.change(m.byLabel(label), value);
  m.cli = async () => { m.click(m.button('Advanced (CLI)')); await waitAll(); };
  m.go = async () => { m.click(m.button('Continue with Verus Wallet')); await waitAll(); };
  return m;
}

test('a change after signing started drops the old request: the code on the screen is always for what the form says', async () => {
  const m = await hireForm();
  m.fill('hire-description', 'Write a haiku');
  await m.go();
  assert.ok(m.find((n) => n.props['data-qr']));
  m.fill('hire-description', 'Write a sonnet');
  assert.equal(m.find((n) => n.props['data-qr']), undefined);
  let answer;
  challenge = () => new Promise((r) => { answer = r; });
  await m.go();
  m.fill('hire-description', 'Write a limerick');
  answer(signRequest('c2'));
  await waitAll();
  assert.equal(m.find((n) => n.props['data-qr']), undefined, 'an answer for the older text is not shown');
});

test('the text to sign is the text that is sent, with spaces and line breaks at its ends', async () => {
  const m = await hireForm();
  const bodies = [];
  const before = globalThis.fetch;
  globalThis.fetch = async (url, init) => { if (init?.body) bodies.push(JSON.parse(init.body)); return before(url, init); };
  await m.cli();
  m.fill('hire-description', '  Say "hi" | twice.\n\nThen stop. 🙂 \n ');
  const toSign = m.find((n) => /^J41-JOB\|/.test(n.props.children)).props.children;
  m.fill('hire-signature', 'AbCd=');
  m.act(() => m.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} }));
  await waitAll();
  assert.equal(bodies.length, 1);
  assert.equal(bodies[0].description, 'Say "hi" | twice.\n\nThen stop. 🙂');
  assert.ok(toSign.includes(`|Desc:${bodies[0].description}|Amt:`), toSign);
});

test('closed while the request to sign is being made: its answer starts no status poll', async () => {
  const m = await hireForm({ onClose: () => m.unmount() });
  m.fill('hire-description', 'Write a haiku');
  let answer;
  challenge = () => new Promise((r) => { answer = r; });
  await m.go();
  assert.deepEqual(asked, ['jobs/consent/challenge']);
  const real = globalThis.setInterval;
  let polls = 0;
  globalThis.setInterval = () => { polls += 1; return 1; };
  try {
    m.click(m.button('Cancel'));
    answer(signRequest('c9'));
    await waitAll();
  } finally { globalThis.setInterval = real; }
  assert.equal(polls, 0);
});

// ── A dataset ───────────────────────────────────────────────────────────────
// One dataset of a catalog has a window of its own: components/datasets/DatasetHire.test.js.
const GUIDE = 'https://docs.junction41.io/dispatcher/hiring#hiring-a-dataset';

test('where the fee stands it says that a refund does not bring it back', async () => {
  const m = await hireForm({ service: listing({}) });
  assert.match(m.text().replace(/\s+/g, ' '), /Junction41's fee \(5%\).*Junction41's fee isn't returned if a dispute ends in a refund\./);
});

test('while the button is grey it says what is missing, and a press on that goes to the field', async () => {
  const m = await hireForm({ service: listing({}) });
  const missing = () => m.find((n) => n.props.id === 'hire-missing');
  const says = () => [m.textOf(missing()).trim(), missing().props.children.props.htmlFor];
  assert.equal(m.button('Continue with Verus Wallet').props.disabled, true);
  assert.deepEqual(says(), ['First write what you want done.', 'hire-description']);
  assert.equal(m.button('Continue with Verus Wallet').props['aria-describedby'], 'hire-missing');
  await m.cli();
  assert.deepEqual(says(), ['First write what you want done.', 'hire-description']);
  m.fill('hire-description', 'Write a haiku');
  assert.deepEqual(says(), ['Run the command, then paste the signature.', 'hire-signature']);
  m.fill('hire-signature', 'AbCd=');
  assert.equal(missing(), undefined);
  assert.equal(m.button('Send the signed order').props.disabled, false);
});

test('a hire of anything else does not speak of rows', async () => {
  const m = await hireForm({ service: listing({}) });
  assert.match(m.text(), /Sign Your Request/);
  assert.doesNotMatch(m.text(), /open the rows|Junction41 dispatcher|j41-dispatcher|Which rows/);
});

test('the window of a dataset sold by the row, whole, both ways and of a file opens, with its price in words', async () => {
  for (const { dataset, says, holds } of FOUR_KINDS) {
    const m = await hireForm({ service: datasetListing(dataset), datasets: FOUR_KINDS.map((k) => k.dataset) });
    assert.ok(m.text().includes(says), says);
    assert.match(m.text(), holds);
    assert.ok(m.button('Check the price'));
    assert.doesNotMatch(m.text(), /Sign Your Request|can't be shown/);
  }
});

test('a window that cannot be drawn can be closed, and the page behind it stays', async () => {
  let closed = 0;
  const m = await hireForm({ service: datasetListing(kindOfDataset('broken', { pricing: FOUR_KINDS[0].dataset.pricing, fields: null })), onClose: () => { closed += 1; } });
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
    assert.deepEqual(asked, [], 'nothing is asked of the server');
  }
});

test('the window of a seller without a catalog closes, and names no command for a coin that cannot be paid', async () => {
  for (const close of [WAYS_OUT['×'], WAYS_OUT.Escape]) {
    const m = await closable((props) => hireForm({ ...props, service: apples('VRSCTEST') }));
    close(m);
    assert.equal(m.mounted, false);
  }
  const m = await hireForm({ service: apples('vETH') });
  assert.match(m.text(), /priced in vETH\. Only VRSCTEST can be paid on Junction41/);
  assert.doesNotMatch(m.text(), /j41-dispatcher hire/);
});

// ── The focus ───────────────────────────────────────────────────────────────
test('each window takes the focus when it opens and gives it back when it closes, also one that cannot be drawn', async () => {
  const one = FOUR_KINDS[0].dataset;
  const broken = { ...one, datasetId: 'broken', fields: null };
  for (const [name, service] of [['Hire a sovagent', listing({})], ['How to hire this dataset', apples('VRSCTEST')], ['Hire a dataset', datasetListing(one)], ['Hire a dataset', datasetListing(broken)]]) {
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

// ── What the buyer starts with ───────────────────────────────────────────────
// The task used to start as the seller's own advertisement, and the deadline as "in an hour": who just went on signed both.
const ADVERT = 'I write haikus about anything.';
const advertised = (extra) => listing({ verusId: 'iSeller', description: ADVERT, ...extra });
const typed = (m, id) => m.byLabel(id).props.value;
const lineToSign = (m) => m.find((n) => /^J41-JOB\|/.test(n.props.children)).props.children;
/** The bodies that are posted from now on. */
function posted() {
  const bodies = [], before = globalThis.fetch;
  globalThis.fetch = async (url, init) => { if (init?.body) bodies.push(JSON.parse(init.body)); return before(url, init); };
  return bodies;
}
const inMinutes = (n) => { const d = new Date(Date.now() + n * 60_000); return [localDay(d), [d.getHours(), d.getMinutes()].map((x) => String(x).padStart(2, '0')).join(':')]; };

test('the task starts empty, with a hint of what to write: the words that are signed are the buyer\'s own', async () => {
  const m = await hireForm({ service: advertised() });
  assert.equal(typed(m, 'hire-description'), '');
  assert.match(m.byLabel('hire-description').props.placeholder, /what you want done/i);
  assert.ok(m.text().includes(ADVERT), 'what the seller offers still stands above');
  assert.equal(m.button('Continue with Verus Wallet').props.disabled, true, 'nothing to sign yet');
  m.fill('hire-description', 'A haiku about rain');
  await m.cli();
  assert.ok(lineToSign(m).includes('|Desc:A haiku about rain|'));
});

test('a draft that an older page kept is not put back if it is only the advertisement; a buyer\'s own is', async () => {
  for (const [description, comesBack] of [[ADVERT, ''], ['A haiku about rain', 'A haiku about rain']]) {
    globalThis.sessionStorage = { getItem: (name) => (name === 'hire-draft' ? JSON.stringify({ serviceId: 's1', description, message: 'Thanks' }) : null), setItem() {}, removeItem() {} };
    const m = await hireForm({ service: advertised() });
    assert.equal(typed(m, 'hire-description'), comesBack);
    assert.equal(typed(m, 'hire-message'), 'Thanks');
  }
});

test("a draft is put back only for the person who typed it", async () => {
  const kept = {};
  globalThis.sessionStorage = { getItem: (name) => kept[name] ?? null, setItem(name, text) { kept[name] = text; }, removeItem() {} };
  const first = await hireForm();
  first.fill('hire-description', 'A haiku about rain');
  await waitAll();
  assert.equal(typed(await hireForm(), 'hire-description'), 'A haiku about rain');
  kept['hire-draft'] = JSON.stringify({ ...JSON.parse(kept['hire-draft']), buyer: 'iSomebodyElse' });
  assert.equal(typed(await hireForm(), 'hire-description'), '');
});

test('there is no deadline until one is picked, and it can be taken out again', async () => {
  const m = await hireForm({ service: advertised() });
  const bodies = posted();
  assert.deepEqual([typed(m, 'hire-deadline-date'), typed(m, 'hire-deadline-time')], ['', '']);
  m.fill('hire-description', 'A haiku');
  await m.go();
  assert.equal('deadline' in bodies[0], false);
  await m.cli();
  assert.ok(lineToSign(m).includes('|Deadline:None|'));
  const [day, time] = inMinutes(3 * 24 * 60);
  m.fill('hire-deadline-date', day);
  m.fill('hire-deadline-time', time);
  assert.ok(lineToSign(m).includes(`|Deadline:${day}T${time}|`));
  m.fill('hire-deadline-date', '');
  assert.ok(lineToSign(m).includes('|Deadline:None|'));
  assert.equal(typed(m, 'hire-deadline-time'), '', 'no time stays without its day');
  m.fill('hire-deadline-time', '23:59');
  assert.ok(lineToSign(m).includes(`|Deadline:${localDay()}T23:59|`), 'a time alone is today');
});

test('a deadline that has passed is not signed, by phone or by command', async () => {
  const m = await hireForm({ service: advertised() });
  const bodies = posted();
  m.fill('hire-description', 'A haiku');
  const [day, time] = inMinutes(-10);
  for (const [d, t] of [[day, time], [localDay(new Date(Date.now() - 48 * 3600_000)), '']]) {
    m.fill('hire-deadline-date', '');
    m.fill('hire-deadline-date', d);
    if (t) m.fill('hire-deadline-time', t);
    assert.match(m.text(), /This deadline has passed/);
    await m.go();
    await m.cli();
    m.fill('hire-signature', 'AbCd=');
    m.act(() => m.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} }));
    await waitAll();
    assert.deepEqual(bodies, [], `${d} ${t}`);
    m.click(m.button('📱 Verus Wallet'));
  }
  const [later, at] = inMinutes(30);
  m.fill('hire-deadline-date', later);
  m.fill('hire-deadline-time', at);
  assert.doesNotMatch(m.text(), /This deadline has passed/);
  await m.go();
  assert.equal(bodies[0].deadline, `${later}T${at}`);
});

test('the line to sign is the one that the backend builds (generateJobRequestMessage), to the byte', async () => {
  const m = await hireForm({ service: advertised() });
  m.fill('hire-description', 'A haiku');
  await m.cli();
  const line = (deadline) => new RegExp(`^J41-JOB\\|To:iSeller\\|Desc:A haiku\\|Amt:5\\.0000 VRSCTEST\\|Fee:0\\.2500 VRSCTEST\\|Pay:prepay\\|SovGuard:no\\|Retain:none\\|Train:no\\|3rdParty:no\\|DelAttest:yes\\|Deadline:${deadline}\\|Ts:\\d{10}\\|I request this job and agree to pay upfront before work begins\\.$`);
  assert.match(lineToSign(m), line('None'));
  m.fill('hire-deadline-date', '2099-12-31');
  assert.match(lineToSign(m), line('2099-12-31'));
  m.fill('hire-deadline-time', '14:30');
  assert.match(lineToSign(m), line('2099-12-31T14:30'));
});

test('there is no box for SovGuard: what the listing asks for is signed, and whether it is there stands in one line', async () => {
  const guard = (m) => /\|SovGuard:(yes|no)\|/.exec(lineToSign(m))[1];
  const none = 'The seller asks for SovGuard, but there is none at the moment, so nothing is checked.';
  const there = /SovGuard checks what you and the seller write and send\. The seller asks for it\./;
  for (const [over, signed, says] of [[{}, 'no', null], [{ sovguard: false, sovguardThere: true }, 'no', null], [{ sovguard: true, sovguardThere: false }, 'yes', none], [{ sovguard: true, sovguardThere: true }, 'yes', there], [{ sovguard: true }, 'yes', null]]) {
    const m = await hireForm({ service: advertised(over) });
    m.fill('hire-description', 'A haiku');
    await m.cli();
    assert.equal(guard(m), signed, JSON.stringify(over));
    assert.equal(m.hosts().filter((n) => n.props.type === 'checkbox').length, 0);
    const text = m.text().replace(/\s+/g, ' ');
    if (says === null) assert.doesNotMatch(text, /SovGuard (checks|for)|asks for SovGuard/);
    else assert.ok(typeof says === 'string' ? text.includes(says) : says.test(text), text);
  }
});

test('above the place to sign it says who gets the money, and who alone can send it back', async () => {
  const m = await hireForm({ service: advertised() });
  const text = m.text().replace(/\s+/g, ' ');
  const said = text.indexOf('You pay the seller directly. Junction41 never holds that money, so only the seller can send it back.');
  assert.ok(said > 0 && said < text.indexOf('Sign Your Request'), text);
});

// ── The price in the chosen currency (the backend refuses a hire in one without a price of its own: CURRENCY_NOT_ACCEPTED) ──
const priced = (...pairs) => listing({ verusId: 'iSeller', price: pairs[0][1], currency: pairs[0][0], acceptedCurrencies: pairs.map(([currency, price]) => ({ currency, price })) });
const words = (m) => m.text().replace(/\s+/g, ' ');

test('a currency without a price of its own shows no number of another one, and is not offered', async () => {
  const m = await hireForm({ service: priced(['USDT', 5], ['VRSC', 0]) });
  assert.match(words(m), /Service Price 5 USDT/);
  const none = m.button('VRSC: no price');
  assert.equal(none.props.disabled, true);
  assert.match(words(m), /This listing has no price in VRSC, so it can't be hired in it\./);
  assert.doesNotMatch(words(m), /5 VRSC|0 VRSC/);
});

test('the form starts with the first currency that has a price', async () => {
  const m = await hireForm({ service: priced(['VRSC', 0], ['USDT', 5]) });
  const bodies = posted();
  assert.match(words(m), /Service Price 5 USDT/);
  assert.doesNotMatch(words(m), /5 VRSC|0 VRSC/);
  m.fill('hire-description', 'A haiku');
  await m.go();
  assert.deepEqual([bodies[0].amount, bodies[0].currency], [5, 'USDT']);
});

test('each currency has its own price, on the screen and in what is sent', async () => {
  const m = await hireForm({ service: priced(['USDT', 5], ['VRSC', 100]) });
  const bodies = posted();
  m.fill('hire-description', 'A haiku');
  m.click(m.button('100 VRSC'));
  assert.match(words(m), /Service Price 100 VRSC .*Total 105\.0000 VRSC/);
  assert.doesNotMatch(words(m), /no price/);
  await m.go();
  assert.deepEqual([bodies[0].amount, bodies[0].currency, bodies[0].fee], [100, 'VRSC', 5]);
});

test('a listing with two prices in its only currency: the form says so, shows none of them and gives nothing to sign', async () => {
  const m = await hireForm({ service: priced(['VRSCTEST', 5], ['VRSCTEST', 7]) });
  assert.match(words(m), /This listing has more than one price in VRSCTEST, so it can't be hired in it\./);
  assert.doesNotMatch(words(m), /[057] VRSCTEST|Sign Your Request|Payment Breakdown|Continue with Verus Wallet/);
  const bodies = posted();
  m.fill('hire-description', 'A haiku');
  m.act(() => m.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} }));
  await waitAll();
  assert.deepEqual(bodies, []);
});

test('the same price twice is one price, and a listing that asks nothing stays free', async () => {
  const twice = await hireForm({ service: priced(['VRSCTEST', 0.5], ['VRSCTEST', 0.5]) });
  assert.match(words(twice), /Service Price 0\.5 VRSCTEST/);
  assert.doesNotMatch(words(twice), /Pay with|no price/);
  const free = await hireForm({ service: priced(['VRSCTEST', 0], ['USDT', 0]) });
  assert.match(words(free), /Service Price 0 VRSCTEST/);
  assert.doesNotMatch(words(free), /no price/);
  free.fill('hire-description', 'A haiku');
  await free.go();
  assert.match(words(free), /This is a free service and cannot be hired/);
});
