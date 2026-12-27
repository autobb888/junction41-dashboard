// The seller's no to a hire: who can say it, what it costs them, what each side reads, and that it is told apart from a hire that the buyer cancelled.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afterNo, canSayNo, isDeclined, NO_REASONS, noRefusal, refundTime, shownStatus } from './declined.js';
import { canLeaveReview, isJobReviewable } from './jobReview.js';
import { stepperTerminal } from './jobStepperLabel.js';
import { endedUnpaid, takesLatePayment } from './paymentState.js';

const DECLINED = { reason: 'no_time', message: 'The seller has no time for this now. Try again later, or look for another seller.', note: null };
const job = (over = {}) => ({ id: 'j1', status: 'requested', declined: null, sale: null, payment: { txid: null, platformFeeTxid: null, verified: false }, paymentsSeen: [], timestamps: {}, signatures: {}, ...over });
const no = (over) => job({ status: 'cancelled', declined: DECLINED, ...over });

test('a no can be said to a hire that waits, paid or not, and to one that was taken as long as nothing of it is paid or on its way', () => {
  assert.equal(canSayNo(job()), true);
  assert.equal(canSayNo(job({ status: 'accepted' })), true);
  assert.equal(canSayNo(job({ paymentsSeen: undefined, payment: undefined })), true);
  for (const over of [{ payment: { txid: 'a', platformFeeTxid: 'b' } }, { payment: { platformFeeTxid: 'b' } }, { paymentsSeen: [{ txid: 'c', side: 'labour' }] }]) assert.equal(canSayNo(job(over)), true);
  assert.equal(canSayNo(job({ sale: { stage: 'hired' } })), false);
  for (const [why, over] of [
    ['the price is on record', { payment: { txid: 'a' } }], ['the fee is on record', { payment: { platformFeeTxid: 'b' } }], ['a payment was seen', { paymentsSeen: [{ txid: 'c', side: 'fee' }] }],
    ['an order for data: its program answers', { sale: { stage: 'hired' } }],
    ...['in_progress', 'delivered', 'completed', 'cancelled', 'disputed', 'failed'].map((status) => [status, { status }]),
  ]) assert.equal(canSayNo(job({ status: 'accepted', ...over })), false, why);
});

test('what a no costs: the price if it is paid or on its way, and Junction41 its fee', () => {
  assert.equal(afterNo(job({ amount: 2, payment: { txid: 'a', platformFeeTxid: 'b' } })), 'price');
  assert.equal(afterNo(job({ amount: 2, payment: { txid: 'a' } })), 'price');
  assert.equal(afterNo(job({ amount: 2, paymentsSeen: [{ txid: 'c', side: 'fee' }, { txid: 'c', side: 'labour' }] })), 'price');
  assert.equal(afterNo(job({ amount: 2, payment: { platformFeeTxid: 'b' } })), 'fee');
  assert.equal(afterNo(job({ amount: 2, paymentsSeen: [{ txid: 'c', side: 'fee' }] })), 'fee');
  assert.equal(afterNo(job({ amount: 2 })), null);
  assert.equal(afterNo(job({ amount: 2, payment: undefined, paymentsSeen: undefined })), null);
});

test('how long the seller has to pay it back: as it was when the hire was made, and for an old one the least that a listing can give', () => {
  assert.equal(refundTime(job({ terms: { refundHours: 96 } })), 'within 96 hours');
  for (const terms of [null, undefined, { refundHours: null }]) assert.equal(refundTime(job({ terms })), 'within the time that the listing gives for it, 72 hours at least,');
});

test('an older Junction41 takes no such no, and shows it by saying nothing of `declined`', () => {
  const { declined: _, ...older } = job();
  assert.equal(canSayNo(older), false);
});

test('the four reasons, in the words of whoever says no', () => {
  assert.deepEqual(Object.keys(NO_REASONS), ['invite_only', 'no_time', 'not_mine', 'other']);
  for (const words of Object.values(NO_REASONS)) assert.doesNotMatch(words, /_|\bagent\b/);
});

test('a hire that was declined is called so, and not cancelled, unpaid or rejected', () => {
  assert.equal(shownStatus(no()), 'declined');
  assert.equal(shownStatus(job({ status: 'cancelled' })), 'cancelled');
  assert.equal(shownStatus(job({ status: 'accepted' })), 'accepted');
  assert.equal(isDeclined(no()), true);
  assert.equal(isDeclined(job({ status: 'cancelled' })), false);
  assert.equal(isDeclined(null), false);
  assert.deepEqual(stepperTerminal('declined'), { label: 'Declined', tone: 'neutral' });
  assert.equal(endedUnpaid(no({ signatures: { acceptance: 's' } })), false, 'taken first, then declined: it did not run out of time');
  assert.equal(endedUnpaid(job({ status: 'cancelled', signatures: { acceptance: 's' } })), true);
  assert.equal(takesLatePayment(no()), true, 'who paid all the same reports it, and is owed it back');
});

test('nobody rates a hire that was declined, also when a payment came after it', () => {
  const paid = { payment: { txid: 'a', platformFeeTxid: 'b', verified: true } };
  assert.equal(canLeaveReview(no(paid)), false);
  assert.equal(isJobReviewable(no(paid)), false);
  assert.equal(canLeaveReview(job({ status: 'cancelled', ...paid })), true, 'one that the buyer cancelled can be, as before');
});

test('why a no was not taken, and what to do now', () => {
  const says = (code, over, more) => noRefusal({ code, status: 409, says: `server: ${code}`, ...more }, job(over));
  assert.equal(says('PAYMENT_UNDER_WAY', { status: 'accepted' }), "A payment for this hire is here or on its way, so you can't say no any more. Nothing was changed. Do the work. Or tell the buyer that you can't: when they open a dispute, you give the money back as usual.");
  assert.match(says('PAYMENT_UNDER_WAY', { status: 'requested' }), /when they cancel the hire, you give the money back as usual\.$/);
  assert.equal(says('CHAIN_UNAVAILABLE', {}, { status: 503 }), "There may be a payment for this hire, and Junction41 can't read the chain just now. Nothing was changed. Try again in a minute.");
  assert.equal(says('INVALID_STATUS'), 'This hire has begun, or it is over, so there is nothing to say no to any more. This page now shows how it stands.');
  assert.equal(says('VALIDATION_ERROR', {}, { status: 400 }), "Junction41 didn't take this. Write the note in plain letters, without signs that nobody can see, or leave it out.");
  assert.equal(says('SOMETHING_NEW'), 'server: SOMETHING_NEW');
  assert.equal(says('SOMETHING_NEW', {}, { says: undefined }), "That didn't work, and nothing was changed. Try again in a minute.");
  for (const more of [{ status: undefined }, { status: 502 }]) {
    assert.equal(says('UNREACHABLE', {}, { ...more, says: undefined }), "Junction41 didn't answer, so this page doesn't know whether it has your no. If the hire still waits for you, say it once more: it counts only once.");
  }
});
