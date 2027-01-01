// The code of a payment: when Junction41 gives none, its own words say why.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';
import { FEE_R, GOLDEN, GOLDEN_END, SELLER_R, bareCode, invoiceBytes, payCode, signedCode, testId } from '../test-utils/payCodes.js';

const STUBS = { 'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }" };
/** In a part of the screen that may be in the background, as the swam manager's other projects are. */
const PLACED = `
  import { createElement } from 'react';
  import { PausedContext } from './context/PausedContext';
  import PaymentQR from './components/PaymentQR';
  export default function Placed({ paused = false, ...props }) { return createElement(PausedContext.Provider, { value: paused }, createElement(PaymentQR, props)); }`;
let m, answer;
// Junction41 gives no number for its part here (PayNumber.test.js), as one of before does.
beforeEach(() => { globalThis.fetch = async (url) => (String(url).endsWith('/pay-number') ? res(404, { error: { code: 'NOT_FOUND', message: 'Route not found' } })() : answer()); });
afterEach(() => { if (m?.mounted) m.unmount(); });
const res = (status, body) => () => ({ ok: status < 400, status, json: async () => { if (body === undefined) throw new Error('no JSON'); return body; } });
/** The code of a hire that asks for `order`: { address, amount }. */
async function code(reply, order) {
  answer = reply;
  m = (await loadForMount(null, { source: PLACED, stubs: STUBS }))({ jobId: 'j1', type: 'fee', address: FEE_R, amount: 0.1, currency: 'VRSCTEST', watch: false, ...order });
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
  return m;
}
const INVOICE = payCode(FEE_R, 0.1, { signed: false });

test('a refusal is told in the words of Junction41, whatever its code', async () => {
  for (const [name, message] of [['JOB_NOT_PAYABLE', 'This job is finished and takes no payment.'], ['LEG_ALREADY_RECORDED', 'This leg is already paid.'], ['A_NEW_ONE', 'Something else.']]) {
    await code(res(409, { error: { code: name, message } }));
    assert.equal(m.text(), message);
    assert.ok(m.find((n) => n.props.role === 'alert'));
  }
});

test('a refusal without words: that the code could not be made', async () => {
  for (const reply of [res(400, {}), res(404)]) assert.equal((await code(reply)).text(), 'Failed to generate payment QR');
});

test('while Junction41 has no answer the code is asked for again: every 5 seconds for a minute, then every 30, until it is there', async () => {
  const clock = installFakeTimers(0);
  const page = globalThis.document;
  globalThis.document = { visibilityState: 'visible' };
  let asked = 0;
  const counted = (reply) => () => { asked += 1; return reply(); };
  const pass = async (seconds) => { const before = asked; for (let s = 0; s < seconds; s += 5) { clock.advance(5000); for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); } return asked - before; };
  const NO_CODE = 'There is no code for this payment at the moment. This page asks again by itself.';
  try {
    const away = res(503, { error: { code: 'RPC_UNAVAILABLE', message: 'Upstream temporarily unavailable — retry with backoff' } });
    for (const reply of [away, res(500, {}), res(502), () => { throw new TypeError('Failed to fetch'); }]) {
      await code(counted(reply));
      assert.equal(m.text(), NO_CODE);
      assert.ok(m.find((n) => n.props.role === 'status'));
      assert.equal(await pass(60), 12);
      assert.equal(await pass(60), 2);
      assert.equal(m.text(), NO_CODE);
      globalThis.document.visibilityState = 'hidden';
      assert.equal(await pass(60), 0, 'nobody looks at the page');
      globalThis.document.visibilityState = 'visible';
      const order = { jobId: 'j1', type: 'fee', address: FEE_R, amount: 0.1, currency: 'VRSCTEST', watch: false };
      m.rerender({ ...order, paused: true });
      assert.equal(await pass(60), 0, 'it is in the background');
      m.rerender(order);
      answer = counted(res(200, { data: payCode(FEE_R, 0.1) }));
      assert.equal(await pass(30), 1);
      assert.deepEqual(drawn(), [SIGNED]);
      assert.deepEqual([await pass(60), clock.active()], [0, []], 'the code is there');
      m.unmount();
    }

    // A refusal ends it, and so does leaving the page. One question at a time.
    await code(counted(away));
    answer = counted(res(409, { error: { code: 'JOB_NOT_PAYABLE', message: 'This job is finished and takes no payment.' } }));
    await pass(5);
    assert.equal(m.text(), 'This job is finished and takes no payment.');
    assert.deepEqual([await pass(60), clock.active()], [0, []]);
    m.unmount();
    await code(counted(away));
    answer = counted(() => new Promise(() => {}));
    assert.equal(await pass(60), 1);
    m.unmount();
    assert.deepEqual([await pass(60), clock.active()], [0, []]);

    // Another payment starts from the beginning.
    await code(counted(away));
    answer = counted(res(200, { data: payCode(SELLER_R, 2) }));
    m.rerender({ jobId: 'j1', type: 'agent', address: SELLER_R, amount: 2, currency: 'VRSCTEST', watch: false });
    for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
    assert.deepEqual([drawn().length, clock.active()], [1, []]);
  } finally {
    globalThis.document = page;
    clock.restore();
  }
});

