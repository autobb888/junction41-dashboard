import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { paymentBanner, isPaymentHeld, pausedSessionPanel, PAYMENT_COPY, SELLER_COPY } from './paymentState.js';
import { reworkPayment, reworkStatusText, REWORK_COPY } from './reworkInvoice.js';
import { extensionPayable } from './extensionFlow.js';
import { stepperTerminal } from './jobStepperLabel.js';

// Final-review fix wave (lane C, dashboard). Pure helpers are tested here; the JSX wiring is
// pinned by source scans (ledger line 151: no click harness in this repo).

const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const held = { status: 'paused', pauseReason: 'PAYMENT_NOT_MINED', lifecycle: { reactivationFee: 1 }, payment: {} };

// ── I1: no reactivate / extend panel on a payment hold ──────────────────────────────────────
test('I1: a payment hold is not an idle pause: no Session Paused panel, paid or free', () => {
  assert.equal(isPaymentHeld(held), true);
  assert.equal(pausedSessionPanel(held), null);
  assert.equal(pausedSessionPanel({ ...held, lifecycle: { reactivationFee: 0 } }), null);
  assert.equal(pausedSessionPanel({ status: 'paused', pauseReason: null, lifecycle: { reactivationFee: 1 } }), 'paid');
  assert.equal(pausedSessionPanel({ status: 'paused', lifecycle: { reactivationFee: 0 } }), 'free');
  assert.equal(pausedSessionPanel({ status: 'paused' }), 'free');
  assert.equal(pausedSessionPanel({ status: 'in_progress', lifecycle: { reactivationFee: 1 } }), null);
  assert.equal(isPaymentHeld({ status: 'in_progress', pauseReason: 'PAYMENT_NOT_MINED' }), false);
});

