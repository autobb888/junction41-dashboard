// The phone has signed and Junction41 has the answer, but its Verus node is away or a block behind, so the answer isn't checked yet. Every page that waits
// for a phone says so beside the code, and goes on asking. Nothing counts before the check. Anybody who sees the code can send an answer that is wrong: so the
// code stays, and the page says why such an answer didn't count. The key of one's hires has it in hires/HireKey.test.js.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadForMount } from '../test-utils/mountHooks.js';

const HERE = /Your phone's answer is here\. Junction41 is still checking it\. Leave this page open: nothing is sent before that\./;
const REFUSED = /An answer that came for this code didn't count, because its signature isn't valid\./;
const DEEPLINK = 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc';
const nothing = 'export default function Stub() { return null; }';
const toast = 'export const useToast = () => () => {};';
const STUBS = {
  'context/AuthContext': "const auth = { user: { identityName: 'mia', verusId: 'iMe' }, requireAuth() {}, refreshUser() {}, login: async () => ({}) }; export const useAuth = () => auth;",
  'context/IdentityContext': 'export const useDisplayName = (v) => v;',
  './Toast': toast, '../Toast': toast, './SignCopyButtons': nothing, './AuthenticityCard': nothing, './AuthenticityRulesLine': nothing,
  'sovdata/saleWorker.js': 'export const browserProblem = () => null; export const startSaleWorker = () => {};',
  'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }",
};

let server, open, looks, keys, closed;
beforeEach(() => {
  [open, looks, keys, closed] = [[], new Set(), new Set(), 0];
  server = { status: { status: 'pending' }, confirms: 0, asked: 0, expiresAt: '2099-01-01T00:00:00Z' };
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/', pathname: '/', host: 'x' }, history: { state: null } };
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.localStorage = globalThis.sessionStorage;
  globalThis.document = {
    visibilityState: 'visible', body: { style: {} }, activeElement: null, querySelectorAll: () => [],
    addEventListener: (type, fn) => { ({ visibilitychange: looks, keydown: keys })[type]?.add(fn); }, removeEventListener: (_, fn) => { looks.delete(fn); keys.delete(fn); },
  };
  const reply = (status, data) => { const r = { ok: status < 400, status, headers: { get: () => null }, json: async () => ({ data }), clone: () => r }; return r; };
  globalThis.fetch = async (url) => {
    if (/challenge(\?.*)?$/.test(url)) {
      server.asked += 1;
      return reply(200, { challengeId: `c${server.asked}`, protocol: 'genreq', challengeHash: 'a'.repeat(64), deeplink: DEEPLINK, message: 'J41-…', lines: [], expiresAt: server.expiresAt });
    }
    if (/\/status\//.test(url)) return url.endsWith(server.isSilentAbout) ? new Promise(() => {}) : reply(200, server.status);
    if (/\/confirm\//.test(url)) { server.confirms += 1; return reply(200, {}); }
    if (/\/order$/.test(url)) return reply(404, {});
    if (/\/me\/authenticity$/.test(url)) return reply(200, { identity: 'iMe', warnings: [WARNING], flags: [], statementsTruncated: false });
    return reply(200, /services\/s1$/.test(url) ? { id: 's1' } : /categories$/.test(url) ? [] : {});
  };
});
afterEach(() => {
  open.forEach((m) => m.mounted && m.unmount());
  for (const name of ['window', 'document', 'sessionStorage', 'localStorage']) delete globalThis[name];
});
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => { setTimeout(r, 0); }); };
const wait = async (ms) => { await new Promise((r) => { setTimeout(r, ms); }); await settle(); };

async function show(path, props, stubs = {}) {
  const m = (await loadForMount(null, { source: `import Window from './${path}'; export default Window;`, stubs: { ...STUBS, ...stubs } }))({ onClose: () => { closed += 1; }, ...props });
  open.push(m);
  await settle();
  m.press = async (label) => { m.click(m.button(label)); await settle(); };
  m.qr = () => m.find((n) => n.props['data-qr'] || (n.type === 'img' && /QR/.test(n.props.alt ?? '')) || n.props.href === DEEPLINK);
  return m;
}
const service = { id: 's1', verusId: 'iSeller', name: 'A model', description: 'x', serviceType: 'model', price: 5, currency: 'VRSCTEST', acceptedCurrencies: [{ currency: 'VRSCTEST', price: 5 }] };
const job = { id: 'j1', jobHash: 'h1', status: 'delivered', currency: 'VRSCTEST', amount: 5, buyerVerusId: 'iMe', sellerVerusId: 'iSeller', payment: { verified: true, txid: 't', platformFeeTxid: 'f' } };

const WARNING = {
  id: 'w1', ruleId: 'R5_fresh_private_cohort', label: 'many fresh accounts', warnedAt: '2026-12-05T00:00:00.000Z', graceUntil: '2026-12-13T00:00:00.000Z',
  graceLastDay: '2026-12-12', evidence: [], evidenceDigest: 'd'.repeat(64), statements: [], canAddStatement: true,
};

