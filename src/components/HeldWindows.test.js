// A window whose request the phone has: only this page can finish it. So a press beside the window and Escape do nothing then, and × takes the request
// back, says so, and leaves the window open. The next × closes it. The sealed order and the order for a dataset have theirs in hires/SealedHire.test.js
// and datasets/SaleHire.test.js.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadForMount } from '../test-utils/mountHooks.js';

const DEEPLINK = 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc';
const nothing = 'export default function Stub() { return null; }';
const toast = 'export const useToast = () => () => {};';
const STUBS = {
  'context/AuthContext': "const auth = { user: { identityName: 'mia', verusId: 'iMe' }, requireAuth() {}, refreshUser() {} }; export const useAuth = () => auth;",
  'context/IdentityContext': 'export const useDisplayName = (v) => v;',
  './Toast': toast, '../Toast': toast, './SignCopyButtons': nothing, './AuthenticityCard': nothing, './AuthenticityRulesLine': nothing,
  'sovdata/saleWorker.js': 'export const browserProblem = () => null; export const startSaleWorker = () => {};',
  'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }",
};

let server, keys, open, closed;
beforeEach(() => {
  [keys, open, closed] = [[], [], 0];
  server = { status: { status: 'pending' }, confirm: null };
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/', pathname: '/' }, history: { state: null } };
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.document = {
    visibilityState: 'visible', body: { style: {} }, activeElement: null, querySelectorAll: () => [],
    addEventListener: (type, fn) => { if (type === 'keydown') keys.push(fn); }, removeEventListener: (_, fn) => { keys = keys.filter((k) => k !== fn); },
  };
  const reply = (status, data) => { const r = { ok: status < 400, status, headers: { get: () => null }, json: async () => ({ data }), clone: () => r }; return r; };
  globalThis.fetch = async (url) => {
    if (/challenge$/.test(url)) return reply(200, { challengeId: 'c1', deeplink: DEEPLINK, message: 'J41-…', lines: [], expiresAt: '2099-01-01T00:00:00Z' });
    if (/\/status\//.test(url)) return reply(200, server.status);
    if (/\/confirm\//.test(url)) return server.confirm ?? reply(200, {});
    if (/\/order$/.test(url)) return reply(404, {});
    return reply(200, /services\/s1$/.test(url) ? { id: 's1' } : /categories$/.test(url) ? [] : {});
  };
});
afterEach(() => {
  open.forEach((m) => m.mounted && m.unmount());
  for (const name of ['window', 'document', 'sessionStorage']) delete globalThis[name];
});
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => { setTimeout(r, 0); }); };

async function show(source, props) {
  const m = (await loadForMount(null, { source, stubs: STUBS }))({ onClose: () => { closed += 1; }, ...props });
  open.push(m);
  await settle();
  m.press = async (label) => { m.click(m.button(label)); await settle(); };
  m.qr = () => m.find((n) => n.props['data-qr']);
  return m;
}
const windowOf = (path) => `import Window from './${path}'; export default Window;`;
const service = { id: 's1', verusId: 'iSeller', name: 'A model', description: 'x', serviceType: 'model', price: 5, currency: 'VRSCTEST', acceptedCurrencies: [{ currency: 'VRSCTEST', price: 5 }] };
const job = { id: 'j1', jobHash: 'h1', status: 'delivered', currency: 'VRSCTEST', amount: 5, sellerVerusId: 'iSeller' };

