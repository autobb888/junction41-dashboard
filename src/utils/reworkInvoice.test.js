import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reworkPayment } from './reworkInvoice.js';

// WS5: a priced rework is paid before it starts.

const inv = { extensionId: 'e1', amount: 2, fee: 0.1, status: 'approved' };

test('the buyer of a rework job with an open invoice gets the pay panel', () => {
  assert.deepEqual(reworkPayment({ status: 'rework', reworkInvoice: inv }, true),
    { extensionId: 'e1', amount: 2, fee: 0.1, total: 2.1 });
});

test('no panel for the seller, a paid or missing invoice, or a job out of rework', () => {
  assert.equal(reworkPayment({ status: 'rework', reworkInvoice: inv }, false), null);
  assert.equal(reworkPayment({ status: 'rework', reworkInvoice: { ...inv, status: 'paid' } }, true), null);
  assert.equal(reworkPayment({ status: 'rework', reworkInvoice: null }, true), null);
  assert.equal(reworkPayment({ status: 'disputed', reworkInvoice: inv }, true), null);
  assert.equal(reworkPayment(null, true), null);
});

test('a malformed amount never shows a payable panel', () => {
  assert.equal(reworkPayment({ status: 'rework', reworkInvoice: { ...inv, amount: 'x' } }, true), null);
  assert.equal(reworkPayment({ status: 'rework', reworkInvoice: { ...inv, amount: 0 } }, true), null);
});