/** Each up to the code. */
const PAGES = {
  'signing in': () => show('components/AuthModal', { isOpen: true, onSuccess() {} }, { 'react-router-dom': 'export function useNavigate() { return () => {}; }' }),
  'an order of a model': async () => {
    const m = await show('components/HireModal', { service, agent: { name: 'grove', id: 'iSeller' }, onSuccess() {} });
    m.change(m.byLabel('hire-description'), 'Ten answers');
    await m.press('Continue with Verus Wallet');
    return m;
  },
  'a dispute': async () => {
    const m = await show('components/DisputeModal', { job, dispute: null, role: 'buyer', onAction() {} });
    m.change(m.byLabel('Dispute reason'), 'The output was empty and nobody answers.');
    await m.press('Sign with Verus Mobile');
    await m.press('Show phone code');
    return m;
  },
  'a review': async () => {
    const m = await show('components/ReviewModal', { job, onSubmitted() {} });
    m.click(m.byLabel('4 stars'));
    await m.press('Show phone code');
    return m;
  },
  'accepting the work': async () => {
    const m = await show('components/CompletePhoneSign', { job, onCompleted() {} });
    await m.press('Show phone code');
    return m;
  },
  'a statement': async () => {
    const m = await show('components/MyAuthenticityPanel', {});
    m.change(m.byLabel('Add a statement (one per warning or flag)'), 'my side');
    await m.press('Show phone code');
    return m;
  },
  'any other action': async () => {
    const m = await show('components/ActionPhoneSign', { action: 'api_access', payload: {}, changeKey: 'a', onDone() {} });
    await m.press('Show phone code');
    return m;
  },
};
/** What the phone signed goes on by itself once it is checked. */
const GOES_ON = ['a dispute', 'a review', 'accepting the work', 'a statement', 'any other action'];

for (const [name, ask] of Object.entries(PAGES)) {
  test(`${name}: while Junction41 still checks the phone's answer the page says so, and confirms nothing`, async () => {
    const m = await ask();
    assert.ok(m.qr(), m.text());
    assert.doesNotMatch(m.text(), HERE);
    server.status = { status: 'pending', phoneAnswered: true };
    await wait(2700);
    assert.match(m.text(), HERE);
    assert.ok(m.qr(), 'it can be somebody else\'s answer, so the code stays');
    assert.doesNotMatch(m.text(), /Waiting for (the phone|you to approve|approval)/);
    assert.equal(server.confirms, 0);

    server.status = { status: 'pending', answerRefused: 'INVALID_SIGNATURE' }; // it was, and the request stands
    await wait(2700);
    assert.doesNotMatch(m.text(), HERE);
    assert.match(m.text(), REFUSED);
    assert.ok(m.qr());
    assert.equal(server.confirms, 0);

    if (!GOES_ON.includes(name)) return;
    server.status = { status: 'pending', phoneAnswered: true };
    await wait(2700);
    server.status = { status: 'awaiting_confirm', verusId: 'iMe' };
    await wait(2700);
    assert.equal(server.confirms, 1);
    assert.doesNotMatch(m.text(), HERE);
    assert.doesNotMatch(m.text(), REFUSED);
  });

  test(`${name}: the request ran out before its answer was found wrong, and the page says both`, async () => {
    const m = await ask();
    server.status = { status: 'expired', answerRefused: 'INVALID_SIGNATURE' };
    await wait(2700);
    assert.match(m.text(), REFUSED);
    assert.match(m.text(), /expired/);
    assert.equal(server.confirms, 0);
  });
}

test('why an answer didn\'t count stands beside its own code, and not beside a new one', async () => {
  const m = await PAGES['a review']();
  server.status = { status: 'pending', answerRefused: 'INVALID_SIGNATURE' };
  await wait(2700);
  assert.match(m.text(), REFUSED);
  server.isSilentAbout = '/c2';
  m.click(m.byLabel('3 stars'));
  await m.press('Show phone code');
  assert.equal(server.asked, 2);
  assert.ok(m.qr());
  assert.doesNotMatch(m.text(), REFUSED);
});

test('an order of a model: the time of the request doesn\'t run out in the page while Junction41 checks the answer', async () => {
  server.expiresAt = new Date(Date.now() + 2000).toISOString();
  const m = await PAGES['an order of a model']();
  server.status = { status: 'pending', phoneAnswered: true };
  await wait(2700);
  await wait(2700);
  assert.match(m.text(), HERE);
  assert.doesNotMatch(m.text(), /expired/);
  m.act(() => keys.forEach((fn) => fn({ key: 'Escape', preventDefault() {} })));
  await settle();
  assert.equal(closed, 0, 'its window is held as long as the request stands');
  server.status = { status: 'awaiting_confirm', verusId: 'iMe', identityName: 'mia' };
  await wait(2700);
  m.button('Confirm hire as mia');
});

test('every part that draws a request to sign, or for a key, can say that the answer is here, and why one didn\'t count', () => {
  const FREE = {
    'components/datasets/PaySalePanel.jsx': 'a payment: the chain says when it is there',
    'components/PaymentQR.jsx': 'a payment: the chain says when it is there',
    'components/RefundPayPanel.jsx': 'a payment: the chain says when it is there',
    'components/IdentityUpdatePhone.jsx': 'the answer is the id of a transaction, and the page says already that it waits for the block',
  };
  const root = new URL('../', import.meta.url);
  const read = (file) => fs.readFileSync(new URL(file, root), 'utf8');
  const drawing = fs.readdirSync(root, { recursive: true }).filter((file) => file.endsWith('.jsx') && file !== 'components/WalletRequest.jsx' && /<QRCode|<WalletRequest|safeWalletDeeplink\(/.test(read(file)));
  assert.ok(drawing.length > 15);
  assert.deepEqual(drawing.filter((file) => !/isAnswered=\{/.test(read(file)) && !FREE[file]), []);
  assert.deepEqual(Object.keys(FREE).filter((file) => !drawing.includes(file) || /isAnswered/.test(read(file))), []);
  // For a key the reason comes as `lastError`, with sentences of its own.
  assert.deepEqual(drawing.filter((file) => !/answerRefused=\{/.test(read(file)) && !FREE[file] && !/<WalletRequest makesKey/.test(read(file))), []);
});