test('I1: JobActions renders the paused panel, its pay panels and the free extension only off a hold', () => {
  const a = src('../components/JobActions.jsx');
  assert.match(a, /const pausedPanel = pausedSessionPanel\(job\);/);
  assert.match(a, /\{pausedPanel && isBuyer && \(/);
  assert.doesNotMatch(a, /\{job\.status === 'paused' && isBuyer && \(/);
  assert.match(a, /\{pausedPanel === 'paid' \? \(/);
  assert.match(a, /\{signPanel && signPanel\.type === 'reactivate' && pausedPanel === 'paid' && \(/);
  assert.match(a, /\{signPanel && signPanel\.type === 'extend-paused' && pausedPanel === 'paid' && \(/);
  assert.match(a, /const isFreeLifecycle = pausedSessionPanel\(job\) === 'free';/);
  assert.match(a, /if \(!rework && isPaymentHeld\(job\)\) \{/);
});

// ── I2: no pay step while a paused-job extension is still pending ───────────────────────────
test('I2: only an approved extension is payable', () => {
  assert.equal(extensionPayable('approved'), true);
  for (const s of ['pending', 'rejected', 'paid', undefined, null, '']) assert.equal(extensionPayable(s), false);
});

test('I2: both extension request paths show the invoice only for an approved extension', () => {
  const a = src('../components/JobActions.jsx');
  assert.doesNotMatch(a, /extStatus === 'approved' \|\| job\.status === 'paused'/);
  assert.match(a, /if \(extensionPayable\(asked\?\.status\)\) \{/);
  assert.match(a, /if \(!extensionPayable\(asked\?\.status\)\) \{ setPausedExtRequested\(true\); onUpdate\?\.\(\); return; \}/);
  assert.match(a, /pausedExtRequested \? \(/);
});

// ── I3: the Rework Payment panel never strands ──────────────────────────────────────────────
test('I3: rework mode has no Cancel that drops the invoice; a failed fetch shows an error with Retry', () => {
  const a = src('../components/JobActions.jsx');
  assert.match(a, /\{!rework && <button onClick=\{\(\) => \{ setInvoice\(null\); onCancel\(\); \}\} className="btn-secondary text-sm">Cancel<\/button>\}/);
  assert.match(a, /if \(rework && !invoice && invoiceLoadError\) \{/);
  assert.match(a, /onClick=\{\(\) => \{ setInvoiceLoadError\(null\); setInvoiceReload\(\(n\) => n \+ 1\); \}\}/);
  assert.match(a, /\}, \[rework\?\.extensionId, rework\?\.amount, rework\?\.confirming, job\.id, invoiceReload, unknown\]\);/);
  assert.match(a, /else setInvoiceLoadError\(apiErrorMessage\(d, 'Failed to get the rework invoice'\)\)/);
});

// ── M4: payment state gaps ───────────────────────────────────────────────────────────────────
test('M4: a dead hire on a disputed, rework or completed job gets a banner (buyer and seller copy)', () => {
  for (const status of ['disputed', 'rework', 'completed', 'delivered', 'resolved_rejected']) {
    assert.deepEqual(paymentBanner({ status, payment: { hireDead: true, watchState: 'dead' } }, true), { tone: 'error', text: PAYMENT_COPY.hireDead }, status);
    assert.deepEqual(paymentBanner({ status, payment: { hireDead: true, watchState: 'dead' } }, false), { tone: 'error', text: SELLER_COPY.hireDead }, status);
  }
  // watchState 'dead' alone (an older backend without hireDead) too
  assert.equal(paymentBanner({ status: 'disputed', payment: { watchState: 'dead' } }).text, PAYMENT_COPY.hireDead);
  // a failed job keeps its own re-pay copy; a hold keeps the hold copy
  assert.equal(paymentBanner({ status: 'failed', failureReason: 'PAYMENT_EXPIRED', payment: { hireDead: true } }).text, PAYMENT_COPY.expired);
  assert.equal(paymentBanner({ ...held, payment: { hireDead: true } }).text, PAYMENT_COPY.paused);
  assert.equal(paymentBanner({ status: 'disputed', payment: { hireDead: false, watchState: null } }), null);
});

const inv = { extensionId: 'e1', amount: 2, fee: 0.1, status: 'approved', legsRecorded: { agent: false, fee: false }, awaitingConfirmation: false };
test('M4: a late rework payment reads late, not "Payment received, confirming"', () => {
  const late = reworkPayment({ status: 'rework', reworkInvoice: { ...inv, status: 'unpaid', awaitingConfirmation: true, paymentLate: true } }, true);
  assert.equal(late.late, true);
  assert.equal(reworkStatusText(late), REWORK_COPY.late);
  const lateFlagOnly = reworkPayment({ status: 'rework', reworkInvoice: { ...inv, legsRecorded: { agent: true, fee: true }, awaitingConfirmation: true, paymentLate: true } }, true);
  assert.equal(reworkStatusText(lateFlagOnly), REWORK_COPY.late);
  const confirming = reworkPayment({ status: 'rework', reworkInvoice: { ...inv, legsRecorded: { agent: true, fee: true }, awaitingConfirmation: true } }, true);
  assert.equal(confirming.late, false);
  assert.equal(reworkStatusText(confirming), REWORK_COPY.confirming);
  assert.match(REWORK_COPY.late, /not mined in time/);
  const a = src('../components/JobActions.jsx');
  assert.match(a, /<p className="text-gray-400 text-xs">\{reworkStatusText\(rework\)\}<\/p>/);
  assert.match(a, /\{rework\?\.late && \(/);
});

// ── M5: a withdrawn dispute ──────────────────────────────────────────────────────────────────
test('M5: a withdrawn dispute reads "Dispute withdrawn" in a neutral tone; a rejected one stays "Rejected"', () => {
  assert.deepEqual(stepperTerminal('resolved_rejected', 'withdrawn'), { label: 'Dispute withdrawn', tone: 'neutral' });
  assert.deepEqual(stepperTerminal('resolved_rejected', 'rejected'), { label: 'Rejected', tone: 'error' });
  assert.deepEqual(stepperTerminal('resolved_rejected', undefined), { label: 'Dispute closed', tone: 'neutral' });
  assert.deepEqual(stepperTerminal('disputed'), { label: 'Disputed', tone: 'error' });
  assert.deepEqual(stepperTerminal('failed'), { label: 'Payment failed', tone: 'error' });
  assert.deepEqual(stepperTerminal('cancelled'), { label: 'Cancelled', tone: 'error' });
  assert.equal(stepperTerminal('in_progress'), null);
  const st = src('../components/JobStepper.jsx');
  assert.match(st, /export default function JobStepper\(\{ status, hasPayment = false, disputeAction \}\)/);
  assert.match(st, /const terminal = stepperTerminal\(status, disputeAction\);/);
  const page = src('../pages/JobDetailPage.jsx');
  assert.match(page, /<JobStepper status=\{shownStatus\(job\)\} hasPayment=\{!!job\.payment\?\.txid\} disputeAction=\{disputeAction\} \/>/);
  assert.match(src('../hooks/useJobSession.js'), /const disputeAction = dispute\?\.action \?\? null;\n\s*const handleDisputeLoaded = useCallback\(\(d\) => setDispute\(d \?\? null\), \[\]\);/);
  assert.match(page, /<DisputeTimeline jobId=\{id\} job=\{job\} onLoaded=\{handleDisputeLoaded\} version=\{acted\} \/>/);
  const tl = src('../components/DisputeTimeline.jsx');
  assert.match(tl, /withdrawn: \{ icon: [A-Za-z]+, color: '[^']+', label: 'Dispute Withdrawn' \}/);
  assert.match(tl, /onLoaded\?\.\(data\.dispute\)/);
});
