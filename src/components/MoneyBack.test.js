// What a seller owes back after a hire that didn't come about: whom, how much, who sends it, and the place to name the transaction. Nobody is led to pay it twice.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-utils/fakeStorage.js';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';

const TX = 'ab'.repeat(32);
const MINE = 'cd'.repeat(32);
const LIST = 'GET /v1/me/stranded-refunds?limit=100';
const NAME = 'POST /v1/me/stranded-refunds/refund-txid';
const NO = { reason: 'no_time', message: 'The seller has no time for this now.', note: null };
const OWED = { legId: 'hire:j1', status: 'owed', amount: 2, refundTxid: null, paymentConfirmed: true, message: 'x' };
const hire = (over = {}) => ({
  id: 'j1', status: 'cancelled', buyerVerusId: 'iBuyer', sellerVerusId: 'iMe', amount: 2, currency: 'VRSCTEST', sale: null, declined: NO, terms: { refundHours: 96 },
  signatures: { request: 's', acceptance: null }, timestamps: { requested: '2026-12-25T01:00:00Z', accepted: null }, ...over,
  payment: { txid: TX, platformFeeTxid: null, platformFeeReturnNote: null, sellerRefund: OWED, ...over.payment },
});
const leg = (over) => ({ legId: 'hire:j1', kind: 'hire', why: 'declined', jobId: 'j1', buyerVerusId: 'iBuyer', payAddress: 'RSender', amount: 2, currency: 'VRSCTEST', claimId: null, ...over });

let answers, calls, updates, m, clock;
const answer = (status, body) => () => ({ ok: status < 400, status, json: async () => body });
const list = (...legs) => answer(200, { data: legs, meta: { nextCursor: null } });
const refuse = (status, code) => answer(status, { error: { code, message: `server says ${code}` } });
const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); };
const pass = async (ms) => { clock.advance(ms); await flush(); };

beforeEach(() => {
  answers = { [LIST]: list(leg()) }; calls = []; updates = 0; m = null;
  globalThis.localStorage = fakeStorage();
  clock = installFakeTimers(Date.parse('2026-12-27T10:00:00Z'));
  globalThis.__api = async (url, init = {}) => {
    const key = `${init.method ?? 'GET'} ${url}`;
    calls.push([key, init.body && JSON.parse(init.body)]);
    return (answers[key] ?? refuse(404, 'NOT_FOUND'))();
  };
});
afterEach(() => { if (m?.mounted) m.unmount(); clock.restore(); });

async function show(job = hire(), buyer = false) {
  if (m?.mounted) m.unmount();
  const mount = await loadForMount('components/EndedHire.jsx', { stubs: { './api.js': 'export async function apiFetch(url, init) { return globalThis.__api(url, init); }' } });
  m = mount({ job, buyer, onUpdate: () => { updates += 1; } });
  await flush();
  return m;
}
const says = () => m.text().replace(/\s+/g, ' ').trim();
const has = (label) => m.hosts().some((n) => n.type === 'button' && m.textOf(n).trim() === label);
const press = async (label) => { m.click(m.button(label)); await flush(); };
const hasField = () => m.hosts().some((n) => n.type === 'input');
/** Is there anything on this page to pay with: an address to copy, or a field? */
const canPay = () => hasField() || /Send [\d.]+ VRSCTEST to/.test(says());
const name = async (txid = MINE) => { m.change(m.byLabel('Transaction of the payment'), txid); await press('Name the transaction'); };
const named = () => calls.filter(([key]) => key === NAME).map(([, body]) => body);