test('it says from which wallet a payment counts, above the code', async () => {
  for (const type of ['fee', 'agent']) {
    const text = (await code(res(200, { data: INVOICE }), { type })).text();
    assert.match(text, /^Pay this part from the VerusID you're signed in with\. A payment from another wallet or from an exchange doesn't count for it\. If your coins are somewhere else, send them to your VerusID first, then pay from there\./, type);
    m.unmount();
  }
});

test('the amount to pay has all its digits', async () => {
  for (const [amount, words] of [[0.00107, '0.00107 VRSCTEST'], [2, '2.0000 VRSCTEST'], [1e-7, '0.0000001 VRSCTEST'], [6 * 0.05, '0.3000 VRSCTEST'], [1.23456789 * 0.05, '0.06172839 VRSCTEST']]) {
    assert.ok((await code(res(200, { data: payCode(FEE_R, amount) }), { amount })).text().includes(`to pay ${words} .`), words);
  }
});

const OLDER = INVOICE.deeplink, SIGNED = payCode(FEE_R, 0.1).genericRequestDeeplink;
const drawn = () => m.hosts().filter((n) => n.props['data-qr']).map((n) => n.props['data-qr']);
const links = () => m.hosts().filter((n) => n.type === 'a').map((n) => n.props.href);

test('the signed code comes first, and the older one takes its place for another wallet: one code for one payment', async () => {
  await code(res(200, { data: { ...INVOICE, genericRequestDeeplink: SIGNED } }));
  assert.deepEqual([drawn(), links()], [[SIGNED], [SIGNED]]);
  assert.match(m.text(), /Scan the code with Verus Mobile to pay 0\.1000 VRSCTEST \. After you have paid, it can take half a minute until this page shows it\. Scan each code only once\./);
  assert.doesNotMatch(m.text(), /deeplink|convert|two scans|mempool/i, 'nothing that only programmers know');
  assert.doesNotMatch(m.text(), /not checked/);
  m.click(m.button('Other wallet?'));
  assert.deepEqual([drawn(), links()], [[OLDER], [OLDER]]);
  assert.match(m.text(), /It asks for the same payment\. Pay only once\./);
  assert.match(m.text(), /to pay 0\.1000 VRSCTEST/);
  m.click(m.button('Back to the first code'));
  assert.deepEqual(drawn(), [SIGNED]);
});

test('without a signed code, or with one that no wallet opens, the older one is the code', async () => {
  for (const genericRequestDeeplink of [null, undefined, 'javascript:alert(1)']) {
    await code(res(200, { data: { ...INVOICE, genericRequestDeeplink } }));
    assert.deepEqual([drawn(), links()], [[OLDER], [OLDER]]);
    assert.doesNotMatch(m.text(), /Other wallet/);
  }
  await code(res(200, { data: { ...INVOICE, deeplink: null } }));
  assert.deepEqual([drawn(), links()], [[], []]);
  assert.match(m.text(), /Payment link unavailable/);
});

const WRONG = /This payment code doesn't match your order\. Don't pay\. Reload the page\./;
/** Nothing to scan, nothing to press, and no address to send to. */
function assertRefused(what) {
  assert.deepEqual([drawn(), links()], [[], []], what);
  assert.match(m.text(), WRONG, what);
  assert.ok(m.find((n) => n.props.role === 'alert'), what);
  assert.doesNotMatch(m.text(), /Scan the code|Other wallet|Waiting for payment/, what);
  assert.ok(![SELLER_R, FEE_R].some((address) => m.text().includes(address)), what);
  m.unmount();
}

test("the server's own codes are shown for the payment they are for", async () => {
  const { address: to, sats: owed, uri } = GOLDEN_END;
  for (const [address, sats, , bare, signed] of [[to, owed, true, bareCode(invoiceBytes({ address: to, sats: owed })), uri]]) {
    await code(res(200, { data: { address, amount: sats / 1e8, currency: 'VRSCTEST', deeplink: bare, genericRequestDeeplink: signed } }), { address, amount: sats / 1e8 });
    assert.deepEqual([drawn(), links()], [[signed], [signed]]);
    assert.ok(m.text().includes(address));
    m.click(m.button('Other wallet?'));
    assert.deepEqual([drawn(), links()], [[bare], [bare]]);
    m.unmount();
  }
});

