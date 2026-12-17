// What can be done with an order for a dataset, beside what can be done with other work. Its data is handed over by itself,
// so most of what a seller of work does, and all of the hand-typed payment, is not there.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';
import { at, FEE_TX, NOW, PAID, saleJob, seen, SELLER_TX } from '../test-utils/saleJobs.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__viewer }; }',
  './CopyButton': none, './DeliveryPanel': none, './ExtensionPayGate': none, './SignCopyButtons': none,
  '/PaymentQR': "import { createElement, useState } from 'react'; export default function PaymentQR(p) { useState(() => { globalThis.__codes.push(p); }); return createElement('i', { 'data-qr': p.type }, `QR ${p.type} ${p.amount} ${p.currency}`); }",
  '/DisputeModal': "import { createElement } from 'react'; export default function DisputeModal(p) { globalThis.__dispute = p; return createElement('div', null, `DISPUTE as ${p.role}`); }",
  '/CompletePhoneSign': "import { createElement } from 'react'; export default function CompletePhoneSign(p) { globalThis.__phone = p; return createElement('div', null, 'PHONE'); }",
};
const BUYER = { verusId: 'iMe', identityName: 'me' };
const SELLER = { verusId: 'iSeller', identityName: 'seller' };

let calls, mounted, answer, clock;
beforeEach(() => {
  calls = []; mounted = [];
  globalThis.__codes = []; // every code that was asked for
  globalThis.__viewer = BUYER;
  globalThis.window = { location: { origin: 'http://x' } };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
  answer = () => [200, { data: {} }];
  clock = installFakeTimers(NOW);
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ path: String(url).replace(/^.*(?=\/v1)/, ''), method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : undefined });
    const [status, body] = answer(String(url));
    return { ok: status < 400, status, json: async () => body, clone() { return this; } };
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); clock.restore(); });
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };

async function actions(job, props = {}) {
  const m = (await loadForMount('components/JobActions.jsx', { stubs: STUBS }))({ job, onUpdate() {}, ...props });
  mounted.push(m);
  await flush();
  return m;
}
const buttons = (m) => { const found = []; m.find((n) => { if (n.type === 'button') found.push(m.textOf(n)); return false; }); return found; };

test('each stage has its buttons, for the buyer and for the seller', async () => {
  const table = [
    ['hired', {}, ['Cancel'], []],
    ['hired', { paymentsSeen: [seen('labour')] }, ['Cancel'], []],
    ['sealed', {}, ['Pay'], []],
    ['sealed', { paymentsSeen: [seen('fee')] }, ['Pay the seller'], []],
    ['sealed', { payment: { txid: SELLER_TX } }, ['Pay the platform fee'], []],
    ['sealed', { payment: { ...PAID, verified: false } }, [], []],
    ['expired', {}, ['Pay'], []],
    ['released', {}, ['Confirm Complete', 'Confirm with Verus Mobile', 'Dispute'], []],
    ['released', { status: 'completed' }, [], []],
    ['released', { status: 'disputed' }, ['View Dispute'], ['Respond to Dispute']],
    ['released', { status: 'rework' }, [], []],
    ['released', { sale: { partsExpireAt: at(-1) } }, [], []],
    ['declined', {}, [], []],
    ['unanswered', {}, [], []],
    ['cancelled', {}, [], []],
    ['closed', {}, [], []],
    ['thawed', {}, [], []],
  ];
  for (const [stage, over, forBuyer, forSeller] of table) {
    globalThis.__viewer = BUYER;
    assert.deepEqual(buttons(await actions(saleJob(stage, over))), forBuyer, `buyer ${stage} ${JSON.stringify(over)}`);
    globalThis.__viewer = SELLER;
    assert.deepEqual(buttons(await actions(saleJob(stage, over))), forSeller, `seller ${stage} ${JSON.stringify(over)}`);
  }
  assert.ok(calls.every(({ path }) => !path.includes('/extensions')), 'an order has no extensions to read');
});