/** Each window with a request, up to the code. `beside`: a press beside it closes it, while the phone has nothing. */
const WINDOWS = {
  'an order of a model': { beside: true, says: /The request to your phone is taken back, so nothing was ordered\./, async ask() {
    const m = await show(windowOf('components/HireModal'), { service, agent: { name: 'grove', id: 'iSeller' }, onSuccess() {} });
    m.change(m.byLabel('hire-description'), 'Ten answers');
    await m.press('Continue with Verus Wallet');
    return m;
  } },
  'a dispute': { says: /The request to your phone is taken back, so it isn't used, even if you approved it there\./, async ask() {
    const m = await show(windowOf('components/DisputeModal'), { job, dispute: null, role: 'buyer', onAction() {} });
    m.change(m.byLabel('Dispute reason'), 'The output was empty and nobody answers.');
    await m.press('Sign with Verus Mobile');
    await m.press('Show phone code');
    return m;
  } },
  'an offer to do the work again': { says: /The request to your phone is taken back, so it isn't used/, cancel: 'Close', async ask() {
    const dispute = { id: 'd1', action: 'rework', rework_accepted: null, response: 'I will redo it', rework_cost: 0, reason: 'x', dispute_cycle: 1 };
    const m = await show(windowOf('components/DisputeModal'), { job, dispute, role: 'buyer', onAction() {} });
    await m.press('Sign with Verus Mobile');
    await m.press('Show phone code');
    return m;
  } },
  'a bounty': { beside: true, says: /The request to your phone is taken back, so it isn't used/, async ask() {
    const m = await show(windowOf('components/PostBountyModal'), { isOpen: true, onSuccess() {} });
    m.change(m.byLabel('bounty-title'), 'Translate');
    m.change(m.byLabel('bounty-description'), 'Ten pages');
    m.change(m.byLabel('bounty-amount'), '5');
    await m.press('Sign with Verus Mobile');
    await m.press('Show phone code');
    return m;
  } },
  'a review': { says: /The request to your phone is taken back, so it isn't used/, async ask() {
    const m = await show(windowOf('components/ReviewModal'), { job, onSubmitted() {} });
    m.click(m.byLabel('4 stars'));
    await m.press('Show phone code');
    return m;
  } },
  'a page in the window for looking around': { beside: true, says: /The request to your phone is taken back, so it isn't used/, async ask() {
    const m = await show(`
      import { createElement } from 'react';
      import Panel from './swam/Panel';
      import ActionPhoneSign from './components/ActionPhoneSign';
      export default function Browse(props) { return createElement(Panel, { title: 'Browse', ...props }, createElement(ActionPhoneSign, { action: 'api_access', payload: {}, changeKey: 'a', onDone() {} })); }`);
    await m.press('Show phone code');
    return m;
  } },
};
const cross = (m) => m.find((n) => n.type === 'button' && /^Close/.test(n.props['aria-label'] ?? ''));
async function escape(m) { m.act(() => keys.forEach((fn) => fn({ key: 'Escape', preventDefault() {} }))); await settle(); }
async function beside(m) {
  const target = m.find((n) => /inset-0|swam-backdrop/.test(n.props.className ?? ''));
  m.act(() => { for (const press of ['onMouseDown', 'onClick']) target.props[press]?.({ target, currentTarget: target }); });
  await settle();
}

