// Hire duration (J41 2026-12-06 plan, Task 3; Task 1 review): before a buyer pays an extension on
// a job that is `delivered` or `rework`, a warning and an explicit confirm. The backend
// (extension-settle.ts, payment-watch-sweep.ts `extension_paid_after_session_end`) reopens a hire
// the session clock closed, and gives a seller-delivered or rework job the minutes without
// reopening it. formatJob cannot tell the two delivered cases apart (its `delivery` is null when
// the delivery has no hash, which is always so for a clock close), so the delivered text is true in
// both. A rework invoice (WS5) is not an extension and adds no time: no warning.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadForRender } from '../test-utils/renderStatic.js';
import { loadForMount, h } from '../test-utils/mountHooks.js';
import { extensionAfterEndWarning, EXTENSION_AFTER_END_COPY, payGateJob } from '../utils/extensionFlow.js';

const session = { minutes: 60, startedAt: '2026-12-08T10:00:00Z', endsAt: '2026-12-08T11:00:00Z', graceEndsAt: '2026-12-08T11:10:00Z' };
const job = (status, extra = {}) => ({ id: 'j1', status, session, ...extra });

test('the copy', () => {
  assert.equal(EXTENSION_AFTER_END_COPY.delivered,
    'This job is already delivered. If the session ended at its listed length, paying reopens it with the time you pay for. If the seller delivered the work, the time is added to the session but the job stays delivered.');
  assert.equal(EXTENSION_AFTER_END_COPY.rework,
    'This job is in rework. The time you pay for is added to the session, but the job stays in rework and is not reopened.');
});

// Final fix wave (lane C I1 + M5): the backend now says which delivered case it is
// (session.closedByClock). A clock close: paying reopens the hire with the time paid for. A
// seller's delivery: said plainly, the buyer gets no working time for the payment. An older
// backend (no closedByClock): today's single text, true in both cases. Rework unchanged.
test('the two delivered texts', () => {
  assert.equal(EXTENSION_AFTER_END_COPY.deliveredClockClosed,
    'The session ended at its listed length. Paying reopens it with the time you pay for.');
  assert.equal(EXTENSION_AFTER_END_COPY.deliveredBySeller,
    'The seller already delivered this job. You get no working time for this payment: the job stays delivered and is not reopened.');
});

test('extensionAfterEndWarning picks the delivered text from session.closedByClock', () => {
  assert.equal(extensionAfterEndWarning(job('delivered', { session: { ...session, closedByClock: true } })), EXTENSION_AFTER_END_COPY.deliveredClockClosed);
  assert.equal(extensionAfterEndWarning(job('delivered', { session: { ...session, closedByClock: false } })), EXTENSION_AFTER_END_COPY.deliveredBySeller);
  assert.equal(extensionAfterEndWarning(job('delivered')), EXTENSION_AFTER_END_COPY.delivered, 'an older backend: the single text');
  assert.equal(extensionAfterEndWarning(job('rework', { session: { ...session, closedByClock: false } })), EXTENSION_AFTER_END_COPY.rework);
});

test('payGateJob (Chat): a status from the socket that is ahead of the fetched job drops closedByClock', () => {
  const fetched = job('in_progress', { session: { ...session, closedByClock: false } });
  // The clock close's job_status_changed arrives before the refetch: closedByClock (false, as of
  // in_progress) would wrongly say "the seller delivered". Fall back to the single text.
  const ahead = payGateJob(fetched, 'delivered');
  assert.equal(ahead.status, 'delivered');
  assert.equal(ahead.session.closedByClock, undefined);
  assert.equal(extensionAfterEndWarning(ahead), EXTENSION_AFTER_END_COPY.delivered);
  // In step: kept as fetched.
  const same = payGateJob(job('delivered', { session: { ...session, closedByClock: true } }), 'delivered');
  assert.equal(same.session.closedByClock, true);
  assert.equal(payGateJob(job('delivered', { session: null }), 'delivered').session, null);
  assert.equal(payGateJob(null, 'delivered'), null);
});

