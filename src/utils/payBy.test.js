import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shortTime } from './date.js';
import { payByText, payTimeIsOver } from './payBy.js';

const [SOON, GONE] = [60_000, -60_000].map((ms) => new Date(Date.now() + ms).toISOString());
const held = (payBy, over) => ({ status: 'accepted', serviceType: 'agent', payment: { payBy }, ...over });

test('until when an accepted hire is held for its payment, for each of the two', () => {
  assert.equal(payByText(held(SOON), true), `You can pay until ${shortTime(SOON)}. If it isn't paid by then, this hire ends by itself.`);
  assert.equal(payByText(held(SOON), false), `The place is held for the buyer until ${shortTime(SOON)}. If it isn't paid by then, this hire ends by itself.`);
  assert.equal(payByText(held(GONE), true), `The time to pay was over on ${shortTime(GONE)}, so this hire ends by itself. Don't pay any more.`);
  assert.equal(payByText(held(GONE), false), `The place was held for the buyer until ${shortTime(GONE)}, so this hire ends by itself.`);
});

test('the time to pay is over once it has passed, for a hire that waits for its payment and for nothing else', () => {
  assert.deepEqual([payTimeIsOver(held(GONE)), payTimeIsOver(held(SOON))], [true, false]);
  for (const payBy of [undefined, null, '', 'soon', 5]) assert.equal(payTimeIsOver(held(payBy)), false, String(payBy));
  for (const status of ['requested', 'in_progress', 'failed']) assert.equal(payTimeIsOver(held(GONE, { status })), false, status);
  assert.equal(payTimeIsOver(held(GONE, { serviceType: 'dataset', sale: { stage: 'sealed', payBy: GONE } })), false, 'an order for data can still be paid for a while');
  assert.equal(payTimeIsOver(undefined), false);
});

test('where Junction41 names no time nothing is said, and no time of ours', () => {
  for (const payBy of [undefined, null, '', 'soon', 5]) for (const isBuyer of [true, false]) assert.equal(payByText(held(payBy), isBuyer), null, String(payBy));
  assert.equal(payByText({ status: 'accepted', payBy: SOON }, true), null, 'it is in the payment, and nowhere else');
  assert.equal(payByText({}, true), null);
  for (const status of ['requested', 'in_progress', 'cancelled']) assert.equal(payByText(held(SOON, { status }), true), null, status);
  assert.equal(payByText(held(SOON, { serviceType: 'dataset', sale: { stage: 'sealed', payBy: SOON } }), true), null, 'an order for data has its own words for it');
});

test('once both parts are on record or seen nobody is told to pay by a time, and with one of them missing they are', () => {
  const [A, F] = ['aa', 'bb'].map((x) => x.repeat(32));
  const see = (...sides) => sides.map((side) => ({ txid: side === 'fee' ? F : A, leg: 'hire:j1', side, confirmations: 0, required: 1 }));
  const text = (payment, paymentsSeen = []) => payByText({ ...held(SOON, { id: 'j1', paymentsSeen }), payment: { payBy: SOON, ...payment } }, true);
  assert.equal(text({ txid: A, platformFeeTxid: F }), null);
  assert.equal(text({ txid: A }, see('fee')), null);
  assert.equal(text({}, see('labour', 'fee')), null);
  assert.match(text({ txid: A }), /^You can pay until/);
  assert.match(text({}, see('labour')), /^You can pay until/);
  const held2 = { ...held(SOON, { id: 'j1', paymentsSeen: see('labour', 'fee'), paymentAmbiguities: [{ txid: A, legs: ['hire:j0', 'hire:j1'], reason: 'ambiguous' }] }) };
  assert.match(payByText(held2, true), /^You can pay until/, 'one that fits another order too isn\'t this one\'s yet');
});
