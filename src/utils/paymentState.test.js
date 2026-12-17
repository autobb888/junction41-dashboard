import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saleJob } from '../test-utils/saleJobs.js';
import { paymentBanner, pendingText, apiErrorMessage, canPayAgain, deadLegs } from './paymentState.js';

const paid = { txid: 'a', platformFeeTxid: 'b' };

test('pending without heights omits the block count', () => {
  assert.equal(paymentBanner({ status: 'accepted', payment: paid }).text, 'Payment pending (waiting to be mined)');
});
test('an order for a dataset says everything about its payment on its card, so no banner does', () => {
  for (const [status, more] of [['accepted', { payment: paid }], ['accepted', { payment: { watchState: 'pending' } }], ['accepted', { payment: { hireDead: true } }], ['delivered', { payment: { watchState: 'late' } }], ['failed', { failureReason: 'PAYMENT_EXPIRED' }], ['paused', { pauseReason: 'PAYMENT_NOT_MINED' }]]) {
    assert.ok(paymentBanner({ status, payment: {}, ...more }), `other work, ${status}`);
    for (const isBuyer of [true, false]) assert.equal(paymentBanner(saleJob('sealed', { status, ...more }), isBuyer), null, status);
  }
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

test('pending watch state shows the block count for any live status, clamped to 1..5', () => {
  const j = (extra, status = 'in_progress') => ({ status, payment: { watchState: 'pending', firstSeenHeight: 100, ...extra } });
  assert.equal(paymentBanner(j({ tipHeight: 102 }), true).text, 'Payment pending (block 3 of 5)');
  assert.equal(paymentBanner(j({ tipHeight: 100 }), false).text, 'Payment pending (block 1 of 5)');
  assert.equal(paymentBanner(j({ tipHeight: 150 }), true).text, 'Payment pending (block 5 of 5)');
  assert.equal(paymentBanner(j({ tipHeight: null }), true).text, 'Payment pending (waiting to be mined)');
  assert.equal(paymentBanner(j({ tipHeight: 102 }, 'completed'), true), null);
  assert.equal(paymentBanner({ status: 'in_progress', payment: { watchState: null } }, true), null);
});

test('Pay again is hidden once retryUsed', () => {
  const failed = { status: 'failed', failureReason: 'PAYMENT_DOUBLE_SPENT', payment: {} };
  assert.equal(canPayAgain(failed), true);
  assert.equal(canPayAgain({ ...failed, payment: { retryUsed: false } }), true);
  assert.equal(canPayAgain({ ...failed, payment: { retryUsed: true } }), false);
});

for (const ws of ['late', 'missing']) {
  test(`final review M-c: a delivered job whose payment is ${ws}: buyer and seller copy`, () => {
    const job = { status: 'delivered', payment: { watchState: ws } };
    assert.deepEqual(paymentBanner(job, true), { tone: 'warn', text: 'Payment not mined yet. Completion waits for it.' });
    assert.deepEqual(paymentBanner(job, false), { tone: 'warn', text: "Buyer's payment not mined yet. Completion waits for it." });
  });
}
test('final review M-c: a delivered job with no open watch row shows nothing', () => {
  assert.equal(paymentBanner({ status: 'delivered', payment: { watchState: null } }, true), null);
});

// Wave 2 C4: the near-expiry / no-expiry refusal is a known pay 409 code.
test('apiErrorMessage falls back to PAYMENT_NEEDS_CONFIRMATION when the body has no message', () => {
  assert.equal(apiErrorMessage({ error: { code: 'PAYMENT_NEEDS_CONFIRMATION' } }), 'PAYMENT_NEEDS_CONFIRMATION');
});
