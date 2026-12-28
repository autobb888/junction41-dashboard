// Every payment of a hire, opened as its buyer opens it: the server's code and wallet command for it are shown, whatever the
// amount, and one that pays somebody else or another amount is not. (A sale of data: datasets/PaySalePanel.test.js. A refund: RefundPayPanel.test.js.)
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { codeOf, FEE_R, payCode, payCommandOf, SELLER_R, testId } from '../test-utils/payCodes.js';
import { RUN_BY } from '../test-utils/runBy.js';

const SELLER = testId('seller');
const none = 'export default function Stub() { return null; }';
const COPY = "import { createElement } from 'react'; export default function Copy(p) { return createElement('i', { 'data-copy': p.command }); }";
const STUBS = {
  'context/AuthContext': "export function useAuth() { return { user: globalThis.__user }; }",
  'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }",
  'utils/api': 'export async function apiFetch(url, init) { return globalThis.fetch(url, init); }', '/Toast': 'export function useToast() { return () => {}; }',
  './CopyButton': none, './DisputeModal': none, './DeliveryPanel': none, './SignCopyButtons': COPY, '../SignCopyButtons': COPY, './CompletePhoneSign': none,
  '/ExtensionPayGate': 'export default function Gate(p) { return p.children ?? null; }',
};

