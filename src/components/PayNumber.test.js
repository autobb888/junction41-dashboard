// Junction41's part of a hire with a number: this page adds it, writes the code, and the part can be paid from any wallet.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';
import { FEE_R, SELLER_R, invoiceBytes, payCode, testId } from '../test-utils/payCodes.js';
import { makePayCodes } from '../utils/makePayCode.js';
import { readPayCode } from '../utils/payCode.js';

const STUBS = { 'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }" };
/** `isOwn`: the hire is sealed and open here. */
const PLACED = `
  import { createElement } from 'react';
  import { HireContext } from './context/HireContext';
  import { PausedContext } from './context/PausedContext';
  import PaymentQR from './components/PaymentQR';
  export default function Placed({ paused = false, isOwn = true, ...props }) {
    return createElement(PausedContext.Provider, { value: paused }, createElement(HireContext.Provider, { value: { hire: isOwn ? {} : null, why: null, isOwn } }, createElement(PaymentQR, props)));
  }`;
const res = (status, body) => () => ({ ok: status < 400, status, headers: new Headers(), json: async () => { if (body === undefined) throw new Error('no JSON'); return body; } });
const refusal = (status, code, message) => res(status, { error: { code, message } });
const UNTIL = '2027-01-02T02:30:00.000Z';
const given = (more) => res(200, { data: { address: FEE_R, currency: 'VRSCTEST', amount: 0.17501234, number: 1234, reason: null, payUntil: UNTIL, lastBlock: 1400090, ...more } });
const NONE = given({ amount: 0.175, number: null, reason: 'full', lastBlock: null });
const ORDER = { jobId: 'j1', type: 'fee', address: FEE_R, amount: 0.175, currency: 'VRSCTEST', watch: false };
const ENDS = makePayCodes({ address: FEE_R, amountSats: 17501234, lastBlock: 1400090 }, 'VRSCTEST');
const PLAIN = makePayCodes({ address: FEE_R, amountSats: 17500000 }, 'VRSCTEST');

let m, answer, asked, page;
beforeEach(() => {
  asked = [];
  page = globalThis.document;
  globalThis.document = { visibilityState: 'visible' };
  globalThis.fetch = async (url, options = {}) => {
    asked.push([options.method ?? 'GET', String(url), options.body && JSON.parse(options.body)]);
    return String(url).endsWith('/pay-number') ? answer() : res(200, { data: payCode(FEE_R, 0.175) })();
  };
});
afterEach(() => { if (m?.mounted) m.unmount(); globalThis.document = page; });
const settle = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
async function code(reply, order) {
  answer = reply;
  m = (await loadForMount(null, { source: PLACED, stubs: STUBS }))({ ...ORDER, ...order });
  await settle();
  return m.text();
}
const drawn = () => m.hosts().filter((n) => n.props['data-qr']).map((n) => n.props['data-qr']);
const PLAIN_LINE = /^Pay this part from the VerusID you're signed in with\. A payment from another wallet or from an exchange doesn't count for it\. If your coins are somewhere else, send them to your VerusID first, then pay from there\./;

test('the code asks for the part with its number, has an end, and is written here, for every hire', async () => {
  for (const isOwn of [true, false]) {
    const text = await code(given(), { isOwn });
    assert.deepEqual(drawn(), [ENDS.genericRequestDeeplink]);
    assert.deepEqual(readPayCode(drawn()[0]), { address: FEE_R, amountSats: 17501234, currency: 'VRSCTEST', testnet: true, lastBlock: 1400090, signer: null });
    m.click(m.button('Other wallet?'));
    assert.deepEqual(drawn(), [ENDS.deeplink]);
    assert.match(text, /to pay 0\.17501234 VRSCTEST/);
    assert.deepEqual(asked, [['POST', '/v1/jobs/j1/pay-number', {}]], 'no other code is asked for');
    m.unmount();
    asked.length = 0;
  }
});

test('above the code: which part may come from where. Below it: how much, until when, and to whom it goes back', async () => {
  const text = await code(given());
  assert.match(text, /^Only Junction41's part can come from any wallet, also from an exchange or a private address\. The seller's part counts only from the VerusID you're signed in with: if your coins are somewhere else, send them to it first, then pay from it\./);
  assert.match(text, /If your wallet doesn't take the code, or to pay from another one, send 0\.17501234 VRSCTEST Copy to the address below\./);
  assert.match(text, /Exactly this amount has to arrive, in a payment of its own, before 2 January 2027, \d\d:30\. The last digits show that it's yours\./);
  assert.match(text, /Money that has to go back goes to your VerusID, whoever paid\./);
  assert.doesNotMatch(text, /doesn't count for it|satoshi|output|coin\b/i);
  assert.deepEqual(m.hosts().filter((n) => n.type === 'button' && /^Copy the/.test(n.props['aria-label'] ?? '')).map((n) => n.props['aria-label']), ['Copy the amount', 'Copy the address']);
});

test('the amount and the address are copied whole', async () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const copied = [];
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async (text) => { copied.push(text); } } } });
  try {
    await code(given());
    for (const name of ['Copy the amount', 'Copy the address']) { m.click(m.find((n) => n.type === 'button' && n.props['aria-label'] === name)); await settle(); }
    assert.deepEqual(copied, ['0.17501234', FEE_R]);
  } finally { Object.defineProperty(globalThis, 'navigator', had); }
});

