import { test } from 'node:test';
import assert from 'node:assert/strict';
import { endText, halfPaidNow, isNotAdded, isTimeComing, lastNotAdded, requestText, stillToPay, yesWords } from './rentalTime.js';

const TX = 'ab'.repeat(32);
const at = (ms) => new Date(Date.now() + ms).toISOString();
const rental = (more) => ({ id: 'j1', serviceType: 'gpu-rental', status: 'delivered', reviewWindowExpiresAt: at(-60_000), ...more });
const runs = (more) => rental({ reviewWindowExpiresAt: at(60_000), ...more });
const ext = (more) => ({ id: 'e1', kind: 'extension', status: 'approved', amount: 2, createdAt: '2026-12-28 04:00:00', agentTxid: null, feeTxid: null, ...more });
const paid = { agentTxid: TX, feeTxid: TX };
const seen = (...sides) => ({ paymentsSeen: sides.map((side) => ({ leg: 'ext:e1', side, txid: TX })) });
const named = (agent, fee) => ({ extensionsAwaitingConfirmation: [{ extensionId: 'e1', status: 'approved', legsRecorded: { agent, fee } }] });
const OVER = 'The time is over. If you do nothing, this hire ends by itself.';

test('agreed and not ended by Junction41: a payment that was made in time is on its way, so nobody reads that the time is over', () => {
  assert.equal(endText(rental(), true, [ext(paid)]), 'Your payment for more time is on its way. The rental goes on once it is confirmed.');
  assert.equal(endText(rental(), false, [ext(paid)]), "The buyer's payment for more time is on its way. The rental goes on once it is confirmed.");
  assert.match(endText(rental(seen('labour', 'fee')), true, [ext()]), /on its way/, 'seen, and not on record yet');
  // The list of jobs reads no requests: there the hire names those with a payment on record.
  assert.match(endText(rental(named(true, true)), true), /on its way/);
  assert.match(endText(rental({ ...named(true, false), ...seen('fee') }), true), /on its way/);
  for (const status of ['pending', 'rejected', 'paid', 'unpaid', 'expired', 'stranded', 'closed']) assert.equal(endText(rental(), true, [ext({ ...paid, status })]), OVER, status);
  assert.equal(isTimeComing(rental(), [ext({ ...paid, kind: 'rework' })]), false);
  for (const serviceType of ['agent', 'api-endpoint']) assert.equal(isTimeComing({ ...rental(), serviceType }, [ext(paid)]), false, 'of anything else that says nothing');
  assert.equal(isTimeComing(rental()), false);
});

test('agreed and not paid in full when the time ended: no payment is on its way, and the page says that the time is over', () => {
  for (const [what, job, e] of [['nothing', rental(), ext()], ['one part on record', rental(named(true, false)), ext({ agentTxid: TX })], ['one part seen', rental(seen('labour')), ext()]]) {
    assert.equal(endText(job, true, [e]), OVER, what);
    assert.equal(yesWords(job, [e]), null, `${what}: a yes ends nothing that gets more time`);
  }
  assert.equal(requestText(rental(), ext()), "It wasn't paid before the time was over.");
  for (const [job, e] of [[rental(), ext({ agentTxid: TX })], [rental(named(false, true)), ext()], [rental(seen('fee')), ext()]]) assert.equal(requestText(job, e), 'Only one part of it was paid before the time was over.');
});

test('once the time has ended nobody is asked to pay for more of it', () => {
  const half = { extensionsAwaitingConfirmation: [{ extensionId: 'e1', status: 'approved', legsRecorded: { agent: true, fee: false } }] };
  assert.deepEqual([halfPaidNow(rental(half)).length, halfPaidNow(runs(half)).length, halfPaidNow({ ...rental(half), serviceType: 'agent' }).length], [0, 1, 1]);
  assert.deepEqual([stillToPay(rental(), [1]), stillToPay(runs(), [1])], [[], [1]]);
});

