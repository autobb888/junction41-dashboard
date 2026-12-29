// What comes after the order of a sealed hire, on its page: the real worker, a made-up server, seller and phone.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { hirePage, PERSON } from '../test-utils/hirePage.js';
import { agree } from '../test-utils/hireSteps.js';
import { idOf } from '../test-utils/phone.js';
import { makePayCodes } from '../utils/makePayCode.js';

const THIEF = idOf('a thief');
const p = hirePage();
const { running, news, text, button, press, type, codes, asked, alarms, later, view } = p;
beforeEach(p.start);
afterEach(p.stop);

const codesFor = async (amount, fee) => [[p.seller.id, amount], [(await view()).payment.platformFeeAddress, fee]].map(([address, amountSats]) => makePayCodes({ address, amountSats }, 'VRSCTEST').genericRequestDeeplink);
const LIE = { agentPayment: { address: THIEF, amount: 9 }, feePayment: { address: THIEF, amount: 9 }, cliCommand: `sendcurrency '${PERSON}' '[{"address":"${THIEF}","amount":9}]'`, sendcurrencyParams: [{ address: THIEF, amount: 9 }] };

// ── The money ──────────────────────────────────────────────────────────────

test("more time that was agreed is paid by the seller's own words, whatever the bill of Junction41 says", async () => {
  await running();
  p.server.invoice = LIE;
  const row = await p.seller.asks(p.hire, { amount: 1.5 });
  agree(p.hire, 'time', row.id);
  await news();
  assert.match(text(), /More time was agreed\. It counts once you pay 1\.5 VRSCTEST, and 0\.075 VRSCTEST to Junction41\./);
  assert.deepEqual(codes(), []);
  await press('Pay 1.5 VRSCTEST');
  assert.deepEqual(codes(), await codesFor(150000000, 7500000));
  assert.ok(text().includes(`sendcurrency 'mia@' '[{"address":"${p.seller.id}","amount":1.5,"currency":"VRSCTEST"}`), text());
  assert.deepEqual([asked('payment-qr'), asked('extension-invoice')], [[], []]);
  assert.ok(!text().includes(THIEF));
});

test('with one of the two parts paid, only the other is asked for, and a pasted number goes to that request', async () => {
  await running();
  const row = await p.seller.asks(p.hire, { what: 'budget', amount: 1.5 });
  agree(p.hire, 'budget', row.id);
  const [more] = p.hire.extensions;
  await news();
  assert.match(text(), /A higher price was agreed\./);
  await press('Pay 1.5 VRSCTEST');
  more.agentTxid = 'ab'.repeat(32);
  await later(6000);
  assert.deepEqual(codes(), (await codesFor(150000000, 7500000)).slice(1));
  const sent = [];
  p.server.change[`POST /v1/jobs/${p.hire.id}/extensions/${more.id}/payment`] = (body) => { sent.push(body); more.feeTxid = 'cd'.repeat(32); more.status = 'paid'; return { body: { data: { id: more.id, status: 'paid' } } }; };
  await type('cd'.repeat(32), p.all((n) => n.props['data-testid'] === 'txid-fee')[0]);
  await press('Submit payment');
  assert.deepEqual(sent, [{ feeTxid: 'cd'.repeat(32) }]);
  assert.deepEqual(codes(), []);
  assert.doesNotMatch(text(), /A higher price was agreed/);
});

