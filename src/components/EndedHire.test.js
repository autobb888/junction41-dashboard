// A hire that ended before any work: why, what became of a payment, and the place to report one that came too late. The
// server takes one for a hire that was never accepted, or that its timer ended, while it has none on record.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { endedUnpaid, takesLatePayment } from '../utils/paymentState.js';

const TX = 'ab'.repeat(32);
const PAY = 'POST /v1/jobs/j1/payment';
const BOTH = 'POST /v1/jobs/j1/payment-combined';
const FEE_BACK = 'Junction41 sends its own part back to your VerusID. A person does that by hand, so it can take a while.';
const RETURN = "The sovagent's part is refunded once its owner approves it; nothing is sent automatically.";
const NO_PAYMENT = { txid: null, platformFeeTxid: null, sellerRefund: null, platformFeeReturnNote: null };
const unpaid = (over = {}) => ({ id: 'j1', status: 'cancelled', buyerVerusId: 'iMe', sellerVerusId: 'iSeller', amount: 2, currency: 'VRSCTEST', sale: null, signatures: { request: 's', acceptance: 's' }, timestamps: { requested: '2026-12-25T01:00:00Z', accepted: null }, ...over, payment: { ...NO_PAYMENT, ...over.payment } });
const withdrawn = (over = {}) => unpaid({ signatures: { request: 's', acceptance: null }, ...over });
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
const answer = (status, body) => ({ ok: status < 400, status, json: async () => body });
const refuse = (status, code, message = `server says ${code}`) => () => answer(status, { error: { code, message } });
const taken = (payment) => () => answer(200, { data: unpaid({ payment }), meta: { refundOwed: true, verificationNote: 'Verified on-chain with 3 confirmations (required: 1)' } });

let calls, answers, updates, m;
beforeEach(() => {
  calls = []; answers = {}; updates = 0; m = null;
  globalThis.__api = async (url, init) => { const key = `${init.method ?? 'GET'} ${url}`; calls.push([key, init.body && JSON.parse(init.body)]); return (answers[key] ?? refuse(404, 'NOT_FOUND'))(); };
});
afterEach(() => { if (m?.mounted) m.unmount(); });

async function show(job, buyer = true) {
  const mount = await loadForMount('components/EndedHire.jsx', { stubs: { './api.js': 'export async function apiFetch(url, init) { return globalThis.__api(url, init); }' } });
  m = mount({ job, buyer, onUpdate: () => { updates += 1; } });
  return m;
}
const field = () => m.byLabel('Transaction number');
const hasField = () => m.hosts().some((n) => n.type === 'input');
const send = async (txid = TX) => {
  m.change(field(), txid);
  m.act(() => m.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} }));
  await flush();
};

test('which hires ended unpaid, and which take a late payment', () => {
  const old = unpaid({ timestamps: { accepted: '2026-12-20T01:00:00Z' } }); // ended by the timer before December 2026: the server takes none
  const paid = unpaid({ payment: { txid: TX } });
  const sale = unpaid({ sale: { stage: 'expired' } });
  const live = unpaid({ status: 'accepted', timestamps: { accepted: '2026-12-25T01:00:00Z' } });
  assert.deepEqual([unpaid(), old, paid, withdrawn(), sale, live].map(endedUnpaid), [true, true, true, false, false, false]);
  assert.deepEqual([unpaid(), old, paid, withdrawn(), sale, live].map(takesLatePayment), [true, false, false, true, false, false]);
});