test('a code that names another signer than Junction41 is not shown, and no other one beside it', async () => {
  const seen = GOLDEN.filter(([, , testnet]) => testnet);
  assert.ok(seen.length > 0);
  for (const [address, sats, , bare, signed] of seen) { // the server's golden codes are signed by a made-up identity
    await code(res(200, { data: { address, amount: sats / 1e8, currency: 'VRSCTEST', deeplink: bare, genericRequestDeeplink: signed } }), { address, amount: sats / 1e8 });
    assertRefused('the golden ones');
  }
  for (const lastBlock of [null, 1400090]) {
    await code(res(200, { data: { ...payCode(FEE_R, 0.1, { lastBlock, signer: testId('somebody else') }), signer: 'i7xKUpKQDSriYFfgHYfRpFc2uzRKWLDkjW' } }));
    assertRefused(`with the end ${lastBlock}`);
  }
});

/** Lets the clock of installFakeTimers run, in steps of 5 seconds, with the answers in between. */
const passing = (clock) => async (minutes) => { for (let s = 0; s < minutes * 60; s += 5) { clock.advance(5000); for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); } };

test('a code with an end is asked for again every 10 minutes while it is looked at, and stays until the next one is there', async () => {
  const clock = installFakeTimers(1e12);
  const page = globalThis.document;
  globalThis.document = { visibilityState: 'visible' };
  const pass = passing(clock);
  let asked = 0;
  const ends = (lastBlock) => () => { asked += 1; return res(200, { data: payCode(FEE_R, 0.1, { lastBlock }) })(); };
  const shownNow = (lastBlock) => assert.deepEqual(drawn(), [payCode(FEE_R, 0.1, { lastBlock }).genericRequestDeeplink]);
  try {
    await code(ends(1400090));
    shownNow(1400090);
    answer = ends(1400100);
    await pass(9.5);
    assert.equal(asked, 1);
    await pass(1);
    assert.equal(asked, 2);
    shownNow(1400100);
    globalThis.document.visibilityState = 'hidden';
    await pass(30);
    assert.equal(asked, 2, 'nobody looks');
    globalThis.document.visibilityState = 'visible';
    answer = () => { asked += 1; return res(503, {})(); };
    await pass(1);
    assert.ok(asked > 3, 'no answer: it asks again soon');
    shownNow(1400100);
    answer = ends(1400130);
    await pass(1);
    shownNow(1400130);
    const before = asked;
    await pass(9);
    assert.equal(asked, before, 'and then every 10 minutes again');
    m.unmount();
    assert.deepEqual(clock.active(), []);

    // The next one is held against the hire too, and so is a refusal that comes with it.
    await code(ends(1400090));
    answer = res(200, { data: payCode(testId('somebody else'), 0.1, { lastBlock: 1400100 }) });
    await pass(10.5);
    assertRefused('the next code');
    await code(ends(1400090));
    answer = res(409, { error: { code: 'LEG_ALREADY_RECORDED', message: 'This leg is already paid.' } });
    await pass(10.5);
    assert.deepEqual([drawn(), m.text()], [[], 'This leg is already paid.']);
    m.unmount();

    asked = 0;
    await code(ends(null));
    await pass(30);
    assert.equal(asked, 1, "today's code has no end, and is asked for once");
  } finally {
    globalThis.document = page;
    clock.restore();
  }
});

test("Junction41's own code did not come out right: none is shown, also not the one before, until there is a right one", async () => {
  const clock = installFakeTimers(1e12);
  const page = globalThis.document;
  globalThis.document = { visibilityState: 'visible' };
  const wrong = res(500, { error: { code: 'PAY_CODE_MISMATCH', message: 'x' } });
  const told = () => { assert.deepEqual([drawn(), links()], [[], []]); assert.match(m.text(), /^You can't pay right now: .* Don't pay another way\. This page asks again by itself\.$/); };
  try {
    await code(wrong);
    told();
    answer = res(200, { data: payCode(FEE_R, 0.1, { lastBlock: 1400090 }) });
    await passing(clock)(0.5);
    assert.equal(drawn().length, 1);
    answer = wrong;
    await passing(clock)(10.5);
    told();
  } finally {
    globalThis.document = page;
    clock.restore();
  }
});

test('a code that pays something else is not shown, in neither form, whatever the answer says beside it', async () => {
  const order = { address: SELLER_R, amount: 2 };
  const pays = (other, how = {}) => { const invoice = invoiceBytes({ address: SELLER_R, sats: 2e8, ...other }); return { deeplink: bareCode(invoice), genericRequestDeeplink: signedCode(invoice, how) }; };
  const two = invoiceBytes({ address: SELLER_R, sats: 2e8 });
  const cut = pays({});
  for (const [what, codes] of Object.entries({
    'one satoshi more': pays({ sats: 200000001 }),
    'one satoshi less': pays({ sats: 199999999 }),
    'another address': pays({ address: testId('somebody else') }),
    'the other network': pays({ testnet: false }, { testnet: false }),
    'two invoices': { deeplink: null, genericRequestDeeplink: signedCode(null, { flags: 183 | 8, details: [2, 1, 1, two.length, ...two, 1, 1, two.length, ...two] }) },
    'cut': { deeplink: cut.deeplink.slice(0, -4), genericRequestDeeplink: cut.genericRequestDeeplink.slice(0, -4) },
  })) {
    await code(res(200, { data: { ...payCode(SELLER_R, 2), ...codes } }), order);
    assertRefused(what);
  }
});