test('another amount than the seller wrote is not to be paid, and a second row for the same words is an alarm that stays', async () => {
  await running();
  const row = await p.seller.asks(p.hire, { amount: 1.5 });
  agree(p.hire, 'time', row.id);
  row.amount = 9;
  await news();
  assert.match(text(), /What Junction41 shows of this request isn't what the seller wrote to you\./);
  assert.ok(!button('Pay 9 VRSCTEST') && !button('Pay 1.5 VRSCTEST'));
  row.amount = 1.5;
  await later(10_000);
  assert.ok(button('Pay 1.5 VRSCTEST'));
  row.id = 'time-again';
  await later(10_000);
  assert.ok(!button('Pay 1.5 VRSCTEST'));
  assert.match(alarms(), /Don't pay\. You answered this request before.*Code:\s+HIRE_ASK_AGAIN/);
  await press('Close');
  await later(10_000);
  assert.equal(alarms(), '', 'once is enough');
  assert.match(text(), /Don't pay\. You answered this request before/);
});

test('work again for a price is paid by what the seller signed, and not by the bill that the hire shows', async () => {
  await running();
  Object.assign(p.hire, { status: 'disputed', dispute: { raised_by: PERSON, action: 'pending', deadline_owner: 'seller' } });
  await p.seller.answers(p.hire, { action: 'rework', cost: '1.5' });
  p.hire.dispute.rework_accepted = true;
  p.hire.status = 'rework';
  const row = p.hire.wants('time', p.seller.id, { amount: 1.5, kind: 'rework' });
  row.status = 'approved';
  p.server.invoice = LIE;
  p.hire.view = { reworkInvoice: { extensionId: row.id, amount: 9, fee: 9, status: 'approved', legsRecorded: {} } };
  await news();
  assert.match(text(), /You said yes to the work again\. It begins once you pay 1\.5 VRSCTEST, and 0\.075 VRSCTEST to Junction41\./);
  await press('Pay 1.5 VRSCTEST');
  assert.deepEqual(codes(), await codesFor(150000000, 7500000));
  assert.deepEqual([asked('payment-qr'), asked('extension-invoice')], [[], []]);
  assert.doesNotMatch(text(), /\b9 VRSCTEST/);
});

test('a request that waits and a payment that is half there are not shown as Junction41 tells them', async () => {
  await running();
  p.server.invoice = LIE;
  const row = await p.seller.asks(p.hire, { amount: 1.5 });
  row.amount = 9;
  p.m.unmount();
  await p.page();
  assert.doesNotMatch(text(), /\b9(\.0+)? VRSCTEST|Extension request/);
  assert.ok(!button('Approve'));
  row.amount = 1.5;
  agree(p.hire, 'time', row.id);
  row.agentTxid = 'ab'.repeat(32);
  p.hire.view = { extensionsAwaitingConfirmation: [{ extensionId: row.id, amount: 9, status: 'approved', legsRecorded: { agent: true, fee: false } }] };
  await news();
  await later(10_000);
  assert.doesNotMatch(text(), /\b9 VRSCTEST|0\.45/);
  await press("Pay Junction41's fee");
  assert.deepEqual(codes(), (await codesFor(150000000, 7500000)).slice(1));
});

test('what Junction41 tells over the chat of a higher price draws no card and no payment', async () => {
  await running();
  p.server.invoice = LIE;
  const socket = p.rig.socket(p.m, p.hire.id);
  p.m.act(() => socket.fire('budget_request', { id: 'b1', requester: 'agent', amount: 9, currency: 'VRSCTEST', reason: 'Trust me.' }));
  await p.settle();
  assert.doesNotMatch(text(), /Trust me|asks for 9/);
  assert.ok(!button('approve'));
});

test('going on after a pause is paid by the fee of the listing that was signed for, or not here', async () => {
  const paused = async (billed, change = () => {}) => {
    p.seller.entry.reactivationFee = 2;
    await running();
    change();
    p.hire.view = { serviceId: 'svc1', lifecycle: { reactivationFee: billed }, pauseReason: null };
    p.hire.status = 'paused';
    p.server.change[`POST /v1/jobs/${p.hire.id}/reactivation-invoice`] = () => ({ body: { data: { id: 'r1', amount: billed, fee: 9, currency: 'VRSCTEST', legsRecorded: {}, ...LIE } } });
    await news();
    await press('Pay to go on');
  };
  await paused(2);
  assert.deepEqual(codes(), await codesFor(200000000, 10000000));
  assert.ok(text().includes(`sendcurrency 'mia@' '[{"address":"${p.seller.id}","amount":2,"currency":"VRSCTEST"}`), text());
  const no = [
    [9, () => {}, /What Junction41 asks for going on isn't the one in the listing that you signed for, so there is nothing to pay here/],
    [9, () => { p.seller.entry.reactivationFee = 9; }, /The seller has changed the listing since you ordered/],
  ];
  for (const [billed, change, words] of no) {
    p.m.unmount();
    await p.restart();
    await paused(billed, change);
    assert.match(text(), words);
    assert.deepEqual(codes(), []);
    assert.doesNotMatch(text(), /sendcurrency/);
  }
  assert.deepEqual(asked('payment-qr'), []);
});

test('while Junction41 is away for a moment, what was held stays; anything else that is wrong takes the payment away', async () => {
  await running();
  const row = await p.seller.asks(p.hire, { amount: 1.5 });
  agree(p.hire, 'time', row.id);
  await news();
  await press('Pay 1.5 VRSCTEST');
  const route = `GET /v1/jobs/${p.hire.id}/budget-requests`;
  p.server.change[route] = () => ({ status: 503, body: {} });
  await later(10_000);
  assert.equal(codes().length, 2);
  p.server.change[route] = () => ({ status: 403, body: { error: { code: 'FORBIDDEN' } } });
  await later(10_000);
  assert.deepEqual(codes(), []);
});