test('a seller without a dispatcher: what is owed, to whom, who sends it, and the transaction is named here', async () => {
  await show();
  assert.match(says(), /^You said no to this hire\. The buyer's payment for it is on record, and you owe them the whole price back: 2 VRSCTEST , to iBuyer , within 96 hours once their payment is confirmed\. If you run a dispatcher, it asks you for this refund: approve it there \( ?j41-dispatcher refunds list ?\), and send nothing by hand\. If you run none, send it from your wallet and name the transaction here\./);
  assert.ok(!canPay(), 'the address stands there after a press');
  await press('Pay it back');
  assert.match(says(), /Have you sent it already\? Then don't pay again: name that transaction below\. Send 2 VRSCTEST to iBuyer .*Send it from your VerusID or from one of its own addresses\. A payment from anywhere else doesn't count\./);
  answers[NAME] = answer(200, { data: { legId: 'hire:j1', refunded: true, refundTxid: MINE } });
  await name(` ${MINE.toUpperCase()} `);
  assert.deepEqual(named(), [{ legId: 'hire:j1', txid: MINE }]);
  assert.equal(updates, 1);
  assert.ok(!canPay(), 'nothing is left to pay with until the hire is read again');
  m.rerender({ job: hire({ payment: { sellerRefund: { ...OWED, status: 'refunded', refundTxid: MINE } } }), buyer: false });
  assert.match(says(), /You said no to this hire\. You have returned the payment that came for it\./);
  assert.ok(!has('Pay it back') && !canPay());
  assert.deepEqual(Object.keys(localStorage), [], 'nothing is kept of it');
});

test('the same for a hire that the buyer cancelled, and for one that ended unpaid', async () => {
  answers[LIST] = list(leg({ why: 'cancelled' }));
  await show(hire({ declined: null }));
  assert.match(says(), /^This hire was cancelled\. The buyer's payment for it is on record, and you owe them the whole price back: 2 VRSCTEST , to iBuyer .*If you run none, send it from your wallet/);
  assert.ok(has('Pay it back'));
  await show(hire({ declined: null, signatures: { request: 's', acceptance: 's' } }));
  assert.match(says(), /^You accepted this hire, but the buyer didn't pay for it in time\. So it has ended\. The buyer's payment for it is on record, and you owe them/);
  assert.ok(has('Pay it back'));
});

test('a dispatcher that has it in its list asks there; by hand only when it doesn\'t run any more', async () => {
  answers[LIST] = list(leg({ claimId: 'a-dispatcher-of-mine' }));
  await show();
  assert.match(says(), /Your dispatcher has this refund in its list and asks you there \( ?j41-dispatcher refunds list ?\)\. Send nothing by hand\. If it doesn't run any more, look in your wallet first whether it has sent the refund already\./);
  assert.ok(!has('Pay it back') && !canPay());
  await press('My dispatcher doesn\'t run any more');
  assert.match(says(), /Have you sent it already\? Then don't pay again.*Send 2 VRSCTEST to iBuyer/);
});

test('a dispatcher takes it while the page is open: the page says so, and keeps what was typed', async () => {
  await show();
  await press('Pay it back');
  m.change(m.byLabel('Transaction of the payment'), MINE);
  answers[LIST] = list(leg({ claimId: 'a-dispatcher-of-mine' }));
  await pass(30_000);
  assert.match(says(), /Your dispatcher has this refund in its list/);
  assert.equal(m.byLabel('Transaction of the payment').props.value, MINE);
});

test('a look that fails doesn\'t take away what was typed, and says to wait', async () => {
  await show();
  await press('Pay it back');
  m.change(m.byLabel('Transaction of the payment'), MINE);
  answers[LIST] = refuse(503, 'CHAIN_UNAVAILABLE');
  await pass(30_000);
  assert.match(says(), /This page can't read how this refund stands, so don't send anything now\./);
  assert.equal(m.byLabel('Transaction of the payment').props.value, MINE);
  assert.doesNotMatch(says(), /Send 2 VRSCTEST to/); // it may be paid by now
  answers[LIST] = list(leg());
  await pass(30_000);
  assert.match(says(), /Send 2 VRSCTEST to iBuyer/);
  assert.equal(m.byLabel('Transaction of the payment').props.value, MINE);
});

test('nobody is asked to pay while the list can\'t be read, and is again once it can', async () => {
  await show();
  assert.ok(has('Pay it back'));
  answers[LIST] = refuse(503, 'CHAIN_UNAVAILABLE');
  await pass(30_000);
  assert.ok(!has('Pay it back') && !canPay());
  answers[LIST] = list(leg());
  await pass(30_000);
  assert.ok(has('Pay it back'));
});

test('nothing is sent before Junction41 lists it, or while it can\'t be read', async () => {
  answers[LIST] = list();
  await show(hire({ payment: { sellerRefund: { ...OWED, paymentConfirmed: false } } }));
  assert.match(says(), /There is nothing to send yet: Junction41 waits until the buyer's payment is deep enough in the chain\. This page looks again by itself\./);
  assert.ok(!has('Pay it back') && !canPay());
  answers[LIST] = refuse(503, 'CHAIN_UNAVAILABLE');
  await pass(30_000);
  assert.match(says(), /This page can't read how this refund stands, so don't send anything now\. It looks again by itself\./);
  assert.ok(!has('Pay it back') && !canPay());
  answers[LIST] = list(leg());
  await press('Look again');
  assert.ok(has('Pay it back'));
  assert.equal(updates, 0);
});

test('it is off the list and was confirmed: the hire is read again, and nothing is offered to pay', async () => {
  answers[LIST] = list();
  await show();
  assert.match(says(), /This refund isn't on your list any more, so don't send anything\. This page looks again by itself\./);
  assert.ok(!canPay());
  assert.equal(updates, 1);
});

test('the list goes on over pages, and only what belongs to this hire is shown', async () => {
  answers[LIST] = answer(200, { data: [leg({ legId: 'hire:j0', jobId: 'j0', amount: 7 })], meta: { nextCursor: 'hire:j0' } });
  answers[`${LIST}&after=hire%3Aj0`] = list(leg(), leg({ legId: `hire:j1:again:${TX}`, why: 'paid_twice', amount: 0.5 }));
  await show();
  assert.doesNotMatch(says(), /7 VRSCTEST/);
  assert.match(says(), /0\.5 VRSCTEST back to the buyer\. They paid twice by mistake, so this is no fault of yours\./);
  const buttons = () => m.hosts().filter((n) => n.type === 'button' && m.textOf(n).trim() === 'Pay it back');
  assert.equal(buttons().length, 2);
  m.click(buttons()[1]);
  answers[NAME] = answer(200, { data: {} });
  assert.match(says(), /Send 0\.5 VRSCTEST to iBuyer/);
  await name();
  assert.deepEqual(named(), [{ legId: `hire:j1:again:${TX}`, txid: MINE }]);
});

test('a list without an end is no list', async () => {
  answers[LIST] = answer(200, { data: [], meta: { nextCursor: 'x' } });
  answers[`${LIST}&after=x`] = answer(200, { data: [], meta: { nextCursor: 'x' } });
  await show();
  assert.match(says(), /This page can't read how this refund stands/);
  assert.ok(calls.length < 5);
});

test('a payment that was seen stands in place of the address, and one that isn\'t clear stands above it', async () => {
  const seen = { txid: MINE, leg: 'srefund:hire:j1', side: 'labour', confirmations: 0, required: 1 };
  for (const [ofLeg, ofJob] of [[{ paymentsSeen: [seen] }, {}], [{}, { refundsSeen: [seen] }]]) {
    answers[LIST] = list(leg(ofLeg));
    await show(hire(ofJob));
    assert.match(says(), new RegExp(`Your payment is on its way, waiting for a block\\. Don't pay again\\. ${MINE}`));
    assert.ok(!has('Pay it back') && !canPay());
  }
  const unclear = { txid: MINE, legs: ['srefund:hire:j1'], reason: 'ambiguous' };
  for (const [ofLeg, ofJob] of [[{ paymentAmbiguities: [unclear] }, {}], [{}, { paymentAmbiguities: [unclear] }]]) {
    answers[LIST] = list(leg(ofLeg));
    await show(hire(ofJob));
    assert.match(says(), new RegExp(`We couldn't tell which payment this is\\. If you sent it for this refund, don't pay again: put its transaction in the field below\\. ${MINE}.*Send 2 VRSCTEST to iBuyer`));
  }
});

test('named, and not in a block yet: no address and no field, also after the page is loaded again, and it is named again by itself', async () => {
  answers[NAME] = refuse(400, 'REFUND_UNCONFIRMED');
  await show();
  await press('Pay it back');
  await name();
  const WAITS = new RegExp(`You named this transaction for the refund\\. It isn't in a block yet, so it doesn't count yet\\. Don't pay again\\. This page asks again by itself while it is open\\. ${MINE}`);
  assert.match(says(), WAITS);
  assert.ok(!canPay());
  await show();
  assert.match(says(), WAITS, 'loaded again');
  assert.ok(!canPay() && !has('Pay it back'));
  for (const [refusal, words] of [
    [refuse(400, 'TX_NOT_FOUND'), /Junction41 can't find it yet\. If you have just sent it, that takes a minute\. If it stays like this, check the number\. Don't pay again\./],
    [refuse(400, 'TX_VERIFICATION_FAILED'), /Junction41 can't check it just now\. Don't pay again\./],
    [refuse(503, 'CHAIN_UNAVAILABLE'), /Junction41 can't check it just now\. Don't pay again\./],
    [refuse(429, 'RATE_LIMITED'), /Junction41 can't check it just now\. Don't pay again\./],
    [() => { throw new TypeError('network'); }, /Junction41 can't check it just now\. Don't pay again\./],
  ]) {
    answers[NAME] = refusal;
    await pass(30_000);
    assert.match(says(), words);
    assert.doesNotMatch(says(), /server says/);
    assert.ok(!canPay());
  }
  answers[NAME] = answer(200, { data: { refunded: true, alreadyRecorded: true } });
  await pass(30_000);
  assert.equal(updates, 1);
  assert.ok(named().every((body) => body.legId === 'hire:j1' && body.txid === MINE));
  const before = named().length;
  await pass(90_000);
  assert.equal(named().length, before, 'once it counts it is named no more');
});

test('a wrong number can be put right', async () => {
  answers[NAME] = refuse(400, 'TX_NOT_FOUND');
  await show();
  await press('Pay it back');
  await name();
  await press('Name another one');
  assert.equal(m.byLabel('Transaction of the payment').props.value, MINE);
  const before = named().length;
  await pass(60_000);
  assert.equal(named().length, before);
});

test('a payment that doesn\'t count: why, in plain words, and what not to do now', async () => {
  await show();
  await press('Pay it back');
  for (const [status, code, words] of [
    [403, 'REFUND_NOT_SELLER_FUNDED', /This payment didn't come from an address that counts as yours here\. If you sent it for this refund, don't pay again: contact support\./],
    [400, 'INSUFFICIENT_REFUND', /This payment doesn't send the buyer what is owed: it is less, or it went somewhere else\. If you sent it for this refund, don't pay the whole again: contact support\./],
    [400, 'TX_PREDATES_JOB', /This payment is older than what is owed here, so it can't be for it\. Check the number\./],
    [409, 'TXID_REUSED', /This transaction is on record for something else already, for example as the buyer's own payment\. Name the one that sent the money back\./],
    [400, 'SOMETHING_NEW', /server says SOMETHING_NEW/],
  ]) {
    answers[NAME] = refuse(status, code);
    await name();
    assert.match(says(), words, code);
    assert.equal(m.byLabel('Transaction of the payment').props.value, MINE);
  }
  const before = named().length;
  await name('opid-1234');
  assert.match(says(), /A transaction has 64 letters and digits\./);
  assert.equal(named().length, before);
  answers[NAME] = refuse(409, 'ALREADY_REFUNDED');
  await name();
  assert.equal(updates, 1, 'somebody named it before: the hire is read again');
});

test('for a sovagent that a host runs the money is its owner\'s: nothing is asked and nothing is offered', async () => {
  const runBy = { host: 'iMe', owner: 'iOwner' };
  await show(hire({ runBy }));
  assert.match(says(), /the owner of this sovagent owes them the whole price back.*It waits for the owner on their page “Run for you”\./);
  await show(hire({ runBy, payment: { sellerRefund: { ...OWED, status: 'refunded' } } }));
  assert.match(says(), /The owner of this sovagent has returned the payment that came for it\./);
  await show(hire({ runBy, declined: null }));
  assert.match(says(), /This hire was cancelled\. .*the owner of this sovagent owes them/);
  assert.doesNotMatch(says(), /dispatcher|You have/);
  assert.deepEqual(calls, []);
});

test('the buyer sees none of it', async () => {
  await show(hire(), true);
  assert.deepEqual(calls, []);
  assert.ok(!has('Pay it back'));
});