test('the buyer reads why it ended, not to pay any more, and finds the field at once', async () => {
  await show(unpaid());
  assert.match(m.text(), /The sovagent accepted this hire, but no confirmed payment for it came in time\. So it has ended\. Don't pay for it any more, also not with a code that you still have\./);
  assert.match(m.text(), /Did you pay for it\?.*Report the payment here, so that it is owed back to you by the sovagent\./);
  assert.ok(field());
  assert.equal(m.find((n) => n.type === 'details'), undefined, 'nothing to unfold');
});

test('a hire that you cancelled yourself: the field is there, folded', async () => {
  await show(withdrawn());
  assert.doesNotMatch(m.text(), /came in time/);
  assert.match(m.textOf(m.find((n) => n.type === 'details')), /I have paid for this hire.*Transaction number/);
});

test('one payment for both parts: sent once, and Junction41\'s answer about the money stands there', async () => {
  answers[BOTH] = taken({ txid: TX, platformFeeTxid: TX, sellerRefund: { status: 'owed', message: `${RETURN} ${FEE_BACK}` } });
  await show(unpaid());
  await send(` ${TX.toUpperCase()} `);
  assert.deepEqual(calls, [[BOTH, { txid: TX }]]);
  assert.equal(updates, 1);
  assert.match(m.text(), /Junction41 has your payment on record\. It came too late for this hire\. The sovagent's part is refunded once its owner approves it/);
  assert.ok(!hasField());
  assert.doesNotMatch(m.text(), /Verified on-chain|Did you also pay/);
});

test('the sovagent\'s part alone: the second way is tried by itself, and the fee isn\'t forgotten', async () => {
  answers[BOTH] = refuse(400, 'INVALID_PAYMENT');
  answers[PAY] = taken({ txid: TX, sellerRefund: { status: 'owed', message: RETURN } });
  await show(unpaid());
  await send();
  assert.deepEqual(calls.map(([key]) => key), [BOTH, PAY]);
  assert.match(m.text(), /Junction41 has your payment on record/);
  assert.match(m.text(), /Did you also pay Junction41's fee, in a payment of its own\? Contact support to get it back\./);
});

test('the fee came too late, and stands with what goes back: it isn\'t asked for a second time', async () => {
  await show(unpaid({ payment: { txid: TX, sellerRefund: { status: 'owed', message: RETURN }, paidTwice: [{ txid: 'cd'.repeat(32), part: 'fee', legId: 'hire:j1', amount: 0.05000123, status: 'owed', message: 'x' }] } }));
  assert.match(m.text(), /Junction41 has your payment on record/);
  assert.doesNotMatch(m.text(), /Did you also pay/);
});

test('the fee is on record already: only the sovagent\'s part is asked for', async () => {
  answers[PAY] = taken({ txid: TX, platformFeeTxid: 'cd'.repeat(32), sellerRefund: { message: RETURN } });
  await show(unpaid({ payment: { platformFeeTxid: 'cd'.repeat(32), platformFeeReturnNote: `This hire ended because it wasn't paid in time. ${FEE_BACK}` } }));
  assert.match(m.text(), /Junction41 sends its own part back to your VerusID\. A person does that by hand, so it can take a while\./);
  await send();
  assert.deepEqual(calls.map(([key]) => key), [PAY]);
});

test('two presses send one report', async () => {
  let done;
  answers[BOTH] = () => new Promise((r) => { done = r; });
  await show(unpaid());
  m.change(field(), TX);
  const press = () => m.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} });
  m.act(() => { press(); press(); });
  await flush();
  assert.equal(calls.length, 1);
  assert.match(m.text(), /Asking Junction41…/);
  done(taken({ txid: TX, platformFeeTxid: TX, sellerRefund: { message: RETURN } })());
  await flush();
  assert.match(m.text(), /has your payment on record/);
});

test('something else than a transaction number is told apart here', async () => {
  await show(unpaid());
  await send('opid-1234');
  assert.match(m.text(), /That is no transaction number\. It has 64 characters, 0 to 9 and a to f\. Your wallet shows it with the payment\./);
  assert.equal(calls.length, 0);
});

