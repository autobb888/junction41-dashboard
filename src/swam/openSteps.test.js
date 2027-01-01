// What comes after the order of a sealed hire, on its page: the real worker, a made-up server, seller and phone.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { hirePage, PERSON } from '../test-utils/hirePage.js';
import { agree } from '../test-utils/hireSteps.js';
import { holds } from '../test-utils/holds.js';
import { tinyIdb } from '../test-utils/tinyIdb.js';
import { idOf } from '../test-utils/phone.js';
import { makePayCodes } from '../utils/makePayCode.js';

const THIEF = idOf('a thief');
const needs = () => globalThis.__swam.projects.find((one) => one.id === p.hire.id).needs?.label ?? null;
const p = hirePage();
const { running, news, text, button, press, type, field, codes, asked, alarms, later, view } = p;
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

test('a payment for more time that waits for its first block: its code is gone with the news of it, and nothing asks for it again', async () => {
  await running();
  const row = await p.seller.asks(p.hire, { amount: 1.5 });
  agree(p.hire, 'time', row.id);
  await news();
  await press('Pay 1.5 VRSCTEST');
  const seen = (...sides) => { p.hire.view = { paymentsSeen: sides.map((side, i) => ({ txid: String(i + 1).repeat(64), leg: `ext:${row.id}`, side, confirmations: 0, required: 1 })) }; return news(); };
  await seen('labour');
  assert.deepEqual(codes(), (await codesFor(150000000, 7500000)).slice(1));
  assert.match(text(), /We see your payment\. It waits for its first block\./);
  assert.doesNotMatch(text(), /sendcurrency/);
  await press('Close');
  assert.match(text(), /We see your payment\. It counts once you have paid 0\.075 VRSCTEST to Junction41 too\./);
  assert.ok(button("Pay Junction41's fee") && !button('Pay 1.5 VRSCTEST'));
  await press("Pay Junction41's fee");
  await seen('labour', 'fee');
  assert.deepEqual(codes(), []);
  assert.match(text(), /There is nothing left to pay\./);
  await press('Close');
  assert.match(text(), /Both payments are on their way\. This goes on by itself once they are confirmed\. Don't send them again\./);
});

test('a part that the hire has on record already, and the list of the requests not yet, is not asked for again', async () => {
  await running();
  const row = await p.seller.asks(p.hire, { amount: 1.5 });
  agree(p.hire, 'time', row.id);
  await news();
  const has = (agent, fee) => { p.hire.view = { extensionsAwaitingConfirmation: [{ extensionId: row.id, amount: 1.5, status: 'approved', legsRecorded: { agent, fee } }] }; return news(); };
  await has(true, false);
  assert.ok(button("Pay Junction41's fee") && !button('Pay 1.5 VRSCTEST'));
  await has(true, true);
  assert.match(text(), /Both payments are on their way\./);
  assert.ok(!button("Pay Junction41's fee"));
});

test('a payment for more time that fits another order too: the sealed steps don\'t call it on its way, and say what paying the fee means', async () => {
  await running();
  const row = await p.seller.asks(p.hire, { amount: 1.5 });
  agree(p.hire, 'time', row.id);
  const sees = (...sides) => { p.hire.view = { paymentsSeen: sides.map((side, i) => ({ txid: String(i + 1).repeat(64), leg: `ext:${row.id}`, side, confirmations: 0, required: 1 })), paymentAmbiguities: [{ txid: '1'.repeat(64), legs: ['hire:j0', `ext:${row.id}`], reason: 'ambiguous', message: 'Two of your orders cost that.' }] }; return news(); };
  await sees('labour');
  assert.ok(button("This was the one I meant: pay Junction41's fee"));
  assert.doesNotMatch(text(), /We see your payment/);
  await sees('labour', 'fee');
  assert.match(text(), /We see a payment that fits more than one of your orders, so it waits\./);
  assert.doesNotMatch(text(), /on their way|nothing left to pay/);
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
  await press('Close');
  p.hire.view.reworkInvoice.legsRecorded = { agent: true, fee: false };
  await news();
  assert.match(text(), /We see your payment\. The work begins once you have paid 0\.075 VRSCTEST to Junction41 too\./, 'the hire knows it before the list of the requests');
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
  assert.equal(needs(), null);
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

// ── What the phone signs ───────────────────────────────────────────────────

const WHY = 'The marmalade is missing.';
const GO = 'Go on with your phone';
/** The link that the page shows for the phone, or nothing. */
const link = () => p.all((n) => n.type === 'a' && String(n.props.href).startsWith('verus://1/'))[0]?.props.href;
/** The phone approves what the page shows, and the page sees it. */
async function approve() {
  assert.deepEqual(codes(), [link()]);
  await p.server.phoneSigns('a buyer');
  await later(3000);
  assert.equal(link(), undefined, text());
}

const reviewWindow = () => p.all((n) => n.props.role === 'dialog').some((n) => /review|rate/i.test(p.m.textOf(n)));

test('the work is accepted on the phone without stars: no window asks for them again, and the button for a review stands there', async () => {
  await running();
  assert.ok(!button('Accept the work'));
  await p.seller.delivers(p.hire, 'Here it is.');
  p.m.act(() => p.rig.socket(p.m, p.hire.id).fire('job_status_changed', { status: 'delivered' }));
  await p.settle();
  assert.ok(!reviewWindow(), 'the review comes with the yes, or after it');
  assert.ok(!button('Confirm Complete') && !button('Confirm with Verus Mobile') && !button('Dispute'));
  assert.match(text(), /Work delivered\. What you can do now stands above\./);
  assert.doesNotMatch(text(), /The review opens on this page/);
  assert.ok(!button('Leave a review'), 'on its own it would be a second scan');
  assert.doesNotMatch(text(), /Confirm completion/);
  await press('Accept the work');
  assert.match(text(), /You can't take your yes back\..*Leave them empty to accept without one/);
  assert.equal(link(), undefined);
  assert.ok(stars().every((n) => n.props['aria-pressed'] === false), 'no stars are chosen for them');
  await press(GO);
  assert.match(text(), /Beside the text to sign, your phone shows this:.*You accept the work\..*You can't take this back\./);
  assert.doesNotMatch(text(), /your review|stars/i);
  assert.ok(!button('Accept the work') && !button('Reject Delivery'), 'one thing at a time');
  await approve();
  assert.equal(p.hire.status, 'completed');
  await news();
  assert.ok(!reviewWindow(), text());
  await press('Leave a review');
  assert.deepEqual([reviewWindow(), pressed()], [true, 0]);
});

test('a hire that ended by its time, without a yes, opens the window for its review by itself, as ever', async () => {
  await running();
  await p.seller.delivers(p.hire, 'Here it is.');
  await news();
  p.hire.status = 'completed';
  await later(6000);
  assert.ok(reviewWindow(), text());
});

const stars = () => p.all((n) => n.type === 'button' && /^\d stars?$/.test(n.props['aria-label'] ?? ''));
const star = async (n) => { p.m.click(stars()[n - 1]); await p.settle(); };
/** How many stars are chosen on the page. */
const pressed = () => stars().findIndex((n) => n.props['aria-pressed']) + 1;
const MINE = 'Your words. Everybody can read them.';
const written = () => p.all((n) => n.props.id === 'review-message')[0]?.props.value;
const drafts = () => Object.keys(sessionStorage).filter((name) => name.startsWith('review-draft'));
/** The yes to the work with this review, approved on the phone. */
async function reviewed(rating, words) {
  await p.seller.delivers(p.hire, 'Here it is.');
  await news();
  await press('Accept the work');
  await star(rating);
  if (words) await type(words, field(MINE));
  await press(GO);
  await p.server.phoneSigns('a buyer');
  await later(3000);
}

test('the work is accepted with its review in one scan: who reads the words stands there before it, and nobody is asked again', async () => {
  await running();
  await p.seller.delivers(p.hire, 'Here it is.');
  await news();
  await press('Accept the work');
  assert.ok(!field(MINE), 'words only with stars');
  await star(4);
  assert.deepEqual(stars().map((n) => n.props['aria-pressed']), [false, false, false, true, false]);
  assert.match(text(), /This hire is sealed\. The words of its review are not\./);
  await type('Good, and quick.', field(MINE));
  await press(GO);
  assert.match(text(), /You accept the work\..*Your review: 4 of 5 stars\. Everybody can read it\..*The words of your review:\s*Good, and quick\./);
  await p.server.phoneSigns('a buyer');
  // The chat tells the page of the yes while Junction41 still stores the review.
  const between = [];
  p.server.change['POST /v1/jobs/sealed-consent/confirm/'] = async () => {
    p.hire.status = 'completed';
    p.m.act(() => p.rig.socket(p.m, p.hire.id).fire('job_status_changed', { status: 'completed' }));
    await p.settle();
    between.push(p.hire.review, reviewWindow());
  };
  await later(3000);
  await p.settle();
  assert.deepEqual(between, [undefined, false]);
  assert.deepEqual([link(), p.hire.status, p.hire.review.rating, p.hire.review.message], [undefined, 'completed', 4, 'Good, and quick.']);
  assert.ok(!reviewWindow() && !button('Leave a review'), text());
  assert.deepEqual(p.rig.toasts, []);
});

test('a complaint that was not sent is never found among the words of the review, which everybody reads', async () => {
  await running();
  await p.seller.delivers(p.hire, 'Here it is.');
  await news();
  await press('Open a dispute');
  await type(WHY, field('What is wrong?'));
  await press('Cancel');
  await press('Accept the work');
  await star(1);
  assert.equal(field(MINE).props.value, '');
});

test('"Cancel" empties the stars and the words of the review, and keeps those of a complaint', async () => {
  await running();
  await p.seller.delivers(p.hire, 'Here it is.');
  await news();
  await press('Open a dispute');
  await type(WHY, field('What is wrong?'));
  await press('Cancel');
  await press('Accept the work');
  await star(5);
  await type('Good.', field(MINE));
  await press('Cancel');
  await press('Accept the work');
  assert.deepEqual([pressed(), field(MINE)], [0, undefined]);
  await star(3);
  assert.equal(field(MINE).props.value, '');
  await press('Cancel');
  await press('Open a dispute');
  assert.equal(field('What is wrong?').props.value, WHY);
});

test('Junction41 can\'t store the review at once: the page says that the work is accepted, asks again, and nothing has to be typed or signed twice', async () => {
  await running();
  p.server.review = { state: 'pending', code: 'RPC_UNAVAILABLE' };
  await reviewed(5, 'Good, and quick.');
  assert.match(text(), /The work is accepted\. Junction41 is still saving your review/);
  assert.deepEqual([link(), codes(), button('Cancel'), reviewWindow()], [undefined, [], undefined, false], 'there is nothing left to approve or to take back');
  p.server.review = null;
  await later(3000);
  await p.settle();
  assert.deepEqual([p.hire.review.message, reviewWindow(), p.rig.toasts, drafts()], ['Good, and quick.', false, [], []]);
  assert.doesNotMatch(text(), /still saving/);
});

test('the review was not saved: that is said, and the window for it opens with the stars and the words, also after a reload, until it is there', async () => {
  await running();
  p.server.review = { state: 'pending', code: 'RPC_UNAVAILABLE' };
  await reviewed(4, 'Good, and quick.');
  assert.ok(!reviewWindow());
  await later(62_000);
  assert.match(p.rig.toasts.flat().join(' '), /The work is accepted, but your review couldn't be saved\. Your stars and words are still here: sign them once more\./);
  assert.deepEqual([reviewWindow(), pressed(), written()], [true, 4, 'Good, and quick.']);
  p.m.unmount();
  p.rig.keepTabs(p.hire.id);
  await p.page();
  assert.deepEqual([reviewWindow(), pressed(), written()], [true, 4, 'Good, and quick.']);
  p.m.unmount();
  p.hire.review = { rating: 4, message: 'Good, and quick.', buyerVerusId: p.hire.buyer };
  await p.page();
  assert.deepEqual([reviewWindow(), drafts()], [false, []]);
});

test('the page is loaded again while the review is still being saved: the stars and the words are there', async () => {
  await running();
  p.server.review = { state: 'pending', code: 'RPC_UNAVAILABLE' };
  await reviewed(4, 'Good, and quick.');
  p.m.unmount();
  p.rig.keepTabs(p.hire.id);
  await p.page();
  assert.deepEqual([reviewWindow(), pressed(), written()], [true, 4, 'Good, and quick.']);
});

test('a review that can never be taken is not asked for again, and nothing of it is kept', async () => {
  for (const [code, said] of [['SELF_HIRE_BLOCKED', /The work is accepted\. Junction41 takes no review of this hire, so yours was not saved\./], ['RATING_ALREADY_SET', /There was a review of this hire already, so this one was not saved\./]]) {
    await running();
    p.server.review = { state: 'pending', code: 'RPC_UNAVAILABLE' };
    await reviewed(5, 'Good.');
    p.server.review = { state: 'refused', code };
    await later(3000);
    assert.match(p.rig.toasts.flat().join(' '), said);
    assert.deepEqual([p.hire.status, reviewWindow(), drafts()], ['completed', false, []]);
    await p.restart();
  }
});

test('a request with a review that comes to nothing gives the stars and the words back, also after a reload', async () => {
  await running();
  await p.seller.delivers(p.hire, 'Here it is.');
  await news();
  await press('Accept the work');
  await star(4);
  await type('Good, and quick.', field(MINE));
  await press(GO);
  p.m.unmount();
  await p.page();
  assert.match(text(), /The words of your review:\s*Good, and quick\./);
  await press('Cancel');
  assert.deepEqual([link(), pressed(), field(MINE).props.value], [undefined, 4, 'Good, and quick.']);
});

test('a hire that takes no review asks for none: within one brand, with one already, or not paid yet', async () => {
  for (const over of [{ withinBrand: true }, { payment: { verified: false } }]) {
    await running();
    await p.seller.delivers(p.hire, 'Here it is.');
    const { payment } = await p.view();
    globalThis.__swam.setJob({ ...await p.view(), ...over, payment: { ...payment, ...over.payment } });
    await p.settle();
    await press('Accept the work');
    assert.ok(link(), JSON.stringify(over));
    assert.deepEqual(stars(), []);
    await p.restart();
  }
  await running();
  p.hire.review = { rating: 3, message: '', buyerVerusId: p.hire.buyer };
  await p.seller.delivers(p.hire, 'Here it is.');
  p.m.act(() => p.rig.socket(p.m, p.hire.id).fire('job_status_changed', { status: 'delivered' }));
  await p.settle();
  await press('Accept the work');
  assert.ok(link(), text());
});

test('a hire that was paid from a private address takes stars alone, and says why', async () => {
  await running();
  await p.seller.delivers(p.hire, 'Here it is.');
  p.hire.view = { payment: { kind: 'shielded' } };
  await news();
  await press('Accept the work');
  await star(2);
  assert.match(text(), /Stars only: this hire is sealed, and words with its review would stay readable at Junction41\./);
  assert.ok(!field(MINE));
  await press(GO);
  assert.match(text(), /Your review: 2 of 5 stars\. The hire/);
});

test('a review whose words are too long for the code: the page says so, and the words are still there', async () => {
  await running();
  await p.seller.delivers(p.hire, 'Here it is.');
  await news();
  await press('Accept the work');
  await star(5);
  await type('x'.repeat(990), field(MINE));
  p.server.change['POST /v1/jobs/sealed-consent/challenge'] = () => ({ status: 400, body: { error: { code: 'REVIEW_TOO_LONG', message: 'x' } } });
  await press(GO);
  assert.match(text(), /too long to go with your yes in one code\. Shorten them, or accept without stars and write the review afterwards\./);
  assert.equal(field(MINE).props.value.length, 990);
});

test('a complaint: its words go sealed, the page shows them beside the code, and nothing of them is in a request or kept', async () => {
  await running();
  await press('Open a dispute');
  assert.equal(button(GO).props.disabled, true, 'without words there is nothing to go on with');
  await type(WHY, field('What is wrong?'));
  assert.match(text(), /The seller gets these words, sealed, as soon as you go on\. The dispute is open once your phone has approved it\./);
  await press(GO);
  assert.match(text(), /You open a dispute\..*It can't show your words, because they are locked\. This is what you wrote:\s*The marmalade is missing\./);
  assert.ok(!holds(p.server.asked, 'marmalade') && !holds(p.idb.all(), 'marmalade'));
  assert.equal(p.hire.status, 'in_progress');
  await approve();
  assert.equal(p.hire.status, 'disputed');
  await news();
  assert.ok(!button('View Dispute') && !button('Open a dispute'));
  assert.match(text(), /What was written is sealed\. This page shows it above\./);
  assert.doesNotMatch(text(), /The program that has the keys|can't be checked right now/);
  assert.deepEqual((await p.seller.hears(p.hire)).map((m) => m.text), [WHY]);

  await press('Take your dispute back');
  assert.match(text(), /If you take it back, this hire ends, nothing goes back to you, and you can't open another dispute\./);
  assert.equal(link(), undefined);
  await press(GO);
  await approve();
  assert.equal(p.hire.status, 'resolved_rejected');
});

test('the page was loaded again while the phone had it: the same request and its words are there, and it goes on', async () => {
  await running();
  await press('Open a dispute');
  await type(WHY, field('What is wrong?'));
  await press(GO);
  const was = link();
  p.m.unmount();
  await p.page();
  assert.equal(link(), was);
  assert.match(text(), /This is what you wrote:\s*The marmalade is missing\./);
  await approve();
  assert.equal(p.hire.status, 'disputed');
});

test('one from before a reload that is taken back is gone at once', async () => {
  await running();
  await press('Open a dispute');
  await type(WHY, field('What is wrong?'));
  await press(GO);
  p.m.unmount();
  await p.page();
  assert.ok(link());
  await press('Cancel');
  assert.equal(link(), undefined);
  assert.match(text(), /The request to your phone is taken back, so nothing was done\./);
  assert.ok(button('Open a dispute'));
});

test('a phone that did not answer, and a request that is taken back: nothing was done, and the words are still in the field', async () => {
  await running();
  await press('Open a dispute');
  await type(WHY, field('What is wrong?'));
  await press(GO);
  await press('Cancel');
  assert.equal(link(), undefined);
  assert.equal(field('What is wrong?').props.value, WHY);
  await press(GO);
  await later(600_000);
  assert.match(text(), /This request ran out before it was finished, so nothing came of it and nothing was paid, even if you approved it on your phone\./);
  assert.equal(field('What is wrong?').props.value, WHY);
  await p.server.phoneSigns('a buyer');
  await later(3000);
  assert.equal(p.hire.status, 'in_progress');
});

test('another request than this browser asked for is not shown, and is an alarm', async () => {
  await running();
  await press('Open a dispute');
  await type(WHY, field('What is wrong?'));
  p.server.change['POST /v1/jobs/sealed-consent/challenge'] = () => ({ body: { data: { challengeId: 'x', deeplink: 'verus://1/AAAA', about: { sellerName: null, buyerName: null, runBy: null, warning: null } } } });
  await press(GO);
  assert.deepEqual([link(), codes()], [undefined, []]);
  assert.match(alarms(), /Junction41 sent another request than this browser asked for.*SIGN_REQUEST_WRONG/);
});

test('what the seller asks for stands with their own words, a yes to it goes by the phone, and a no without', async () => {
  await running();
  const time = await p.seller.asks(p.hire, { amount: 1.5, text: 'It is longer.' });
  const price = await p.seller.asks(p.hire, { what: 'budget', amount: 2, text: 'It is harder.' });
  await news();
  assert.match(text(), /The seller asks for more time\. It costs 1\.5 VRSCTEST, and 0\.075 VRSCTEST to Junction41\.\s*It is longer\./);
  assert.match(text(), /The seller asks for a higher price: 2 VRSCTEST more, and 0\.1 VRSCTEST to Junction41\.\s*It is harder\./);
  const buttons = (name) => p.all((n) => n.type === 'button' && p.m.textOf(n).trim() === name);
  p.m.click(buttons('Say no')[0]);
  await p.settle();
  assert.equal(time.status, 'rejected');
  assert.doesNotMatch(text(), /asks for more time/);
  assert.equal(needs(), 'Answer a budget request');
  await press('Say yes');
  assert.match(text(), /You say yes to their request for more time or a bigger budget\..*Price: 2 VRSCTEST/);
  await approve();
  assert.equal(price.status, 'approved');
  assert.match(text(), /A higher price was agreed\. It counts once you pay 2 VRSCTEST/);
});

test('a request whose amount Junction41 changed can only be refused', async () => {
  await running();
  const row = await p.seller.asks(p.hire, { amount: 1.5 });
  row.amount = 9;
  await news();
  assert.match(text(), /What Junction41 shows of this request isn't what the seller wrote to you\. Don't agree to it\./);
  assert.ok(!button('Say yes') && button('Say no'));
});

test('more time is asked for here: words, an amount, the phone, and it waits for the seller', async () => {
  await running();
  await press('Ask for more time');
  await type('Two more pages.', field('What do you need the time for?'));
  assert.equal(button(GO).props.disabled, true);
  await type('1.5', field('What do you offer for it, in VRSCTEST?'));
  await press(GO);
  assert.match(text(), /You ask for more time\..*Price: 1\.5 VRSCTEST.*More time: 60 minutes.*This is what you wrote:\s*Two more pages\./);
  await approve();
  assert.match(text(), /You asked for more time, for 1\.5 VRSCTEST\. The seller hasn't answered yet\./);
  agree(p.hire, 'time', p.hire.extensions[0].id);
  await later(10_000);
  assert.match(text(), /More time was agreed\. It counts once you pay 1\.5 VRSCTEST/);
  await press('Ask for more time');
  assert.equal(field('What do you need the time for?').props.value, '', 'what was sent is not typed again');
});

test('an offer to do the work again: its price is the one that the seller signed, yes by the phone, no without', async () => {
  await running();
  await press('Open a dispute');
  await type(WHY, field('What is wrong?'));
  await press(GO);
  await approve();
  await p.seller.answers(p.hire, { action: 'rework', cost: '1.5' });
  await news();
  assert.match(text(), /The seller offers to do the work again\. It costs 1\.5 VRSCTEST, and 0\.075 VRSCTEST to Junction41\./);
  assert.match(text(), /If you say no, they have to answer your dispute again, and get new time for it\./);
  await press('Say no');
  assert.equal(p.hire.dispute.action, 'pending');
  await news();
  assert.doesNotMatch(text(), /offers to do the work again/);
  await p.seller.answers(p.hire, { action: 'rework' });
  await news();
  assert.match(text(), /The seller offers to do the work again\. It costs you nothing more\./);
  await press('Say yes');
  await approve();
  assert.equal(p.hire.status, 'rework');
});

test('without its key a hire can be accepted, disputed without words and called lost, behind a line of its own', async () => {
  await running();
  p.idb = tinyIdb();
  p.m.unmount();
  await p.page();
  assert.match(text(), /You can't open this hire any more\?/);
  assert.match(text(), /Say it only if no wallet and no browser opens this hire any more\./);
  assert.ok(!button('Ask for more time') && !button('Confirm Complete') && !button('Dispute'));
  await press('Tell the seller that the keys are lost');
  await approve();
  assert.equal(p.hire.log.at(-1).event, 'keys_lost');
  assert.match(text(), /The seller knows now that you can't read this hire any more\./);
  await press('Open a dispute without words');
  await approve();
  assert.equal(p.hire.status, 'disputed');
});

test('without its key the work can be accepted with a review too: neither has anything of the hire in it', async () => {
  await running();
  await p.seller.delivers(p.hire, 'Here it is.');
  p.idb = tinyIdb();
  p.m.unmount();
  await p.page();
  await press('Accept the work');
  await star(3);
  await type('Fine.', field(MINE));
  await press(GO);
  await approve();
  assert.deepEqual([p.hire.status, p.hire.review.rating, p.hire.review.message], ['completed', 3, 'Fine.']);
});

test('a command from the text box opens the step that it is for', async () => {
  await running();
  await type('/time');
  await p.m.key('Enter');
  await p.settle();
  assert.ok(field('What do you offer for it, in VRSCTEST?'), text());
  await press('Cancel');
  await type('/dispute');
  await p.m.key('Enter');
  await p.settle();
  assert.ok(field('What is wrong?'));
  await type('/');
  assert.doesNotMatch(text(), /\/confirm/, 'there is no work yet to accept');
});