test('what became of a request, in words', () => {
  const back = "No time was added. What you paid for it comes back to you: the seller's part from the seller, Junction41's fee from Junction41.";
  assert.equal(requestText(runs(), ext()), 'Not paid yet');
  assert.equal(requestText(runs(), ext({ status: 'paid' })), 'Paid');
  assert.equal(requestText(runs(), ext({ agentTxid: TX, feeTxid: TX })), 'Paid. Waiting for the payment to confirm.');
  assert.equal(requestText(runs(), ext({ agentTxid: TX })), 'Not paid yet');
  assert.equal(requestText(rental(), ext(paid)), 'Paid. Waiting for the payment to confirm.');
  for (const status of ['expired', 'closed']) assert.equal(requestText(rental(), ext({ status, agentTxid: TX })), back, status);
  assert.equal(requestText(rental(), ext({ status: 'closed', feeTxid: TX })), back);
  assert.equal(requestText(rental(), ext({ status: 'stranded' })), back);
  assert.equal(requestText(rental(), ext({ status: 'expired' })), "No time was added, because it wasn't paid in time. If you did pay, it comes back to you: the seller's part from the seller, Junction41's fee from Junction41.");
  const over = { status: 'completed', strandedExtensionPayments: [{ id: 'e1', paid: 2, agentTxid: TX }] };
  assert.equal(requestText(runs(over), ext()), back, 'the hire says it already, and the list of the requests was read before that');
  assert.equal(requestText(runs({ ...over, strandedExtensionPayments: [{ id: 'e0' }] }), ext()), 'Not paid yet', 'that is another one');
  assert.equal(requestText(runs(seen('labour', 'fee')), ext()), 'Paid. Waiting for the payment to confirm.', 'seen, and not on record yet');
  assert.equal(requestText(runs(named(true, true)), ext()), 'Paid. Waiting for the payment to confirm.', 'on record, and the list of the requests is older');
});

test('more use of a model that came to nothing, by a dispute for one: said like that of a computer, and a model has no time', () => {
  const model = (more) => ({ ...runs(more), status: 'disputed', serviceType: 'api-endpoint' });
  const back = "Nothing was added. What you paid for it comes back to you: the seller's part from the seller, Junction41's fee from Junction41.";
  for (const more of [paid, { agentTxid: TX }, {}]) assert.equal(requestText(model(), ext({ ...more, status: 'stranded' })), back);
  assert.match(requestText(model(), ext({ status: 'closed' })), /^Nothing was added, because it wasn't paid in time\./);
  assert.deepEqual([isNotAdded(model(), ext({ status: 'stranded' })), isNotAdded({ ...model(), serviceType: 'agent' }, ext({ status: 'stranded' }))], [true, false]);
  assert.equal(lastNotAdded(model(), [ext({ status: 'closed' })])?.amount, 2);
  assert.equal(requestText(model({ strandedExtensionPayments: [{ id: 'e1' }] }), ext(paid)), back, 'the hire knows it before the list does');
});

test('the last request that came to nothing is said, one that something came of after it is not, and nothing is said twice', () => {
  const gone = ext({ status: 'expired', agentTxid: TX });
  assert.deepEqual(lastNotAdded(rental(), [gone]), { amount: 2, text: "No time was added. What you paid for it comes back to you: the seller's part from the seller, Junction41's fee from Junction41." });
  assert.equal(lastNotAdded(rental(), [gone, ext({ id: 'e2', status: 'paid', createdAt: '2026-12-28 05:00:00' })]), null);
  assert.equal(lastNotAdded(rental(), [ext({ id: 'e0', status: 'paid', createdAt: '2026-12-28 03:00:00' }), gone])?.amount, 2);
  assert.equal(lastNotAdded(rental({ strandedExtensionPayments: [{ id: 'e1', paid: 2, message: 'You paid 2.' }] }), [ext({ status: 'stranded' })]), null, 'that has a notice with its numbers');
  assert.equal(lastNotAdded({ ...rental(), serviceType: 'agent' }, [gone]), null);
  assert.equal(lastNotAdded(rental(), []), null);
});