for (const [name, { ask, says, beside: closesBeside, cancel }] of Object.entries(WINDOWS)) {
  test(`${name}: while the phone has it, nothing beside the window closes it, and × takes it back where one sees it`, async () => {
    const m = await ask();
    assert.ok(m.qr(), m.text());
    await beside(m);
    await escape(m);
    assert.equal(closed, 0);
    assert.ok(m.qr(), 'the code stays');
    m.click(cross(m));
    await settle();
    assert.equal(closed, 0, 'the window stays, or nobody sees what became of it');
    assert.equal(m.qr(), undefined);
    assert.match(m.text(), says);
    m.click(cross(m));
    assert.equal(closed, 1);
    await escape(m);
    assert.equal(closed, 2);
    if (closesBeside) { await beside(m); assert.equal(closed, 3); }
  });

  test(`${name}: what the phone approves after × is confirmed by nobody`, async () => {
    const m = await ask();
    let sent = 0;
    const real = globalThis.fetch;
    globalThis.fetch = (url, init) => { if (/\/confirm\//.test(url)) sent += 1; return real(url, init); };
    m.click(cross(m));
    server.status = { status: 'awaiting_confirm', verusId: 'iMe' };
    await new Promise((r) => { setTimeout(r, 2700); });
    assert.deepEqual([sent, closed], [0, 0]);
  });

  if (cancel) test(`${name}: the button "${cancel}" does what × does`, async () => {
    const m = await ask();
    await m.press(cancel);
    assert.deepEqual([closed, m.qr()], [0, undefined]);
    assert.match(m.text(), says);
    await m.press(cancel);
    assert.equal(closed, 1);
  });
}

test('an order that is approved and waits for the yes on this page is held too', async () => {
  server.status = { status: 'awaiting_confirm', verusId: 'iMe', identityName: 'mia' };
  const m = await WINDOWS['an order of a model'].ask();
  await new Promise((r) => { setTimeout(r, 2700); });
  m.button('Confirm hire as mia');
  await escape(m);
  assert.equal(closed, 0);
  m.click(cross(m));
  await settle();
  assert.equal(closed, 0);
  assert.match(m.text(), /is taken back, so nothing was ordered/);
  assert.doesNotMatch(m.text(), /Confirm hire as/);
});

test('while Junction41 is being told, it can\'t be taken back any more: × says nothing untrue and closes the window, a press beside it does nothing', async () => {
  server.status = { status: 'awaiting_confirm' };
  server.confirm = new Promise(() => {});
  for (const name of ['a dispute', 'a review', 'a page in the window for looking around']) {
    closed = 0;
    const m = await WINDOWS[name].ask();
    await settle();
    await escape(m);
    assert.equal(closed, 0, name);
    m.click(cross(m));
    assert.equal(closed, 1, name);
    assert.doesNotMatch(m.text(), /taken back/, name);
    m.unmount();
  }
});

// A new window must not forget it: whatever draws a request for the phone tells the window around it, or stands here with the reason why not.
test('every part that shows a request for the phone holds its window', () => {
  const FREE = {
    'components/AuthModal.jsx': 'signing in: nothing is ordered, and nothing comes of a code that nobody waits for',
    'components/SignInWithKey.jsx': 'signing in too, in the window of AuthModal.jsx: nothing is ordered, and the key opens nowhere but in this window',
    'components/hires/HireKey.jsx': 'a key: it goes on when the page is opened again',
    'components/datasets/SaleKeyStep.jsx': 'a key: it goes on when the window is opened again',
    'components/datasets/SaleHireStep.jsx': 'its window has the request (DatasetHire.jsx)',
    'components/datasets/PaySalePanel.jsx': 'a payment, on a page',
    'components/PaymentQR.jsx': 'a payment: it counts whether or not this is open',
    'components/RefundPayPanel.jsx': 'a payment: it counts whether or not this is open',
    'components/SaleKeyTest.jsx': 'a test page',
    'components/CompletePhoneSign.jsx': 'on a page, in no window', 'components/StatementPhoneSign.jsx': 'on a page, in no window', 'components/IdentityUpdatePhone.jsx': 'on a page, in no window',
    'components/WalletRequest.jsx': 'only draws',
  };
  const root = new URL('../', import.meta.url);
  const drawing = fs.readdirSync(root, { recursive: true }).filter((file) => file.endsWith('.jsx') && /<QRCode|<WalletRequest|safeWalletDeeplink\(/.test(fs.readFileSync(new URL(file, root), 'utf8')));
  assert.ok(drawing.length > 15);
  const isHeld = (file) => /\buse(Hold|HeldWindow)\(/.test(fs.readFileSync(new URL(file, root), 'utf8'));
  assert.deepEqual(drawing.filter((file) => !isHeld(file) && !FREE[file]), []);
  assert.deepEqual(Object.keys(FREE).filter((file) => !drawing.includes(file) || isHeld(file)), []);
});