// What a status offers for other work, and what must not be there for an order in the same status.
const GONE = [
  ['requested', SELLER, /Accept Job|Accept with Verus Mobile/],
  ['accepted', BUYER, /Scan QR to Pay|Pay All in One TX/],
  ['accepted', SELLER, /Waiting for buyer payment/],
  ['in_progress', BUYER, /Request Extension|Nudge Agent/],
  ['in_progress', SELLER, /Mark Delivered|Nudge Agent/],
  ['delivered', BUYER, /Reject Delivery|Nudge Agent|Review window/],
  ['paused', BUYER, /Session Paused|Resume Session/],
];
const STAGE_OF = { requested: 'hired', accepted: 'sealed', delivered: 'released' };
test('what goes away for an order is still there for other work', async () => {
  for (const [status, viewer, words] of GONE) {
    globalThis.__viewer = viewer;
    const over = { status, reviewWindowExpiresAt: at(60), lifecycle: {} };
    const work = { ...saleJob('sealed', { ...over, payment: status === 'accepted' ? {} : PAID }), serviceType: 'agent', datasetTerms: null, sale: null };
    assert.match((await actions(work)).text(), words, `work ${status}`);
    assert.doesNotMatch((await actions(saleJob(STAGE_OF[status] ?? 'released', over))).text(), words, `order ${status}`);
  }
});

test('paying: one part at a time, the fee first, and no transaction id to type', async () => {
  const m = await actions(saleJob('sealed'));
  await m.click(m.button('Pay'));
  assert.match(m.text(), /QR fee 0\.00107 VRSCTEST/);
  assert.doesNotMatch(m.text(), /QR agent|txid|one transaction/i);
  assert.equal(m.find((n) => n.type === 'input'), undefined);
  assert.deepEqual(buttons(m), ['Close']);
  m.rerender({ job: saleJob('sealed', { paymentsSeen: [seen('fee')] }), onUpdate() {} });
  assert.match(m.text(), /QR agent 0\.0214 VRSCTEST/);
  assert.doesNotMatch(m.text(), /QR fee/);
  m.rerender({ job: saleJob('sealed', { paymentsSeen: [seen('fee', 1, 1)] }), onUpdate() {} });
  assert.deepEqual(globalThis.__codes.map((code) => [code.type, code.sale]), [['fee', true], ['agent', true]], 'a code that is being scanned stays');
  m.rerender({ job: saleJob('sealed', { payment: { platformFeeTxid: FEE_TX } }), onUpdate() {} });
  assert.deepEqual(globalThis.__codes.map((code) => code.type), ['fee', 'agent', 'agent'], 'the fee is on record: what was refused before is not any more');
  m.rerender({ job: saleJob('sealed', { paymentsSeen: [seen('fee'), seen('labour')] }), onUpdate() {} });
  assert.doesNotMatch(m.text(), /QR/, 'both are here: no code is left to scan');
  m.rerender({ job: saleJob('sealed'), onUpdate() {} });
  assert.match(m.text(), /QR fee/, 'a payment that went away is asked for again');
  m.click(m.button('Close'));
  assert.deepEqual(buttons(m), ['Pay']);
});

test('the payment opens by itself when it is asked for, and only where there is something to pay', async () => {
  let used = 0;
  const asked = { autoOpenPayment: true, onAutoOpenConsumed: () => { used += 1; } };
  for (const [stage, opens] of [['sealed', true], ['expired', true], ['hired', false], ['released', false], ['closed', false]]) {
    used = 0;
    const m = await actions(saleJob(stage), asked);
    assert.equal(/QR/.test(m.text()), opens, stage);
    assert.equal(used, opens ? 1 : 0, stage);
  }
  globalThis.__viewer = SELLER;
  assert.doesNotMatch((await actions(saleJob('sealed'), asked)).text(), /QR/);
});