test('the time to pay has passed while the clock stood still: no time is said', async () => {
  assert.match(await code(given({ payUntil: '2020-01-02T02:30:00.000Z' })), /in a payment of its own\. The last digits/);
  assert.equal(drawn().length, 1);
});

test('more time, a rework and going on ask for the number of their own part; the seller\'s part asks for none', async () => {
  for (const kind of ['extension', 'rework', 'reactivation']) {
    await code(given(), { leg: { kind, id: 'e1' } });
    assert.deepEqual(asked.splice(0), [['POST', '/v1/jobs/j1/pay-number', { leg: kind, legId: 'e1' }]]);
    assert.deepEqual(drawn(), [ENDS.genericRequestDeeplink]);
    m.unmount();
  }
  assert.match(await code(given(), { type: 'agent', address: SELLER_R, amount: 3.5 }), PLAIN_LINE);
  assert.deepEqual([asked, readPayCode(drawn()[0]).lastBlock], [[], null]);
});

test('the seller\'s part of a hire that is held until a time: the code that this page writes ends where that of Junction41 ends', async () => {
  const seller = { type: 'agent', address: SELLER_R, amount: 3.5, payBy: UNTIL };
  const asks = globalThis.fetch;
  const qr = async (reply, order) => { globalThis.fetch = async (url, options) => { await asks(url, options); return reply(); }; return code(null, { ...seller, ...order }); };
  // Of the answer only the end is taken: whom it pays and how much says the hire that is open here.
  await qr(res(200, { data: payCode(testId('somebody else'), 9, { lastBlock: 1400090 }) }));
  const ours = makePayCodes({ address: SELLER_R, amountSats: 350000000, lastBlock: 1400090 }, 'VRSCTEST');
  assert.deepEqual([drawn(), asked.splice(0)], [[ours.genericRequestDeeplink], [['GET', '/v1/jobs/j1/payment-qr?type=agent', undefined]]]);
  m.click(m.button('Other wallet?'));
  assert.deepEqual(drawn(), [ours.deeplink]);
  m.unmount();

  await qr(res(200, { data: payCode(SELLER_R, 3.5) }));
  assert.equal(readPayCode(drawn()[0]).lastBlock, null, 'a server that names no end');
  m.unmount();

  for (const reply of [res(502, {}), () => new Promise(() => {}), res(409, { error: { code: 'JOB_NOT_PAYABLE', message: 'This hire takes no payment any more.' } })]) {
    await qr(reply);
    assert.deepEqual(drawn(), [], 'none without an end while Junction41 names one');
    m.unmount();
  }
  asked.length = 0;
  await qr(res(200, { data: payCode(SELLER_R, 3.5) }), { payBy: null });
  assert.deepEqual([asked, drawn().length], [[], 1], 'a hire that no time is named for');
});

test('without a number, and on a server that knows none: the plain part, from the VerusID that is signed in', async () => {
  for (const reply of [NONE, refusal(404, 'NOT_FOUND', 'Route not found'), given({ amount: 0.175, number: null, reason: 'too_many', lastBlock: null })]) {
    assert.match(await code(reply), PLAIN_LINE);
    assert.deepEqual([drawn(), asked.length], [[PLAIN.genericRequestDeeplink], 1]);
    m.unmount();
    asked.length = 0;
  }
  await code(NONE, { isOwn: false });
  assert.deepEqual(asked.map(([method, url]) => `${method} ${url}`), ['POST /v1/jobs/j1/pay-number', 'GET /v1/jobs/j1/payment-qr?type=fee']);
  assert.deepEqual(drawn(), [payCode(FEE_R, 0.175).genericRequestDeeplink]);
});