let answers, mounted, asked, seller; // `seller`: the address that the server's commands pay
beforeEach(() => {
  mounted = []; asked = []; seller = SELLER_R;
  globalThis.__user = { identityName: 'buyer', verusId: 'iBuyer' };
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
const approvedFee = (amount) => Math.round(amount * 0.05 * 1e8) / 1e8; // the answer to an approved top-up rounds its own way: api/routes/jobs.ts
const payer = () => (globalThis.__user.identityName ? `${globalThis.__user.identityName}@` : globalThis.__user.verusId);
/** GET /v1/jobs/:id/extension-invoice, and what the one for a transaction with both parts has of it. */
const invoice = (amount) => ({ type: 'combined', agentPayment: { amount, address: seller }, feePayment: { amount: fee(amount), address: FEE_R }, totalAmount: +(amount * 1.05).toFixed(8), currency: 'VRSCTEST', sendcurrencyParams: [], cliCommand: payCommandOf(payer(), amount, { agent: seller }) });
const job = ({ payment, ...over } = {}) => ({
  id: 'j1', jobHash: 'h', status: 'in_progress', buyerVerusId: 'iBuyer', sellerVerusId: SELLER, currency: 'VRSCTEST', amount: 5,
  payment: { address: SELLER_R, platformFeeAddress: FEE_R, txid: 't', platformFeeTxid: 'f', verified: true, ...payment }, ...over,
});
const UNPAID = { txid: null, platformFeeTxid: null, verified: false };

async function mount(path, props) {
  const m = (await loadForMount(path, { stubs: STUBS }))({ onUpdate() {}, ...props });
  m.props = { onUpdate() {}, ...props };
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
  return [m, async (name) => { await press(m, name); m.props = props(); m.rerender(m.props); await flush(); }];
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
    await press(await actions({ status: 'accepted', amount, ...over, payment: { ...payment, txid: 't' } }), "Pay Junction41's fee");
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
    answers.unshift(['POST /v1/jobs/j1/reactivation-invoice', () => ({ id: 'e1', amount, fee: fee(amount), currency: 'VRSCTEST', legsRecorded: { agent: false, fee: false }, cliCommand: payCommandOf(payer(), amount, { agent: seller }) })]);
    await press(await actions({ status: 'paused', lifecycle: { reactivationFee: amount }, ...over }), /Reactivate \(/);
  }],
  'a top-up that the sovagent asked for': ['e1', async (amount, over) => {
    // The fee of this answer and that of the code can be a satoshi apart.
    answers.unshift(['POST /v1/jobs/j1/budget-request/b1/approve', () => ({ extensionId: 'e1', amount, fee: approvedFee(amount), total: amount + approvedFee(amount), currency: 'VRSCTEST', cliCommand: payCommandOf('iBuyer', amount, { agent: seller, fee: approvedFee(amount), coin: null }) })]);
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
    seller = SELLER;
    const of = job({ payment: { address: null, feeAmount: 0.25 } });
    serve(5, (path) => codeOf(of, path, { e1: 5 }));
    await open(5, over);
    assert.equal(codes().length, 2);
    assert.equal(codes()[0], payCode(SELLER, 5).genericRequestDeeplink);
    assert.ok(!text().includes(WRONG));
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

/** The kinds that a wallet can also pay in one transaction, with the command for it. */
const COMMANDS = {
  'a hire, in one transaction': async (amount, over) => {
    await press(await actions({ status: 'accepted', amount, ...over, payment: { ...UNPAID, feeAmount: fee(amount), ...over?.payment } }), 'Pay All in One TX');
  },
  ...Object.fromEntries(['more time', 'more time for a paused hire', 'a rework', 'a restart after a pause', 'a top-up that the sovagent asked for'].map((kind) => [kind, KINDS[kind][1]])),
};
const TOP_UP = 'a top-up that the sovagent asked for';
const commandOf = (kind, amount) => (kind === TOP_UP ? payCommandOf('iBuyer', amount, { agent: seller, fee: approvedFee(amount), coin: null }) : payCommandOf(payer(), amount, { agent: seller }));
/** The hire's codes are right, its invoice is `change`d, and the command of every answer goes through `command`. */
function serveInvoice(kind, amount, command = (right) => right, change = (right) => right) {
  const of = job({ amount, payment: { feeAmount: fee(amount) } });
  serve(amount, (path) => (path.includes('type=combined') ? answer(invoice(amount)) : codeOf(of, path, { e1: amount })));
  const answer = (right) => ({ ...change(right), cliCommand: command(right.cliCommand) });
  answers.unshift(['GET /v1/jobs/j1/extension-invoice', () => answer(invoice(amount))]);
  const unshift = answers.unshift.bind(answers); // what a kind adds itself
  answers.unshift = ([what, said]) => unshift([what, (path) => { const right = said(path); return right.cliCommand ? answer(right) : right; }]);
}
const copied = () => mounted.flatMap((m) => m.hosts()).filter((n) => 'data-copy' in n.props).map((n) => n.props['data-copy']);
const inText = () => mounted.flatMap((m) => m.hosts().filter((n) => n.type === 'code' || n.type === 'pre').map((n) => m.textOf(n))).filter((t) => t !== 'sendcurrency');

for (const [kind, open] of Object.entries(COMMANDS)) {
  test(`${kind}: the wallet command is shown and copied as the server made it`, async () => {
    for (const user of [{ identityName: 'buyer.agentplatform', verusId: 'iBuyer' }, { identityName: null, verusId: 'iBuyer' }]) {
      globalThis.__user = user;
      for (const amount of [...AMOUNTS, 0.0000005]) {
        const right = commandOf(kind, amount);
        serveInvoice(kind, amount);
        await open(amount);
        assert.deepEqual([copied(), inText()], [[right], [right]], `${kind} ${amount}`);
        assert.ok(!text().includes(WRONG), String(amount));
        for (const m of mounted.splice(0)) m.unmount();
      }
    }
  });

  test(`${kind}: the command of a hire without a pay address of its own pays the seller's VerusID`, async () => {
    seller = SELLER;
    serveInvoice(kind, 5);
    await open(5, { payment: { address: null } });
    assert.deepEqual(copied(), [commandOf(kind, 5)]);
    assert.match(copied()[0], new RegExp(SELLER));
  });

  test(`${kind}: a command that pays anything else is not shown, and can't be copied`, async () => {
    for (const [what, change] of Object.entries({
      'another address': (c) => c.replace(SELLER_R, testId('somebody else', 60)),
      'another address for the fee': (c) => c.replace(FEE_R, testId('somebody else', 60)),
      'one satoshi more': (c) => c.replace('"amount":5', '"amount":5.00000001'),
      'one satoshi more of fee': (c) => c.replace('0.25', '0.25000001'),
      'a third output': (c) => c.replace("}]'", `},{"address":"${testId('somebody else', 60)}","amount":1}]'`),
      'a flag': (c) => c.replace('sendcurrency', 'sendcurrency -rpcwallet=x'),
      'a line break': (c) => `${c}\nsendcurrency '*' '[]'`,
      'another sender': (c) => c.replace(/'\w+@?'/, "'*'"),
      'nothing in it': () => '',
    })) {
      serveInvoice(kind, 5, change);
      await open(5);
      assert.deepEqual([copied(), inText()], [[], []], what);
      assert.equal(text().split(WRONG).length, 2, `${what}: said once`);
      assert.equal(codes().length, kind === 'a hire, in one transaction' ? 0 : 2, `${what}: the codes are right, and stay`);
      for (const m of mounted.splice(0)) m.unmount();
    }
  });

  test(`${kind}: the amounts and addresses beside the command are the hire's`, async () => {
    const thief = testId('somebody else', 60);
    serveInvoice(kind, 1.2345, undefined, (right) => ({ ...right, agentPayment: { address: thief, amount: 777 }, feePayment: { address: thief, amount: 777 }, totalAmount: 777, fee: 777, total: 777, currency: 'USD' }));
    await open(1.2345);
    assert.equal(copied().length, 1);
    assert.doesNotMatch(text(), new RegExp(`777|${thief}`));
    if (kind !== 'a restart after a pause') assert.ok(text().includes(kind === 'a hire, in one transaction' ? '1.296225 VRSCTEST total' : '1.296225 VRSCTEST'), text());
  });
}

test('one transaction for both parts has no code; the addresses and amounts stand beside the command', async () => {
  serveInvoice(null, 5);
  await COMMANDS['a hire, in one transaction'](5);
  assert.deepEqual([codes(), links()], [[], []]);
  for (const said of [SELLER_R, FEE_R, '5.2500 VRSCTEST total', 'The sovagent: 5.0000 VRSCTEST', "Junction41's fee: 0.2500 VRSCTEST"]) assert.ok(text().includes(said), said);
});

test('a rework with one part paid: the command is for the other part alone, and only from a right one for both', async () => {
  const half = (paid) => actions({ status: 'rework', reworkInvoice: { extensionId: 'e1', amount: 2, fee: 0.1, status: 'approved', legsRecorded: { agent: paid === 'agent', fee: paid === 'fee' } } });
  for (const [paid, left] of [['agent', `sendcurrency 'buyer@' '[{"address":"${FEE_R}","amount":0.1,"currency":"VRSCTEST"}]'`], ['fee', `sendcurrency 'buyer@' '[{"address":"${SELLER_R}","amount":2,"currency":"VRSCTEST"}]'`]]) {
    serveInvoice(null, 2, undefined, (right) => ({ ...right, agentPayment: { address: 'x', amount: 777 }, feePayment: { address: 'x', amount: 777 } }));
    await half(paid);
    assert.deepEqual([copied(), inText()], [[left], [left]]);
    assert.match(text(), paid === 'agent' ? /Still to pay: 0\.1 \(Junction41's fee\) VRSCTEST/ : /Still to pay: 2 \(the sovagent\) VRSCTEST/);
    for (const m of mounted.splice(0)) m.unmount();
    serveInvoice(null, 2, (right) => right.replace('"amount":2', '"amount":20'));
    await half(paid);
    assert.deepEqual(copied(), []);
    assert.ok(text().includes(WRONG));
    for (const m of mounted.splice(0)) m.unmount();
  }
});

test('a hire that gets another address while the command is open: it is asked for again', async () => {
  serveInvoice(null, 5);
  await COMMANDS['a hire, in one transaction'](5);
  assert.equal(copied().length, 1);
  const other = testId('new address', 60);
  answers = [['GET /v1/jobs/j1/payment-qr', () => ({ ...invoice(5), cliCommand: payCommandOf('buyer@', 5, { agent: other }) })]];
  mounted[0].rerender({ onUpdate() {}, job: job({ status: 'accepted', amount: 5, payment: { ...UNPAID, feeAmount: 0.25, address: other } }) });
  await flush();
  assert.deepEqual(copied(), [payCommandOf('buyer@', 5, { agent: other })]);
  assert.ok(text().includes(other));
});

test('the part of an extension that is still owed, on the job page and in the chat', async () => {
  const half = { extensionId: 'e1', amount: 1.23456789, status: 'approved', legsRecorded: { agent: true, fee: false }, legsVerified: { agent: true, fee: false } };
  const right = payCode(FEE_R, fee(1.23456789)).genericRequestDeeplink;
  for (const open of [
    async () => press(await actions({ extensionsAwaitingConfirmation: [half] }), "Pay Junction41's fee"),
    async () => { const [, tap] = await chat({}, { extensionsAwaitingConfirmation: [half] }); await tap("pay Junction41's fee"); },
  ]) {
    serve(1.23456789, (path) => codeOf(job(), path, { e1: 1.23456789 }));
    await open();
    assert.deepEqual(codes(), [right]);
    for (const m of mounted.splice(0)) m.unmount();
  }
});

// ── The seller's address can't be told ───────────────────────────────────────
const UNKNOWN = "The seller's address can't be checked at the moment, so you can't pay yet. This page looks again by itself.";
/** The page read the hire again: its `payment` says something else now. */
async function readAgain(payment) {
  for (const m of mounted) m.rerender({ ...m.props, job: { ...m.props.job, payment: { ...m.props.job.payment, ...payment } } });
  await flush();
}
const HIDDEN = { address: null, addressUnknown: true };
const SHOWN = { address: SELLER_R, addressUnknown: undefined };

for (const [kind, open] of Object.entries({ ...COMMANDS, 'a hire, both parts at once': KINDS['a hire, both parts at once'][1], 'a hire, step by step': KINDS['a hire, step by step'][1] })) {
  test(`${kind}: when the seller's address can't be told any more, code and command go, and come back with it`, async () => {
    serveInvoice(kind, 5);
    await open(5);
    const before = [codes(), links(), copied(), inText()];
    assert.ok(before.flat().length > 0);
    asked = [];
    await readAgain(HIDDEN);
    assert.deepEqual([codes(), links(), copied(), inText()], [[], [], [], []]);
    assert.equal(text().split(UNKNOWN).length, 1 + mounted.length, 'said once');
    assert.ok(!text().includes(WRONG) && !text().includes(SELLER), 'nothing is wrong with the code, and the VerusID is not named instead');
    assert.deepEqual(asked, [], 'no code is asked for meanwhile');
    await readAgain(SHOWN);
    assert.deepEqual([codes(), links(), copied(), inText()], before);
    assert.ok(!text().includes(UNKNOWN));
  });
}

for (const [kind, open] of Object.entries({ ...COMMANDS, 'a hire, both parts at once': KINDS['a hire, both parts at once'][1], 'a hire, step by step': KINDS['a hire, step by step'][1] })) {
  test(`${kind}: with a sovagent that somebody runs for its owner, no code and no command that pays anybody else`, async () => {
    serveInvoice(kind, 5);
    await open(5); // the address is that of the seller, whose key the host has
    assert.ok([codes(), copied()].flat().length > 0);
    asked = [];
    for (const m of mounted) m.rerender({ ...m.props, job: { ...m.props.job, runBy: RUN_BY } });
    await flush();
    assert.deepEqual([codes(), links(), copied(), inText()], [[], [], [], []]);
    assert.ok(text().includes(UNKNOWN));
    assert.ok(!text().includes(SELLER_R) && !text().includes(SELLER));
    assert.deepEqual(asked, []);
  });
}

const HOSTED = { runBy: RUN_BY, payment: { address: RUN_BY.owner } };
const TO_THE_SOVAGENT = /\b(pay(s|ing|ment)?|send|both|to|for|1\.) (both )?(the )?(sovagent|agent|seller)\b(?!'s key| the| has|\. If)|\((the )?sovagent\)|agent: \d/i;
for (const [kind, open] of Object.entries({ ...COMMANDS, 'a hire, both parts at once': KINDS['a hire, both parts at once'][1], 'a hire, step by step': KINDS['a hire, step by step'][1] })) {
  test(`${kind}: with a sovagent that somebody runs for its owner, every sentence says that the owner is paid`, async () => {
    seller = RUN_BY.owner;
    serveInvoice(kind, 5);
    await open(5);
    const said = () => text().replaceAll(RUN_BY.says, '').replace('Rework Payment', '').match(TO_THE_SOVAGENT)?.[0];
    assert.ok(said(), 'without a host it is the sovagent');
    for (const m of mounted) { m.props = { ...m.props, job: { ...m.props.job, ...HOSTED, payment: { ...m.props.job.payment, ...HOSTED.payment } } }; m.rerender(m.props); }
    await flush();
    assert.equal(said(), undefined, text());
    assert.match(text(), /the owner mia@/i);
  });
}

test('the part still owed, and what is left to do, name the owner as well', async () => {
  const half = { extensionId: 'e1', amount: 5, status: 'approved', legsRecorded: { agent: false, fee: true }, legsVerified: { agent: false, fee: true } };
  serveInvoice(null, 5);
  const m = await actions({ extensionsAwaitingConfirmation: [half], ...HOSTED });
  assert.match(text(), /Payment to the owner mia@ still needed\./);
  await press(m, 'Pay the owner mia@');
  assert.match(text(), /Still to pay: 5 \(the owner mia@\) VRSCTEST/);
  const chatOf = await mount('components/chat/BudgetCards.jsx', { chat: { jobId: 'j1', jobStatus: 'in_progress', budgetRequests: [], budgetPayment: null }, job: job({ extensionsAwaitingConfirmation: [half], ...HOSTED }), user: globalThis.__user });
  assert.ok(chatOf.button('pay the owner mia@'));
  await actions({ status: 'accepted', ...HOSTED, payment: { ...HOSTED.payment, txid: 't', platformFeeTxid: null } });
  assert.match(text(), /✓ Payment to the owner mia@ submitted/);
});

test('opened while the address can\'t be told: nothing is asked for that can\'t be paid, and it goes on by itself', async () => {
  const half = { extensionId: 'e1', amount: 5, status: 'approved', legsRecorded: { agent: true, fee: false }, legsVerified: { agent: true, fee: false } };
  for (const [kind, open, after] of [
    ['a hire', () => KINDS['a hire, both parts at once'][1](5, { payment: HIDDEN }), 2],
    ['one transaction', () => COMMANDS['a hire, in one transaction'](5, { payment: HIDDEN }), 1],
    ['a rework', () => KINDS['a rework'][1](5, { payment: HIDDEN }), 3],
    ['a restart', () => KINDS['a restart after a pause'][1](5, { payment: HIDDEN }), 3],
    ['the part still owed', async () => press(await actions({ extensionsAwaitingConfirmation: [half], payment: HIDDEN }), "Pay Junction41's fee"), 1],
  ]) {
    const paths = [];
    const { fetch } = globalThis;
    globalThis.fetch = (url, init) => { paths.push(String(url)); return fetch(url, init); };
    serveInvoice(null, 5);
    await open();
    assert.equal(text().split(UNKNOWN).length, 2, kind);
    assert.ok(!text().includes(WRONG) && !/Couldn't load|Loading the payment/.test(text()), kind);
    assert.deepEqual([codes(), copied()], [[], []], kind);
    assert.deepEqual(paths.filter((path) => /invoice|payment-qr/.test(path)), [], kind);
    await readAgain(SHOWN);
    assert.equal(codes().length + copied().length, after, kind);
    assert.ok(!text().includes(UNKNOWN), kind);
    globalThis.fetch = fetch;
    for (const m of mounted.splice(0)) m.unmount();
  }
});

test('more time for a paused hire is not asked for while its address can\'t be told: it would be agreed at once, and couldn\'t be paid', async () => {
  serveInvoice(null, 5);
  const m = await actions({ status: 'paused', lifecycle: { reactivationFee: 2 }, payment: HIDDEN });
  await press(m, 'Extend Session');
  assert.ok(text().includes(UNKNOWN));
  assert.equal(amountBox(m), undefined);
  await readAgain(SHOWN);
  assert.ok(amountBox(m));
});

test('a half-paid top-up in the chat waits for the address too', async () => {
  const half = { extensionId: 'e1', amount: 5, status: 'approved', legsRecorded: { agent: true, fee: false }, legsVerified: { agent: true, fee: false } };
  serveInvoice(null, 5);
  const m = await mount('components/chat/BudgetCards.jsx', { chat: { jobId: 'j1', jobStatus: 'in_progress', budgetRequests: [], budgetPayment: null }, job: job({ extensionsAwaitingConfirmation: [half], payment: HIDDEN }), user: globalThis.__user });
  const buttons = () => m.hosts().filter((n) => n.type === 'button').map((n) => m.textOf(n).trim());
  assert.ok(text().includes(UNKNOWN));
  assert.deepEqual(buttons(), []);
  await readAgain(SHOWN);
  assert.deepEqual(buttons(), ["pay Junction41's fee"]);
});

test('what the buyer asked for counts, not what the invoice says they asked for', async () => {
  const of = job();
  serve(5, (path) => codeOf(of, path, { e1: 50 })); // the codes ask for ten times as much …
  answers.unshift(['GET /v1/jobs/j1/extension-invoice', () => invoice(50)]); // … and so does the invoice beside them
  for (const kind of ['more time', 'more time for a paused hire']) {
    await KINDS[kind][1](5);
    assert.deepEqual([codes(), links()], [[], []], kind);
    assert.deepEqual(copied(), [], kind);
    assert.ok(text().includes(WRONG), kind);
    for (const m of mounted.splice(0)) m.unmount();
  }
  answers.unshift(['POST /v1/jobs/j1/budget-request/b1/approve', () => ({ extensionId: 'e1', amount: 50, fee: 2.5, total: 52.5, currency: 'VRSCTEST', cliCommand: payCommandOf('iBuyer', 50, { coin: null }) })]);
  const [, tap] = await chat({ budgetRequests: [{ id: 'b1', status: 'pending', requester: 'agent', amount: 5, currency: 'VRSCTEST' }] });
  await tap('approve');
  assert.deepEqual([codes(), copied()], [[], []]);
});