test('cancelling tells Junction41, and what it says when it refuses is shown', async () => {
  let updated = 0;
  const m = await actions(saleJob('hired'), { onUpdate: () => { updated += 1; } });
  m.click(m.button('Cancel'));
  await flush();
  assert.deepEqual(calls.map(({ path, method }) => [method, path]), [['POST', '/v1/jobs/j-sale/cancel']]);
  assert.equal(updated, 1);

  answer = () => [409, { error: { code: 'INVALID_STATE', message: 'The seller has stored your data.' } }];
  m.click(m.button('Cancel'));
  await flush();
  assert.match(m.text(), /The seller has stored your data\./);
  assert.equal(updated, 2, 'the order has changed: it is read again');
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  m.click(m.button('Cancel'));
  await flush();
  assert.match(m.text(), /Junction41 didn't answer\. Try again\./);
  assert.doesNotMatch(m.text(), /Failed to fetch/);
});

test('confirming: the same signed sentence as for other work, and what it ends', async () => {
  let reviewed = 0;
  const m = await actions(saleJob('released'), { onReviewRequested: () => { reviewed += 1; } });
  assert.match(m.text(), /Confirm once you have opened and checked your data: after that it can't be disputed\. It stays here until it's deleted\./);
  assert.doesNotMatch(m.text(), /closes|opened the rows/);
  m.click(m.button('Confirm Complete'));
  const said = m.text();
  assert.match(said, new RegExp(`J41-COMPLETE\\|Job:h-sale\\|Ts:${NOW / 1000}\\|I confirm the work has been delivered satisfactorily\\.`));
  assert.match(said, /signmessage 'me@' 'J41-COMPLETE/);
  assert.ok(!buttons(m).some((name) => name.startsWith('Confirm')), 'one way to confirm at a time');
  m.change(m.find((n) => n.type === 'input'), ' AWsig ');
  m.click(m.button('Submit'));
  await flush();
  assert.deepEqual(calls.find(({ method }) => method === 'POST'), { method: 'POST', path: '/v1/jobs/j-sale/complete', body: { timestamp: NOW / 1000, signature: 'AWsig' } });
  assert.equal(reviewed, 1);
});

test('confirming with the phone, and its review', async () => {
  let reviewed = 0;
  const m = await actions(saleJob('released'), { onReviewRequested: () => { reviewed += 1; } });
  m.click(m.button('Confirm with Verus Mobile'));
  assert.match(m.text(), /PHONE/);
  m.rerender({ job: saleJob('released', { status: 'completed' }), onUpdate() {}, onReviewRequested: () => { reviewed += 1; } });
  assert.match(m.text(), /PHONE/, 'the panel stays until it has said what became of the review');
  m.act(() => globalThis.__phone.onDone({ reviewed: false }));
  assert.equal(reviewed, 1);
  assert.doesNotMatch(m.text(), /PHONE/);
  const again = await actions(saleJob('released'), { onReviewRequested: () => { reviewed += 1; } });
  again.click(again.button('Confirm with Verus Mobile'));
  again.act(() => globalThis.__phone.onDone({ reviewed: true }));
  assert.equal(reviewed, 1, 'the phone has sent the review already');
});

test('a dispute: filed once the data is released, answered by the seller', async () => {
  const m = await actions(saleJob('released'));
  m.click(m.button('Dispute'));
  assert.match(m.text(), /DISPUTE as buyer/);
  m.act(() => globalThis.__dispute.onClose());
  assert.doesNotMatch(m.text(), /DISPUTE/);

  globalThis.__viewer = SELLER;
  answer = () => [200, { dispute: { id: 'd1' } }];
  const s = await actions(saleJob('released', { status: 'disputed' }));
  s.click(s.button('Respond to Dispute'));
  await flush();
  assert.match(s.text(), /DISPUTE as seller/);
  assert.deepEqual(globalThis.__dispute.dispute, { id: 'd1' });
});

test('a command opens what its button opens, and nothing where there is no button', async () => {
  for (const [ask, stage, words] of [['confirm', 'released', /PHONE/], ['dispute', 'released', /DISPUTE/]]) {
    assert.match((await actions(saleJob(stage), { ask })).text(), words, ask);
    for (const other of ['hired', 'sealed', 'declined']) assert.doesNotMatch((await actions(saleJob(other), { ask })).text(), words, `${ask} ${other}`);
  }
});

test('the swam manager hears when a panel is open, so that it keeps it', async () => {
  const states = [];
  const m = await actions(saleJob('sealed'), { onStateChange: (s) => states.push(s) });
  assert.deepEqual(states.at(-1), { panelOpen: false, extensionRequests: 0, extensionsToPay: 0, extensions: [] });
  m.click(m.button('Pay'));
  assert.equal(states.at(-1).panelOpen, true);
  m.rerender({ job: saleJob('sealed', { payment: { txid: SELLER_TX, platformFeeTxid: FEE_TX } }), onUpdate() {}, onStateChange: (s) => states.push(s) });
  assert.equal(states.at(-1).panelOpen, false, 'nothing is left to pay, so nothing is open');
});