test('nor one for a hire that says nothing of where or how much', async () => {
  for (const order of [{ address: undefined }, { amount: undefined }]) {
    await code(res(200, { data: payCode(FEE_R, 0.1) }), order);
    assertRefused(JSON.stringify(order));
  }
});

test('of two codes that say different things none is shown; one that can\'t be read is passed over', async () => {
  const other = payCode(testId('somebody else'), 7);
  for (const one of ['deeplink', 'genericRequestDeeplink']) {
    await code(res(200, { data: { ...payCode(FEE_R, 0.1), [one]: other[one] } }));
    assertRefused(one);
  }
  const cut = (uri) => uri.slice(0, -4);
  for (const [answer, right] of [[{ ...payCode(FEE_R, 0.1), genericRequestDeeplink: cut(SIGNED) }, OLDER], [{ ...payCode(FEE_R, 0.1), deeplink: cut(OLDER) }, SIGNED]]) {
    await code(res(200, { data: { ...answer, amount: 7, address: other.address } }));
    assert.deepEqual([drawn(), links()], [[right], [right]]);
    assert.match(m.text(), /to pay 0\.1000 VRSCTEST/);
    assert.ok(m.text().includes(FEE_R) && !m.text().includes(other.address));
    assert.doesNotMatch(m.text(), /Other wallet/);
    m.unmount();
  }
});

test('when the hire gets another address, its code is asked for again', async () => {
  const seller = testId('seller');
  await code(res(200, { data: payCode(SELLER_R, 2) }), { address: SELLER_R, amount: 2 });
  assert.equal(drawn().length, 1);
  answer = res(200, { data: payCode(seller, 2) });
  m.rerender({ jobId: 'j1', type: 'fee', address: seller, amount: 2, currency: 'VRSCTEST', watch: false });
  assert.deepEqual(drawn(), []);
  assert.doesNotMatch(m.text(), WRONG);
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(drawn(), [payCode(seller, 2).genericRequestDeeplink]);
});

test('for a sealed hire that is open here the page writes the code itself, and asks Junction41 for none, whatever that would say', async () => {
  const OWN = `
    import { createElement } from 'react';
    import { HireContext } from './context/HireContext';
    import PaymentQR from './components/PaymentQR';
    export default function Own(props) { return createElement(HireContext.Provider, { value: { hire: {}, why: null, isOwn: true } }, createElement(PaymentQR, props)); }`;
  const asked = [];
  globalThis.fetch = async (url) => { asked.push(url); return res(200, { data: { ...payCode(testId('somebody else'), 99), cliCommand: "sendcurrency 'x' '[]'" } })(); };
  const buyer = { identityName: 'mia', verusId: testId('mia') };
  const own = async (order) => { m = (await loadForMount(null, { source: OWN, stubs: STUBS }))({ jobId: 'j1', currency: 'VRSCTEST', watch: false, ...order }); await new Promise((r) => setTimeout(r, 0)); };
  await own({ type: 'agent', address: SELLER_R, amount: 3.5 });
  const [mine] = drawn();
  assert.match(mine, /^verus:\/\/1\//);
  m.click(m.find((n) => n.type === 'button' && m.textOf(n) === 'Other wallet?'));
  assert.deepEqual([drawn(), links()], [[bareCode(invoiceBytes({ address: SELLER_R, sats: 350000000 }))], [bareCode(invoiceBytes({ address: SELLER_R, sats: 350000000 }))]]);
  assert.match(m.text(), /to pay 3\.5000 VRSCTEST/);
  m.unmount();
  await own({ type: 'combined', address: SELLER_R, amount: 3.5, fee: { address: FEE_R, amount: 0.175 }, buyer });
  assert.ok(m.text().includes(`sendcurrency 'mia@' '[{"address":"${SELLER_R}","amount":3.5,"currency":"VRSCTEST"},{"address":"${FEE_R}","amount":0.175,"currency":"VRSCTEST"}]'`), m.text());
  m.unmount();
  await own({ type: 'agent', address: `${SELLER_R.slice(0, -1)}x`, amount: 3.5 });
  assert.deepEqual(drawn(), [], 'no code for an address with a typo in it');
  assert.deepEqual(asked, []);
});