test('a refusal in plain words; the number stays, and it can be sent again', async () => {
  await show(unpaid());
  for (const [both, pay, words] of [
    [refuse(400, 'TX_NOT_FOUND'), null, /can't find this payment yet.*report it again in a minute/],
    [refuse(400, 'TX_VERIFICATION_FAILED'), null, /couldn't check this payment just now\. Report it again in a minute\./],
    [() => { throw new TypeError('network'); }, null, /couldn't check this payment just now/],
    [refuse(500, 'INTERNAL_ERROR'), null, /couldn't check this payment just now/],
    [refuse(429, 'RATE_LIMITED'), null, /too many times.*Wait a minute/],
    [refuse(403, 'SENDER_MISMATCH'), null, /wasn't sent by the identity that made this hire/],
    [refuse(400, 'TX_PREDATES_JOB'), null, /older than this hire/],
    [refuse(409, 'TXID_ALREADY_USED'), null, /on record for something else already, and a payment counts only once/],
    [refuse(400, 'INVALID_PAYMENT'), refuse(400, 'INVALID_PAYMENT'), /doesn't pay the sovagent for this hire.*only Junction41's fee, contact support/],
    [refuse(400, 'INSUFFICIENT_PAYMENT'), null, /less than the price of 2 VRSCTEST.*Ask the sovagent to send the money back/],
    [refuse(400, 'SOMETHING_NEW', 'A new sentence.'), null, /A new sentence\./],
  ]) {
    answers = { [BOTH]: both, ...(pay && { [PAY]: pay }) };
    await send();
    assert.match(m.text(), words);
    assert.doesNotMatch(m.text(), /server says/);
    assert.equal(field().props.value, TX);
  }
  assert.equal(updates, 0);
});

test('Junction41 has another payment by now: the hire is read again', async () => {
  answers[BOTH] = refuse(409, 'JOB_NOT_PAYABLE');
  await show(unpaid());
  await send();
  assert.match(m.text(), /takes no payment for this hire any more/);
  assert.equal(updates, 1);
});

test('a payment on record: how it comes back, and no field', async () => {
  await show(unpaid({ payment: { txid: TX, platformFeeTxid: TX, sellerRefund: { status: 'refunded', message: 'The sovagent refunded its part (transaction ff).' } } }));
  assert.match(m.text(), /The sovagent refunded its part \(transaction ff\)\./);
  assert.ok(!hasField());
  m.unmount();
  await show(withdrawn({ payment: { txid: TX, platformFeeTxid: TX, sellerRefund: { status: 'owed', message: RETURN } } }));
  assert.match(m.text(), /Junction41 has your payment on record\. The sovagent's part is refunded/, 'one that the buyer cancelled');
  assert.doesNotMatch(m.text(), /said no|owe/);
});

test('a hire that ended before the server took such reports: who to ask instead', async () => {
  await show(unpaid({ timestamps: { accepted: '2026-12-20T01:00:00Z' } }));
  assert.ok(!hasField());
  assert.match(m.text(), /If you did pay for it, contact support: a payment for a hire this old can't be reported here\./);
});

test('the seller reads why it ended, and whether money is owed back', async () => {
  await show(unpaid(), false);
  assert.match(m.text(), /You accepted this hire, but the buyer didn't pay for it in time\. So it has ended\. There is nothing left for you to do\./);
  assert.ok(!hasField());
  m.unmount();
  await show(unpaid({ payment: { txid: TX, sellerRefund: { status: 'owed', message: RETURN } } }), false);
  assert.match(m.text(), /So it has ended\. The buyer's payment for it is on record, and you owe them the whole price back: 2 VRSCTEST , to iMe/);
  assert.doesNotMatch(m.text(), /nothing left|once its owner approves/);
  m.unmount();
  await show(unpaid({ payment: { txid: TX, sellerRefund: { status: 'refunded', message: RETURN } } }), false);
  assert.match(m.text(), /You have returned the payment that came for it\./);
});

const NO = { reason: 'no_time', message: 'The seller has no time for this now. Try again later, or look for another seller.', note: "Back on Monday, don't wait" };
const declined = (over = {}) => unpaid({ declined: NO, ...over });

test('declined: the buyer reads why and what the seller wrote, and that there is nothing to pay any more', async () => {
  await show(declined());
  assert.match(m.text(), /^\s*The seller has no time for this now\. Try again later, or look for another seller\. The seller wrote: Back on Monday, don't wait Don't pay for it any more, also not with a code that you still have\./);
  assert.doesNotMatch(m.text(), /came in time|cancelled/, 'also when it was accepted first');
  assert.match(m.textOf(m.find((n) => n.type === 'details')), /I have paid for this hire.*Transaction number/);
  m.unmount();
  await show(declined({ declined: { ...NO, note: null } }));
  assert.doesNotMatch(m.text(), /wrote/);
  m.unmount();
  await show(declined({ declined: { ...NO, note: 'Look\u202Ehere' } }));
  assert.match(m.text(), /wrote: Look\[hidden U\+202E\]here/);
});

test('declined, and a payment came all the same: it is owed back, and nobody is told not to pay what they have paid', async () => {
  answers[BOTH] = taken({ txid: TX, platformFeeTxid: TX, sellerRefund: { status: 'owed', message: RETURN } });
  await show(declined());
  await send();
  assert.match(m.text(), /Junction41 has your payment on record\. The seller said no to this hire, so they owe you the whole price back\. The sovagent's part is refunded/);
  assert.doesNotMatch(m.text(), /Don't pay|too late/);
});

test('of a computer and of a model there is a seller, and no sovagent that is paid', async () => {
  for (const serviceType of ['gpu-rental', 'api-endpoint']) {
    answers[BOTH] = refuse(400, 'INVALID_PAYMENT');
    answers[PAY] = refuse(400, 'INVALID_PAYMENT');
    await show(unpaid({ serviceType }));
    assert.match(m.text(), /The seller accepted this hire.*owed back to you by the seller/);
    await send();
    assert.match(m.text(), /doesn't pay the seller for this hire/);
    assert.doesNotMatch(m.text(), /sovagent/);
    m.unmount();
  }
});

test('declined: the seller sees what the buyer reads, their own note, and a payment that is to go back', async () => {
  await show(declined(), false);
  assert.match(m.text(), /^\s*You said no to this hire\. There is nothing left for you to do\. The buyer reads: The seller has no time for this now\. Try again later, or look for another seller\. You wrote: Back on Monday, don't wait/);
  m.unmount();
  await show(declined({ payment: { txid: TX, sellerRefund: { status: 'owed', message: RETURN } } }), false);
  assert.match(m.text(), /You said no to this hire\. The buyer's payment for it is on record, and you owe them the whole price back: 2 VRSCTEST , to iMe , within the time that the listing gives for it, 72 hours at least, once their payment is confirmed\. \S/);
  assert.doesNotMatch(m.text(), /nothing left|all the same/);
});

test('declined after it was paid: the buyer reads who owes it, how long they have, and once it is back only that', async () => {
  const paid = (over, more) => declined({ terms: { refundHours: 96 }, payment: { txid: TX, platformFeeTxid: TX, sellerRefund: { status: 'owed', amount: 2, message: RETURN, ...over } }, ...more });
  await show(paid());
  assert.match(m.text(), /^\s*The seller has no time for this now\..*Junction41 has your payment on record\. The seller said no to this hire, so they owe you the whole price back, within 96 hours once your payment is confirmed\. The sovagent's part is refunded once its owner approves it/);
  assert.doesNotMatch(m.text(), /too late|Don't pay|I have paid/);
  m.unmount();
  await show(paid({}, { runBy: { ownerName: 'olive@' } }));
  assert.match(m.text(), /said no to this hire, so the owner of this sovagent owes you the whole price back, within 96 hours/);
  m.unmount();
  await show(paid({ status: 'refunded', message: 'The sovagent refunded its part (transaction ff).' }));
  assert.match(m.text(), /Junction41 has your payment on record\. The sovagent refunded its part \(transaction ff\)\./);
  assert.doesNotMatch(m.text(), /owe/);
  m.unmount();
  await show(paid({ status: 'refunded' }), false);
  assert.match(m.text(), /You said no to this hire\. You have returned the payment that came for it\./);
  m.unmount();
  await show(paid({}, { runBy: { host: 'iHost' } }), false);
  assert.match(m.text(), /The buyer's payment for it is on record, and the owner of this sovagent owes them the whole price back: 2 VRSCTEST , to iMe , within 96 hours once their payment is confirmed\. It waits for the owner on their page “Run for you”\./);
  assert.doesNotMatch(m.text(), /dispatcher/);
});