test('more time for a rental that is over by now: no code, and our own words for it', async () => {
  const text = await code(refusal(409, 'RENTAL_ENDED', 'The words of the server.'), { leg: { kind: 'extension', id: 'e1' } });
  assert.deepEqual(drawn(), []);
  assert.match(text, /The time of this rental is over\. No time can be added to it any more/);
  assert.doesNotMatch(text, /The words of the server/);
});

test('a number that is none, or not for this payment, is not added', async () => {
  for (const wrong of [
    { number: 0, amount: 0.175 }, { number: 10_000, amount: 0.1751 }, { number: -5, amount: 0.17499995 }, { number: 1.5 }, { number: '1234' },
    { amount: 0.17501235 }, { amount: 0.18501234 }, { address: testId('somebody else') }, { currency: 'VRSC' }, { lastBlock: null }, { lastBlock: 0 }, { payUntil: 'soon' }, { payUntil: null },
  ]) {
    assert.match(await code(given(wrong)), PLAIN_LINE, JSON.stringify(wrong));
    assert.deepEqual(drawn(), [PLAIN.genericRequestDeeplink], JSON.stringify(wrong));
    m.unmount();
  }
});

test('Junction41 says that this part takes no payment: its words, and no code', async () => {
  for (const isOwn of [true, false]) {
    assert.equal(await code(refusal(409, 'LEG_ALREADY_RECORDED', 'This leg is already paid. Pay only the leg still missing.'), { isOwn }), 'This leg is already paid. Pay only the leg still missing.');
    assert.deepEqual([drawn(), asked.length], [[], 1]);
    assert.ok(m.find((n) => n.props.role === 'alert'));
    m.unmount();
    asked.length = 0;
  }
});

test('nothing is asked, and nothing shown, while the answer is on its way or nobody can be paid', async () => {
  await code(() => new Promise(() => {}));
  assert.deepEqual([drawn(), m.text()], [[], 'Loading...']);
  m.unmount();
  asked.length = 0;
  await code(given(), { address: null });
  assert.deepEqual([drawn(), asked], [[], []]);
});

test('no answer: the plain code meanwhile, and the number as soon as there is one; then every 10 minutes a later end', async () => {
  const clock = installFakeTimers(1e12);
  const pass = async (seconds) => { const before = asked.length; for (let s = 0; s < seconds; s += 5) { clock.advance(5000); await settle(); } return asked.length - before; };
  try {
    for (const away of [refusal(502, 'RPC_ERROR', 'x'), refusal(429, 'RATE_LIMITED', 'x'), () => { throw new TypeError('Failed to fetch'); }]) {
      assert.match(await code(away), PLAIN_LINE);
      assert.deepEqual(drawn(), [PLAIN.genericRequestDeeplink]);
      assert.equal(await pass(60), 12);
      answer = given();
      await pass(30);
      assert.deepEqual(drawn(), [ENDS.genericRequestDeeplink]);
      answer = given({ lastBlock: 1400100 });
      assert.equal(await pass(9 * 60), 0);
      await pass(60);
      assert.equal(readPayCode(drawn()[0]).lastBlock, 1400100);
      answer = away;
      await pass(11 * 60);
      assert.equal(readPayCode(drawn()[0]).lastBlock, 1400100, 'it stays until the next one is there');
      m.unmount();
      assert.deepEqual(clock.active(), []);
    }
    // Paid in the meantime.
    await code(given());
    answer = refusal(409, 'LEG_ALREADY_RECORDED', 'This leg is already paid.');
    await pass(11 * 60);
    assert.deepEqual([drawn(), m.text(), clock.active()], [[], 'This leg is already paid.', []]);
  } finally { clock.restore(); }
});

test('another part of the hire starts from the beginning: the number of the one before is not used', async () => {
  await code(given());
  answer = () => new Promise(() => {});
  m.rerender({ ...ORDER, leg: { kind: 'extension', id: 'e2' } });
  assert.deepEqual(drawn(), []);
  answer = given({ amount: 0.02000007, number: 7 });
  m.rerender({ ...ORDER, amount: 0.02 });
  await settle();
  assert.equal(readPayCode(drawn()[0]).amountSats, 2_000_007);
  assert.ok(invoiceBytes({ address: FEE_R, sats: 2_000_007, lastBlock: 1400090 }));
});
