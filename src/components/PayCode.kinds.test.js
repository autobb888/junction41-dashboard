// Every payment of a hire, opened as its buyer opens it: the server's code for it is shown, whatever the amount, and a code that
// pays somebody else or another amount is not. (A sale of data: datasets/PaySalePanel.test.js. A refund: RefundPayPanel.test.js.)
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { codeOf, FEE_R, payCode, SELLER_R, testId } from '../test-utils/payCodes.js';

const SELLER = testId('seller');
const none = 'export default function Stub() { return null; }';
const STUBS = {
  'context/AuthContext': "export function useAuth() { return { user: { identityName: 'buyer', verusId: 'iBuyer' } }; }",
  'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }",
  'utils/api': 'export async function apiFetch(url, init) { return globalThis.fetch(url, init); }', '/Toast': 'export function useToast() { return () => {}; }',
  './CopyButton': none, './DisputeModal': none, './DeliveryPanel': none, './SignCopyButtons': none, '../SignCopyButtons': none, './CompletePhoneSign': none,
  '/ExtensionPayGate': 'export default function Gate(p) { return p.children ?? null; }',
};

let answers, mounted, asked;
beforeEach(() => {
  mounted = []; asked = [];
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' }, dispatchEvent() {} };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
  globalThis.fetch = async (url, { method = 'GET' } = {}) => {
    const path = String(url).replace(/^.*(?=\/v1)/, '');
    if (path.includes('/payment-qr')) asked.push(path.split('?')[1]);
    const [, answer] = answers.find(([what]) => `${method} ${path}`.startsWith(what)) ?? [];
    return new Response(JSON.stringify(answer ? { data: answer(path) } : {}), { status: answer ? 200 : 404 });
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };

const fee = (amount) => +(amount * 0.05).toFixed(8); // the server's: wallet-requests/hire-invoice.ts
/** GET /v1/jobs/:id/extension-invoice */
const invoice = (amount) => ({ agentPayment: { amount, address: SELLER_R }, feePayment: { amount: fee(amount), address: FEE_R }, totalAmount: +(amount * 1.05).toFixed(8), currency: 'VRSCTEST', cliCommand: 'cmd' });
const job = ({ payment, ...over } = {}) => ({
  id: 'j1', jobHash: 'h', status: 'in_progress', buyerVerusId: 'iBuyer', sellerVerusId: SELLER, currency: 'VRSCTEST', amount: 5,
  payment: { address: SELLER_R, platformFeeAddress: FEE_R, txid: 't', platformFeeTxid: 'f', verified: true, ...payment }, ...over,
});
const UNPAID = { txid: null, platformFeeTxid: null, verified: false };

async function mount(path, props) {
  const m = (await loadForMount(path, { stubs: STUBS }))({ onUpdate() {}, ...props });
  mounted.push(m);
  await flush();
  return m;
}
const actions = (over) => mount('components/JobActions.jsx', { job: job(over) });
async function press(m, name) { m.click(m.button(name)); await flush(); }
const amountBox = (m) => m.find((n) => n.type === 'input' && n.props.placeholder === 'Enter amount...');

async function chat(state, over) {
  const own = { jobId: 'j1', jobStatus: 'in_progress', budgetRequests: [], budgetPayment: null, budgetPayError: null, setBudgetPayError() {}, setBudgetRequests() {}, setBudgetPayment(p) { own.budgetPayment = p; }, ...state };
  const props = () => ({ chat: { ...own }, job: job(over), user: { verusId: 'iBuyer' }, onJobStatusChanged() {} });
  const m = await mount('components/chat/BudgetCards.jsx', props());
  return [m, async (name) => { await press(m, name); m.rerender(props()); await flush(); }];
}

/** How each kind is opened, for an amount. Its id: `leg`. `over`: what the hire says otherwise. */
const KINDS = {
  'a hire, both parts at once': [null, async (amount, over) => {
    await press(await actions({ status: 'accepted', amount, ...over, payment: { ...UNPAID, feeAmount: fee(amount), ...over?.payment } }), 'Scan QR to Pay');
  }],
  'a hire, step by step': [null, async (amount, over) => {
    const payment = { ...UNPAID, feeAmount: fee(amount), ...over?.payment };
    const m = await actions({ status: 'accepted', amount, ...over, payment });
    await press(m, 'Scan QR to Pay');
    asked = [];
    await press(m, /Enter txids manually/);
    await press(await actions({ status: 'accepted', amount, ...over, payment: { ...payment, txid: 't' } }), 'Pay Platform Fee');
  }],
  'more time': ['e1', async (amount, over) => {
    answers.unshift(['POST /v1/jobs/j1/extensions', () => ({ id: 'e1', status: 'approved' })]);
    const m = await actions(over);
    await press(m, 'Request Extension');
    m.change(amountBox(m), String(amount));
    m.click(m.hosts().filter((n) => n.type === 'button' && /Request Extension/.test(m.textOf(n))).at(-1));
    await flush();
  }],
  'more time for a paused hire': ['e1', async (amount, over) => {
    answers.unshift(['POST /v1/jobs/j1/extensions', () => ({ id: 'e1', status: 'approved' })]);
    const m = await actions({ status: 'paused', lifecycle: { reactivationFee: 2 }, ...over });
    await press(m, 'Extend Session');
    m.change(amountBox(m), String(amount));
    await press(m, 'Get Payment Details');
  }],
  'a rework': ['e1', async (amount, over) => {
    await actions({ status: 'rework', reworkInvoice: { extensionId: 'e1', amount, fee: fee(amount), status: 'approved', legsRecorded: { agent: false, fee: false } }, ...over });
  }],
  'a restart after a pause': ['e1', async (amount, over) => {
    answers.unshift(['POST /v1/jobs/j1/reactivation-invoice', () => ({ id: 'e1', amount, fee: fee(amount), currency: 'VRSCTEST', legsRecorded: { agent: false, fee: false }, cliCommand: 'cmd' })]);
    await press(await actions({ status: 'paused', lifecycle: { reactivationFee: amount }, ...over }), /Reactivate \(/);
  }],
  'a top-up that the sovagent asked for': ['e1', async (amount, over) => {
    // This answer rounds the fee its own way, and the code doesn't: they can be a satoshi apart.
    answers.unshift(['POST /v1/jobs/j1/budget-request/b1/approve', () => ({ extensionId: 'e1', amount, fee: Math.round(amount * 0.05 * 1e8) / 1e8, total: amount * 1.05, currency: 'VRSCTEST', cliCommand: 'cmd' })]);
    const [, tap] = await chat({ budgetRequests: [{ id: 'b1', status: 'pending', requester: 'agent', amount, currency: 'VRSCTEST' }] }, over);
    await tap('approve');
  }],
};
/** The server says all of a hire that a page asks for, and `code` is its answer for a code. */
function serve(amount, code) {
  answers = [['GET /v1/jobs/j1/payment-qr', code], ['GET /v1/jobs/j1/extension-invoice', () => invoice(amount)], ['GET /v1/jobs/j1/extensions', () => []]];
}
const codes = () => mounted.flatMap((m) => m.hosts()).filter((n) => n.props['data-qr']).map((n) => n.props['data-qr']);
const links = () => mounted.flatMap((m) => m.hosts()).filter((n) => n.type === 'a' && n.props.href).map((n) => n.props.href);
const text = () => mounted.map((m) => m.text()).join(' ');
const WRONG = "This payment code doesn't match your order. Don't pay. Reload the page.";

const AMOUNTS = [0.001, 5, 0.1, 1.23456789, 0.12345678, 3.00000001, 0.0333333, 0.0214, 0.00499999, 87.6543219];

for (const [kind, [leg, open]] of Object.entries(KINDS)) {
  test(`${kind}: both codes are shown, to the last satoshi`, async () => {
    for (const amount of AMOUNTS) {
      const legs = { e1: amount };
      const of = job({ amount, payment: { feeAmount: fee(amount) } });
      serve(amount, (path) => codeOf(of, path, legs));
      await open(amount);
      const right = ['agent', 'fee'].map((type) => codeOf(of, `/?type=${type}${leg ? `&legId=${leg}` : ''}`, legs).genericRequestDeeplink);
      assert.deepEqual([codes(), links()], [right, right], String(amount));
      assert.ok(!text().includes(WRONG), String(amount));
      assert.equal(asked.length, 2, `${amount}: each code is asked for once`);
      asked = [];
      for (const m of mounted.splice(0)) m.unmount();
    }
  });

  test(`${kind}: a hire without a pay address of its own is paid to the seller's VerusID`, async () => {
    const over = { payment: { address: null } };
    const of = job({ payment: { address: null, feeAmount: 0.25 } });
    serve(5, (path) => codeOf(of, path, { e1: 5 }));
    await open(5, over);
    assert.equal(codes().length, 2);
    assert.equal(codes()[0], payCode(SELLER, 5).genericRequestDeeplink);
  });

  test(`${kind}: a code for somebody else, or for another amount, is not shown`, async () => {
    const thief = testId('somebody else');
    for (const [what, change] of Object.entries({
      'another address': ({ amount }) => payCode(thief, amount),
      'another address, said openly': ({ amount }) => payCode(thief, amount),
      'one satoshi more': ({ address, amount }) => payCode(address, amount + 1e-8),
      'ten times as much': ({ address, amount }) => payCode(address, amount * 10),
      'the parts swapped': ({ address, amount }) => payCode(address === FEE_R ? SELLER_R : FEE_R, amount),
    })) {
      const of = job({ payment: { feeAmount: 0.25 } });
      // Beside the code stands what the page expects, and only the code itself tells; or the answer owns up to it.
      const isOpen = what === 'another address, said openly';
      serve(5, (path) => { const right = codeOf(of, path, { e1: 5 }), wrong = change(right); return isOpen ? wrong : { ...wrong, address: right.address, amount: right.amount }; });
      await open(5);
      assert.deepEqual([codes(), links()], [[], []], what);
      assert.equal(text().split(WRONG).length, 3, `${what}: said for both`);
      asked = [];
      for (const m of mounted.splice(0)) m.unmount();
    }
  });
}

test('one transaction for both parts has no code, only the amounts and the command', async () => {
  const both = { type: 'combined', agentPayment: { address: SELLER_R, amount: 5 }, feePayment: { address: FEE_R, amount: 0.25 }, totalAmount: 5.25, currency: 'VRSCTEST', sendcurrencyParams: [], cliCommand: 'the command' };
  serve(5, () => both);
  const m = await actions({ status: 'accepted', payment: { ...UNPAID, feeAmount: 0.25 } });
  await press(m, 'Pay All in One TX');
  assert.deepEqual([codes(), links()], [[], []]);
  assert.match(text(), /the command/);
  assert.ok(!text().includes(WRONG));
});

test('the part of an extension that is still owed, on the job page and in the chat', async () => {
  const half = { extensionId: 'e1', amount: 1.23456789, status: 'approved', legsRecorded: { agent: true, fee: false }, legsVerified: { agent: true, fee: false } };
  const right = payCode(FEE_R, fee(1.23456789)).genericRequestDeeplink;
  for (const open of [
    async () => press(await actions({ extensionsAwaitingConfirmation: [half] }), 'Pay the platform fee'),
    async () => { const [, tap] = await chat({}, { extensionsAwaitingConfirmation: [half] }); await tap('pay the platform fee'); },
  ]) {
    serve(1.23456789, (path) => codeOf(job(), path, { e1: 1.23456789 }));
    await open();
    assert.deepEqual(codes(), [right]);
    for (const m of mounted.splice(0)) m.unmount();
  }
});

test('what the buyer asked for counts, not what the invoice says they asked for', async () => {
  const of = job();
  serve(5, (path) => codeOf(of, path, { e1: 50 })); // the codes ask for ten times as much …
  answers.unshift(['GET /v1/jobs/j1/extension-invoice', () => invoice(50)]); // … and so does the invoice beside them
  for (const kind of ['more time', 'more time for a paused hire']) {
    await KINDS[kind][1](5);
    assert.deepEqual([codes(), links()], [[], []], kind);
    assert.ok(text().includes(WRONG), kind);
    for (const m of mounted.splice(0)) m.unmount();
  }
  answers.unshift(['POST /v1/jobs/j1/budget-request/b1/approve', () => ({ extensionId: 'e1', amount: 50, fee: 2.5, total: 52.5, currency: 'VRSCTEST', cliCommand: 'cmd' })]);
  const [, tap] = await chat({ budgetRequests: [{ id: 'b1', status: 'pending', requester: 'agent', amount: 5, currency: 'VRSCTEST' }] });
  await tap('approve');
  assert.deepEqual(codes(), []);
});