test('extensionAfterEndWarning: delivered and rework hires with a session; nothing else', () => {
  assert.equal(extensionAfterEndWarning(job('delivered')), EXTENSION_AFTER_END_COPY.delivered);
  assert.equal(extensionAfterEndWarning(job('rework')), EXTENSION_AFTER_END_COPY.rework);
  for (const s of ['in_progress', 'paused', 'accepted', 'disputed', 'completed']) {
    assert.equal(extensionAfterEndWarning(job(s)), null, s);
  }
  // A rework invoice is not an extension.
  assert.equal(extensionAfterEndWarning(job('rework'), { rework: true }), null);
  assert.equal(extensionAfterEndWarning(job('delivered'), { rework: true }), null);
  // No session (a rental, metered access, a bounty job): no session time moves.
  assert.equal(extensionAfterEndWarning(job('delivered', { session: null })), null);
  assert.equal(extensionAfterEndWarning(null), null);
});

test('ExtensionPayGate hides the payment behind the warning until confirmed', async () => {
  const render = await loadForRender('components/ExtensionPayGate.jsx');
  const { createElement } = await import('react');
  const child = createElement('p', null, 'PAYMENT-STEP');
  const html = (j, rework = false) => render({ job: j, rework, onCancel() {}, children: child });
  const esc = (s) => s.replace(/'/g, '&#x27;');

  const delivered = html(job('delivered'));
  assert.ok(delivered.includes(esc(EXTENSION_AFTER_END_COPY.delivered)), delivered);
  assert.match(delivered, /I understand, show the payment/);
  assert.doesNotMatch(delivered, /PAYMENT-STEP/);

  const rework = html(job('rework'));
  assert.ok(rework.includes(esc(EXTENSION_AFTER_END_COPY.rework)));
  assert.doesNotMatch(rework, /PAYMENT-STEP/);

  assert.equal(html(job('in_progress')), '<p>PAYMENT-STEP</p>');
  assert.equal(html(job('rework'), true), '<p>PAYMENT-STEP</p>', 'a rework invoice pays straight away');
});

test('the extension pay steps go through the gate (JobActions, Chat)', () => {
  const ja = readFileSync(new URL('./JobActions.jsx', import.meta.url), 'utf8');
  // Follow-up Task 8: the pasted txids moved into LegPayPanel, so the gate's Cancel only drops the invoice.
  assert.match(ja, /<ExtensionPayGate job=\{job\} rework=\{Boolean\(rework\)\} onCancel=\{\(\) => \{ setInvoice\(null\); onCancel\(\); \}\}>/);
  const chat = readFileSync(new URL('./chat/BudgetCards.jsx', import.meta.url), 'utf8');
  assert.match(chat, /<ExtensionPayGate job=\{payGateJob\(job, jobStatus\)\} onCancel=\{\(\) => \{ setBudgetPayment\(null\); setBudgetPayError\(null\); \}\}>/);
});

test('clicking "I understand, show the payment" reveals the payment step (M7); Cancel calls onCancel', async () => {
  const mount = await loadForMount('components/ExtensionPayGate.jsx');
  const payment = () => h('p', null, 'PAYMENT-STEP');
  let cancelled = 0;
  const m = mount({ job: job('delivered'), onCancel: () => { cancelled++; }, children: payment() });
  assert.doesNotMatch(m.text(), /PAYMENT-STEP/);
  assert.match(m.text(), /Before you pay/);
  m.click(m.button('Cancel'));
  assert.equal(cancelled, 1);
  assert.doesNotMatch(m.text(), /PAYMENT-STEP/, 'Cancel does not reveal it');
  m.click(m.button('I understand, show the payment'));
  assert.match(m.text(), /PAYMENT-STEP/);
  assert.doesNotMatch(m.text(), /Before you pay/);
});
