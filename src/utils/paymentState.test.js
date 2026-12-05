import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paymentBanner, pendingText, apiErrorMessage, canPayAgain, deadLegs } from './paymentState.js';

const paid = { txid: 'a', platformFeeTxid: 'b' };

test('pending without heights omits the block count', () => {
  assert.equal(paymentBanner({ status: 'accepted', payment: paid }).text, 'Payment pending (waiting to be mined)');
});
test('pending with heights shows block N of 5', () => {
  assert.equal(pendingText(100, 102), 'Payment pending (block 3 of 5)');
  assert.equal(pendingText(100, 100), 'Payment pending (block 1 of 5)');
});
test('paused for PAYMENT_NOT_MINED', () => {
  assert.equal(paymentBanner({ status: 'paused', pauseReason: 'PAYMENT_NOT_MINED', payment: paid }).text,
    'Paused: payment not mined. Rebroadcast or wait.');
  assert.equal(paymentBanner({ status: 'paused', pauseReason: 'OTHER', payment: paid }), null);
});
test('double spent and expired copy', () => {
  assert.equal(paymentBanner({ status: 'failed', failureReason: 'PAYMENT_DOUBLE_SPENT', payment: {} }).text,
    'Payment double-spent. Pay once more; it must confirm before work restarts.');
  assert.equal(paymentBanner({ status: 'failed', failureReason: 'PAYMENT_EXPIRED', payment: {} }).text,
    'Payment expired. Pay once more; it must confirm before work restarts.');
});
test('retry recorded shows awaiting confirmations', () => {
  assert.equal(paymentBanner({ status: 'failed', failureReason: 'PAYMENT_DOUBLE_SPENT', payment: { ...paid, awaitingConfirmation: true } }).text,
    'Awaiting confirmations');
});
test('only dead legs are payable again', () => {
  const j = { status: 'failed', failureReason: 'PAYMENT_DOUBLE_SPENT', payment: { txid: 'a', platformFeeTxid: null } };
  assert.equal(canPayAgain(j), true);
  assert.deepEqual(deadLegs(j), { agent: false, fee: true });
  assert.deepEqual(deadLegs({ ...j, payment: {} }), { agent: true, fee: true });
  assert.equal(canPayAgain({ status: 'failed', failureReason: 'X', payment: {} }), false);
});
test('apiErrorMessage uses backend message', () => {
  assert.equal(apiErrorMessage({ error: { code: 'PAYMENT_HOLD', message: 'held' } }), 'held');
  assert.equal(apiErrorMessage({ error: { code: 'JOB_FAILED' } }), 'JOB_FAILED');
  assert.equal(apiErrorMessage({}, 'x'), 'x');
});
test('seller sees neutral copy', () => {
  assert.equal(paymentBanner({ status: 'failed', failureReason: 'PAYMENT_DOUBLE_SPENT', payment: {} }, false).text,
    "Buyer's payment was double-spent. Waiting for a confirmed re-payment.");
  assert.equal(paymentBanner({ status: 'failed', failureReason: 'PAYMENT_EXPIRED', payment: {} }, false).text,
    "Buyer's payment expired. Waiting for a confirmed re-payment.");
  assert.equal(paymentBanner({ status: 'paused', pauseReason: 'PAYMENT_NOT_MINED', payment: {} }, false).text,
    "Paused: buyer's payment not mined yet.");
  assert.equal(paymentBanner({ status: 'failed', failureReason: 'PAYMENT_EXPIRED', payment: {} }).text,
    'Payment expired. Pay once more; it must confirm before work restarts.');
});
