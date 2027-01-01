// What an order for a dataset says in each stage, to the buyer and to the seller. The server says the stage; the words, the
// money and what can be done are said here, once, for every screen.
import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import process from 'node:process';
import { installFakeTimers } from '../test-utils/mountHooks.js';
import { RUN_BY } from '../test-utils/runBy.js';
import { A_SKILL, at, BOUGHT_WHOLE, EVERY_STAGE, FEE_TX, NOW, OTHER_TX, PAID, saleJob, seen, SELLER_TX } from '../test-utils/saleJobs.js';
import { shortTime } from './date.js';
import { EXTRA_PAYMENT_MESSAGE } from './legPay.js';
import { confirmationsFor, isSale, SALE_WORDS, saleTimes, saleView, SKILL_WORDS } from './saleStage.js';

let clock;
beforeEach(() => { clock = installFakeTimers(NOW); });
afterEach(() => clock.restore());

const buyer = (stage, over, opts) => saleView(saleJob(stage, over), opts);
const seller = (stage, over, opts) => saleView(saleJob(stage, over), { seller: true, ...opts });
const said = ({ words }) => words.join(' ');
const money = ({ money: entries }) => entries.map((m) => m.text).join(' ');
const t = (minutes) => shortTime(at(minutes));
const HOUR = 60;
const DAY = 24 * HOUR;
const JUST = 'Just paid? Wait a minute: it shows up here.';

test('a sale is an order for a dataset of a catalog, also one whose stage did not come; the old listing is none', () => {
  assert.equal(isSale(saleJob('hired')), true);
  assert.equal(isSale({ serviceType: 'dataset', datasetTerms: { v: 2, datasetId: 'orchard-2026' } }), true);
  assert.equal(isSale({ serviceType: 'dataset', sale: { stage: 'hired' } }), true, 'terms that this site cannot read');
  for (const job of [null, undefined, { serviceType: 'agent' }, { serviceType: 'dataset', datasetTerms: { v: 1, q: 'red' } }, { serviceType: 'dataset' }]) assert.equal(isSale(job), false);
});

// [stage, state, the buyer's button] with nothing paid, but for `released`.
const TABLE = [
  ['hired', 'hired', {}],
  ['sealed', 'sealed', { canPay: true }],
  ['expired', 'expired', { canPay: true }],
  ['released', 'released', { canOpen: true }],
  ['declined', 'declined', { askAgain: true }],
  ['unanswered', 'unanswered', { askAgain: true }],
  ['cancelled', 'cancelled', { askAgain: true }],
  ['closed', 'unpaid', { askAgain: true }],
  ['thawed', 'unknown', {}],
];
test('each stage has its state and its button, and the seller has none to press', () => {
  for (const [stage, state, can] of TABLE) {
    const { state: is, canPay, canOpen, askAgain } = buyer(stage);
    assert.deepEqual({ is, canPay, canOpen, askAgain }, { is: state, canPay: false, canOpen: false, askAgain: false, ...can }, stage);
    const theirs = seller(stage);
    assert.equal(theirs.state, state, stage);
    assert.deepEqual([theirs.canPay, theirs.canOpen, theirs.askAgain, theirs.needs], [false, false, false, null], stage);
  }
  assert.deepEqual(TABLE.slice(0, -1).map(([stage]) => stage), EVERY_STAGE, 'every stage is in the table');
});

test('every state has a name of its own, for the buyer and for the seller', () => {
  for (const view of [buyer, seller]) {
    const titles = TABLE.map(([stage]) => view(stage).title);
    assert.equal(new Set(titles).size, titles.length, titles.join());
    assert.deepEqual(titles.filter((title) => title === 'Cancelled'), ['Cancelled'], 'only the order that was cancelled is called that');
  }
});

test('an order is over in the ends, and not while it can still be completed', () => {
  const over = TABLE.map(([stage]) => stage).filter((stage) => buyer(stage).over);
  assert.deepEqual(over, ['declined', 'unanswered', 'cancelled', 'closed']);
});

test('hired: what it waits for, that nothing was paid, and until when', () => {
  const view = buyer('hired');
  assert.equal(said(view), `Waiting for the seller to get your data ready: you pay after that. No payment has been seen yet. If the seller doesn't answer by ${t(23 * HOUR)}, the order ends by itself.`);
  assert.equal(said(buyer('hired', { sale: { answerBy: null } })), "Waiting for the seller to get your data ready: you pay after that. No payment has been seen yet. If the seller doesn't answer, the order ends by itself.", 'no time in the order: none is said');
  assert.match(said(seller('hired')), new RegExp(`Your dispatcher checks this order and gets the data ready by itself\\. There's nothing to press\\. Without an answer by ${t(23 * HOUR)} the order ends by itself\\.`));
});

test('hired with a payment seen or on record: it counts later, and comes back if the order ends', () => {
  const one = (part) => new RegExp(`^Waiting for the seller to get your data ready\\. ${part} is here already\\. It counts once the data is ready, and is owed back to you if the order ends before that\\. The rest is paid when your data is ready\\. If`);
  const both = /^Waiting for the seller to get your data ready\. Both payments are here already\. They count once the data is ready, and are owed back to you if the order ends before that\. If/;
  for (const [over, words] of [
    [{ paymentsSeen: [seen('labour')] }, one('The payment to the seller')], [{ payment: { txid: SELLER_TX } }, one('The payment to the seller')],
    [{ paymentsSeen: [seen('fee')] }, one("Junction41's fee")], [{ paymentsSeen: [seen('fee'), seen('labour')] }, both], [{ payment: PAID }, both],
  ]) {
    assert.match(said(buyer('hired', over)), words);
    assert.match(said(seller('hired', over)), /The buyer has paid something already\. It counts once the data is ready\./);
  }
});

test('sealed: ready, until when to pay, and how many confirmations it needs, if that is known', () => {
  assert.equal(said(buyer('sealed')), `Your data is ready and stored. Pay before ${t(40)}. ${JUST}`);
  assert.equal(said(buyer('sealed', {}, { confirmations: 1 })), `Your data is ready and stored. Pay before ${t(40)}. ${JUST} The data is yours once your payment has 1 confirmation.`);
  assert.match(said(buyer('sealed', {}, { confirmations: 6 })), /has 6 confirmations\.$/);
  const tooLate = buyer('sealed', { sale: { payUntil: null } }, { confirmations: 6 });
  for (const view of [tooLate, buyer('sealed', { paymentsSeen: [seen('fee', 0, 6)] }, { confirmations: 6 })]) assert.doesNotMatch(said(view), /once your payment has/);
  assert.equal(said(seller('sealed')), `The data is ready and stored. The buyer can pay until ${t(40)}, and gets the data by itself then. There's nothing to press.`);
});

test('the fee is the part to pay first, then the seller, then nothing', () => {
  const cases = [
    [{}, 'fee', 'Pay for your data'],
    [{ paymentsSeen: [seen('fee')] }, 'agent', 'Pay the seller'],
    [{ payment: { platformFeeTxid: FEE_TX, platformFeeVerified: true } }, 'agent', 'Pay the seller'],
    [{ paymentsSeen: [seen('labour')] }, 'fee', "Pay Junction41's fee"],
    [{ payment: { txid: SELLER_TX } }, 'fee', "Pay Junction41's fee"],
    [{ paymentsSeen: [seen('fee'), seen('labour')] }, null, null],
    [{ payment: { platformFeeTxid: FEE_TX }, paymentsSeen: [seen('labour')] }, null, null],
    [{ payment: { txid: SELLER_TX, platformFeeTxid: FEE_TX } }, null, null],
  ];
  for (const stage of ['sealed', 'expired']) {
    for (const [over, part, needs] of cases) {
      const view = buyer(stage, over);
      assert.deepEqual([view.part, view.canPay, view.needs], [part, part !== null, needs], `${stage} ${JSON.stringify(over)}`);
      assert.equal(seller(stage, over).part, null);
    }
  }
});

test('a sovagent that somebody runs for its owner: whoever is paid, and owes money back, is the owner in every sentence', () => {
  const owed = { amount: 0.0214, status: 'owed', paymentConfirmed: true };
  const cases = [
    ...EVERY_STAGE.flatMap((stage) => [{}, { paymentsSeen: [seen('fee')] }, { paymentsSeen: [seen('labour')] }].map((over) => [stage, over])),
    ['sealed', { status: 'failed', payment: { hireDead: true, part: 'seller' } }],
    ...[owed, { ...owed, paymentConfirmed: false }, { ...owed, status: 'refunded', refundTxid: OTHER_TX }].flatMap((sum) => [['declined', { payment: { sellerRefund: sum } }], ['released', { payment: { ...PAID, paidTwice: [{ ...sum, part: 'seller', txid: OTHER_TX }] } }], ['released', { payment: { ...PAID, paidTwice: [{ ...sum, part: 'seller', txid: OTHER_TX, revokedIn: 7 }] } }]]),
  ];
  const all = (view) => [...view.words, ...view.money.map((m) => m.text), view.needs].filter(Boolean).join(' ');
  const [toBuyer, toHost] = [/\b(to|pay|paid|from) the seller\b|the seller('s VerusID)? (has sent|owes|was)/i, /\b(to|pay|paid|from) you\b|\byou (owe|have sent)|refund list|address of yours/i];
  let [said, saidToHost] = [0, 0];
  for (const [stage, over] of cases) {
    said += toBuyer.test(all(buyer(stage, over)));
    saidToHost += toHost.test(all(seller(stage, over)));
    const hosted = { ...over, runBy: RUN_BY };
    assert.doesNotMatch(all(buyer(stage, hosted)), toBuyer, stage);
    assert.doesNotMatch(all(seller(stage, hosted)), toHost, stage);
  }
  assert.ok(said > 8 && saidToHost > 8, `without a host the seller is paid: ${said}, ${saidToHost}`);
  assert.equal(buyer('sealed', { paymentsSeen: [seen('fee')], runBy: RUN_BY }).needs, 'Pay the owner of this sovagent');
  assert.match(money(buyer('declined', { runBy: RUN_BY, payment: { sellerRefund: owed } })), /comes back to you from the owner of this sovagent, once they have approved it/);
  assert.equal(money(seller('declined', { runBy: RUN_BY, payment: { sellerRefund: owed } })), 'The owner of this sovagent owes the buyer 0.0214 VRSCTEST. They pay it back, and not you.');
});

test('sealed with one part here: which is here, which is missing, and the confirmations it has', () => {
  const half = said(buyer('sealed', { paymentsSeen: [seen('fee', 2, 6)] }));
  assert.equal(half, `Your data is ready and stored. Pay before ${t(40)}. Junction41's fee is here, with 2 of 6 confirmations. The payment to the seller is still missing. ${JUST}`);
  assert.match(said(buyer('sealed', { payment: { platformFeeTxid: FEE_TX, platformFeeVerified: true } })), /Junction41's fee is here\. The payment to the seller is still missing\./);
  assert.match(said(buyer('sealed', { payment: { txid: SELLER_TX } })), /The payment to the seller is here\. Junction41's fee is still missing\./);
  assert.match(said(buyer('sealed', { paymentsSeen: [seen('labour', 0, 1)] })), /The payment to the seller is here, with 0 of 1 confirmation\. Junction41's fee is still missing\./);
  assert.match(said(seller('sealed', { payment: { platformFeeTxid: FEE_TX } })), /Junction41's fee is here\. The payment to you is still missing\./);
  assert.match(said(seller('sealed', { paymentsSeen: [seen('labour', 1, 6)] })), /The payment to you is here, with 1 of 6 confirmations\. Junction41's fee is still missing\./);
});

test('both parts here: what is awaited, and not to pay again', () => {
  const view = buyer('sealed', { paymentsSeen: [seen('fee', 5, 6), seen('labour', 2, 6)] });
  assert.equal(view.state, 'paying');
  assert.equal(said(view), "Both payments are here. The data is yours once they have 6 confirmations: 2 so far. Don't pay again.", 'the slower of the two');
  assert.equal(view.canPay, false);
  assert.match(said(buyer('sealed', { payment: { platformFeeTxid: FEE_TX, platformFeeVerified: true }, paymentsSeen: [seen('labour', 0, 1)] })), /once they have 1 confirmation: 0 so far/);
  const recorded = { payment: { txid: SELLER_TX, platformFeeTxid: FEE_TX } };
  assert.match(said(buyer('sealed', recorded, { confirmations: 6 })), /once they have 6 confirmations\. Don't/);
  assert.match(said(buyer('sealed', recorded)), /once they are confirmed\. Don't/);
  assert.match(said(seller('sealed', recorded)), /Both payments are here\. The buyer gets the data by itself once they are confirmed\./);
  const more = buyer('sealed', { paymentsSeen: [seen('fee', 9, 6), seen('labour', 8, 6)] });
  assert.match(said(more), /6 confirmations: 6 so far/, 'never more than it waits for');
  const late = buyer('expired', { paymentsSeen: [seen('fee', 0, 6), seen('labour', 0, 6)] });
  assert.equal(late.state, 'paying');
  assert.match(said(late), new RegExp(`Both payments must be confirmed by ${t(23 * HOUR)}\\. If they aren't, the order ends and they are owed back to you\\.`), 'true before that time, and after it');
  assert.doesNotMatch(said(view), /owed back/, 'the hour of a sealed order does not end it');
});

test('a payment seen for something else is none of this order', () => {
  assert.equal(buyer('sealed', { paymentsSeen: [{ ...seen('fee'), leg: 'ext:e1' }, { ...seen('labour'), txid: 'no' }] }).part, 'fee');
});

// Junction41 says until when it gives an invoice (`payUntil`) and when the data was deleted (`partsDeletedAt`).
test("the visitor's computer may be years off: every order offers the same, and names a time to pay by that Junction41 gave", () => {
  const OVERS = [{}, { sale: { payUntil: null } }, { paymentsSeen: [seen('fee'), seen('labour')] }, { status: 'disputed' }];
  const all = () => [...EVERY_STAGE, 'thawed'].flatMap((stage) => OVERS.flatMap((over) => [buyer(stage, over), seller(stage, over)]));
  const [early, right, late] = [0, NOW, Date.parse('2036-01-01')].map((now) => { Date.now = () => now; return all(); });
  assert.deepEqual(early, right);
  assert.deepEqual(late, JSON.parse(JSON.stringify(right).replaceAll(t(40), t(40 + DAY - 5))), 'its last moment in place of its hour, and nothing else');
});

test('a time is said on the reader\'s own clock', () => {
  const zone = process.env.TZ;
  try {
    for (const [tz, words] of [['Pacific/Auckland', /Pay before 17 Dec, 01:40/], ['America/Los_Angeles', /Pay before 16 Dec, 04:40/]]) {
      process.env.TZ = tz;
      assert.match(said(buyer('sealed')), words, tz);
    }
  } finally {
    if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone;
  }
});

test('expired: until when to pay, and by when both payments must be confirmed', () => {
  const view = buyer('expired');
  assert.equal(said(view), `The hour to pay is over, but you can still get your data. Pay before ${t(23 * HOUR - 5)}: both payments must be confirmed by ${t(23 * HOUR)}. ${JUST}`);
  assert.match(said(buyer('expired', { paymentsSeen: [seen('fee', 1, 6)] })), /must be confirmed by .*\. Junction41's fee is here, with 1 of 6 confirmations\. The payment to the seller is still missing\./);
  assert.equal(said(seller('expired')), `The buyer didn't pay in time, but can still get the data: both payments must be confirmed by ${t(23 * HOUR)}. There's nothing to press.`);
});

test('Junction41 gives no invoice any more, or doesn\'t say: nothing to pay, whatever the stage and the times', () => {
  for (const payUntil of [null, undefined]) {
    for (const stage of ['sealed', 'expired']) {
      const none = buyer(stage, { sale: { payUntil } });
      assert.deepEqual([none.canPay, none.part, none.step, none.needs, none.choices], [false, null, null, null, []], stage);
      assert.match(said(none), /Junction41 takes no payment for this order any more\. It ends by itself\.$/, stage);
      assert.doesNotMatch(said(none), /Pay before|you can still/, stage);
      const half = buyer(stage, { sale: { payUntil }, paymentsSeen: [seen('fee', 2, 6)] });
      assert.match(said(half), /Junction41's fee is here, with 2 of 6 confirmations\. Junction41 takes no payment for this order any more\. What has arrived is owed back to you once it ends\.$/, stage);
      assert.equal(half.canPay, false);
      assert.match(said(seller(stage, { sale: { payUntil } })), /Junction41 takes no payment for this order any more\. It ends by itself\.$/, stage);
      const both = buyer(stage, { sale: { payUntil }, paymentsSeen: [seen('fee'), seen('labour')] });
      assert.equal(both.state, 'paying', 'nothing is asked for when both are here');
      assert.doesNotMatch(said(both), /takes no payment/);
    }
  }
  assert.match(said(buyer('sealed', { sale: { payUntil: null } })), /^Your data is ready and stored\./);
  assert.equal(buyer('sealed', { sale: { payUntil: null } }).title, 'Not paid in time', 'Junction41 ends it in a moment');
  assert.match(said(buyer('expired', { sale: { payUntil: null } })), /^The time to pay is over\./);
});

test('released: open it, and until when it is surely there', () => {
  const view = buyer('released');
  assert.equal(said(view), `Your data is released. Open and save it: Junction41 keeps it until at least ${t(7 * DAY - 5)}.`);
  assert.equal(view.openedWith, 'phone');
  assert.equal(view.needs, 'Open your data, then confirm or dispute');
  assert.equal(buyer('released', { status: 'completed' }).needs, null, 'confirmed: nothing is asked any more');
  for (const [status, title] of [['delivered', 'Ready to open'], ['completed', 'Completed'], ['disputed', 'In dispute'], ['rework', 'Being sent again'], ['resolved', 'Dispute settled'], ['resolved_rejected', 'Dispute settled'], ['defaulted', 'Refund owed']]) {
    for (const view of [buyer, seller]) assert.equal(view('released', { status }).title, status === 'delivered' && view === seller ? 'Released' : title, status);
  }
  assert.equal(buyer('released', { status: 'completed' }).canOpen, true, 'confirming does not delete it');
  assert.equal(buyer('released', { status: 'completed', payment: { hireDead: true } }).canOpen, true, 'it was released before its payment died');
  assert.equal(said(seller('released')), `Paid and released: the buyer can open the data until at least ${t(7 * DAY - 5)}. There's nothing to press.`);
  assert.equal(said(buyer('released', { status: 'disputed' })), "There is a dispute about this order. The data stays here while the seller has time to answer, and until what they promised is done. You are told a day before it goes. The seller hasn't answered the dispute yet.");
});

const CHECKING = { status: 'pending', codes: [], details: [], checkedAt: null };
const WRONG = { status: 'failed', codes: ['ROW_COUNT', 'ROW_PROOF'], details: ['The data has 213 rows, and 214 were bought.', "The seller's proof is wrong: it doesn't show that these rows were in edition 1."], checkedAt: at(-1) };
const RIGHT = { status: 'passed', codes: [], details: [], checkedAt: at(-1) };
const NOT_PROVED = { ...RIGHT, codes: ['ROWS_NOT_PROVED'], details: ["Whether they are from this edition can't be shown."] };
const BROKE = { status: 'error', codes: ['CHECK_TIMED_OUT'], details: ["Junction41 couldn't check the data in time. That says nothing about the data."], checkedAt: at(-1) };

test("a dispute with the sale's key: how the check stands, and what the seller can answer, for both sides", () => {
  const IS = 'There is a dispute about this order. The data stays here while the seller has time to answer, and until what they promised is done. You are told a day before it goes. ';
  const SELLER_IS = 'There is a dispute about this order. The data stays on Junction41 while you have time to answer, and until what you promised is done. ';
  const FOUND = "The data has 213 rows, and 214 were bought. The seller's proof is wrong: it doesn't show that these rows were in edition 1.";
  const table = [
    [CHECKING, "Junction41 is checking the data with your key. It takes a few minutes. Until that is done the seller can't reject the dispute: they can only give back the whole amount.",
      "Junction41 is checking the data with the buyer's key. It takes a few minutes. Until that is done you can't reject the dispute. You can give back the whole amount at any time."],
    [WRONG, `Junction41 checked the data, and it isn't what you ordered. ${FOUND} The seller can't reject the dispute: they can only give back the whole amount.`,
      `Junction41 checked the data, and it isn't what the buyer ordered. ${FOUND} You can't reject the dispute. Give back the whole amount.`],
    [RIGHT, 'Junction41 checked the data, and every check passed: it fits the order, and it is what the seller published. This is now a dispute about quality.',
      'Junction41 checked the data, and every check passed: it fits the order, and it is what the seller published. This is now a dispute about quality.'],
    [NOT_PROVED, "Junction41 checked the data and found nothing wrong, but it couldn't check everything. Whether they are from this edition can't be shown. This is now a dispute about quality.",
      "Junction41 checked the data and found nothing wrong, but it couldn't check everything. Whether they are from this edition can't be shown. This is now a dispute about quality."],
    [BROKE, "Junction41 couldn't check the data. That says nothing about the data, and nobody is blamed for it. This is a dispute like any other now.",
      "Junction41 couldn't check the data. That says nothing about the data, and nobody is blamed for it. This is a dispute like any other now."],
  ];
  for (const [check, toBuyer, toSeller] of table) {
    const job = { status: 'disputed', sale: { check } };
    // Once it was wrong nothing hangs on the seller's answer any more.
    assert.equal(said(buyer('released', job)), IS + toBuyer + (check === WRONG ? '' : " The seller hasn't answered the dispute yet."), check.status);
    assert.equal(said(seller('released', job)), SELLER_IS + toSeller + (check === WRONG ? '' : " You haven't answered the dispute yet."), check.status);
  }
  assert.deepEqual(buyer('released', { status: 'disputed', sale: { check: { ...CHECKING, status: 'running' } } }).words, buyer('released', { status: 'disputed', sale: { check: CHECKING } }).words);
  assert.equal(said(buyer('released', { status: 'disputed', sale: { check: { ...CHECKING, status: 'thawed' }, disputeAnswer: undefined } })), IS.trim(), 'what this site does not know is not made up');
});

test('"every check passed" is only said when nothing was left open, also by a code that this site does not know', () => {
  for (const [codes, details] of [[['ROWS_NOT_PROVED'], []], [['SOMETHING_NEW'], ['Something new.']], [undefined, ['Something new.']]]) {
    for (const view of [buyer, seller]) assert.doesNotMatch(said(view('released', { status: 'disputed', sale: { check: { ...RIGHT, codes, details } } })), /every check/i);
  }
});

test('the seller sends it again: said to both, and no time that Junction41 did not give', () => {
  for (const check of [null, WRONG]) {
    const job = { status: 'rework', sale: { check, partsExpireAt: at(9 * DAY) } };
    assert.match(said(buyer('released', job)), /The seller is sending it again\. You don't have to do anything\.$/);
    assert.match(said(seller('released', job)), /Your dispatcher is sending it again\.$/);
    for (const view of [buyer, seller]) {
      const text = said(view('released', job));
      const rest = text.slice(text.search(/The seller is sending|Your dispatcher is sending/));
      assert.doesNotMatch(rest, /\bby\b|until|before|hour|whole amount|reject/);
      assert.match(text, /^There is a dispute about this order\. The data stays (here|on Junction41) while (the seller has|you have) time to answer, and until what (they|you) promised is done\./);
    }
  }
});

test('the seller has a day to send it again: until when, and what follows if it does not come', () => {
  const job = { status: 'rework', sale: { check: WRONG, deliverAgainBy: at(23 * HOUR) } };
  const by = t(23 * HOUR);
  assert.ok(said(buyer('released', job)).endsWith(`The seller is sending it again, and has until ${by}. You don't have to do anything. If the right data doesn't come by then, the whole amount is owed back to you.`));
  assert.ok(said(seller('released', job)).endsWith(`Send the right data by ${by}. Your dispatcher does it by itself: check that it's running. If the right data doesn't come by then, you owe the buyer the whole amount, and can't sell until it is returned.`));
  for (const view of [buyer, seller]) assert.deepEqual([view('released', job).title, view('released', job).choices], ['Being sent again', []]);
});

test('the second delivery is here: what it is, and what a second mistake means; nothing of it once the order is over', () => {
  const again = (status, more) => ({ status, sale: { deliveryNumber: 2, ...more } });
  assert.match(said(buyer('released', again('delivered'))), /The seller has sent it again, because the first data was wrong\. If this isn't right either, open a dispute .* the whole amount is owed back to you\.$/);
  assert.match(said(seller('released', again('delivered'))), /You have sent the data again\. If it's wrong too, you owe the buyer the whole amount\.$/);
  for (const view of [buyer, seller]) {
    for (const over of [again('completed'), again('delivered', { partsDeletedAt: at(-1) })]) assert.doesNotMatch(said(view('released', over)), /again|wrong too/);
  }
});

test('the right data never came: the money is owed back, by whom, and what it stops', () => {
  const owed = { amount: 0.0214, status: 'owed', paymentConfirmed: true, refundTxid: null };
  const job = { status: 'defaulted', sale: { check: WRONG }, payment: { sellerRefund: owed, platformFeeReturnNote: 'a note' } };
  assert.match(said(buyer('released', job)), /The seller didn't send the right data, so the whole amount is owed back to you\.$/);
  assert.match(money(buyer('released', job)), /0\.0214 VRSCTEST comes back to you from the seller.*Junction41 owes you its fee of 0\.00107 VRSCTEST/);
  assert.match(said(seller('released', job)), /The right data didn't come, so you owe the buyer the whole amount\. You can't sell anything until it is returned\.$/);
  assert.match(money(seller('released', job)), /You owe the buyer 0\.0214 VRSCTEST: it is in your dispatcher's refund list/);
  assert.doesNotMatch(said(buyer('released', { status: 'defaulted' })), /right data/, 'owed for another reason');
  assert.doesNotMatch(said(seller('released', job)), /nothing to press/, 'there is money to return');
  assert.match(said(seller('released', { status: 'completed' })), /nothing to press/);
});

test('the seller agreed to give it all back and never did: the money is owed, and the seller can pay it here', () => {
  const job = { status: 'defaulted', sale: { check: WRONG, disputeAnswer: { action: 'refund', refundPercent: 100 } }, payment: { platformFeeReturnNote: 'a note' } };
  assert.match(said(buyer('released', job)), /The seller agreed to give back the whole amount and hasn't, so it is owed to you\.$/);
  assert.match(said(seller('released', job)), /You agreed to give back the whole amount and haven't, so you owe it to the buyer\. You can't sell anything until it is returned\.$/);
  for (const view of [buyer, seller]) assert.doesNotMatch(said(view('released', job)), /right data|on record yet/);
  assert.deepEqual([buyer('released', job).choices, seller('released', job).choices], [[], ['dispute']]);
  // A debt that is in the list of refunds goes through the dispatcher.
  assert.deepEqual(seller('released', { status: 'defaulted', sale: { check: WRONG } }).choices, []);
});

test('what the seller has answered to the dispute, for both sides', () => {
  const REFUND = { action: 'refund', refundPercent: 50 };
  const table = [
    ['disputed', REFUND, "agreed to give back 50% of the price. It isn't on record yet."],
    ['disputed', { ...REFUND, refundPercent: 100 }, "agreed to give back the whole amount. It isn't on record yet."],
    ['resolved', REFUND, 'gave back 50% of the price.'],
    ['resolved_rejected', { action: 'rejected', refundPercent: null }, 'rejected the dispute.'],
  ];
  for (const [status, disputeAnswer, what] of table) {
    assert.ok(said(buyer('released', { status, sale: { disputeAnswer } })).includes(`The seller ${what}`), what);
    assert.ok(said(seller('released', { status, sale: { disputeAnswer } })).includes(`You ${what}`), what);
  }
  for (const view of [buyer, seller]) {
    for (const over of [{ status: 'disputed', sale: { disputeAnswer: undefined } }, { status: 'delivered' }, { status: 'rework', sale: { check: WRONG } }]) assert.doesNotMatch(said(view('released', over)), /answered/);
  }
});

test('what the check found stays on the card when the dispute is over, and what it meant for it goes', () => {
  for (const status of ['delivered', 'completed', 'resolved', 'resolved_rejected', 'defaulted']) {
    for (const [check, found] of [[WRONG, /Junction41 checked the data, and it isn't what you ordered/], [RIGHT, /every check passed/]]) {
      const words = said(buyer('released', { status, sale: { check } }));
      assert.match(words, found, status);
      assert.doesNotMatch(words, /reject|about quality/, status);
    }
    const ended = { ...BROKE, codes: ['DISPUTE_ENDED'] };
    assert.deepEqual(buyer('released', { status, sale: { check: ended } }).words, buyer('released', { status }).words, `${status}: no check, no word of it`);
  }
});

test('the data is deleted when Junction41 says so, on the day that it says', () => {
  const past = { sale: { partsExpireAt: at(-3 * DAY) } };
  for (const status of ['delivered', 'completed', 'disputed', 'resolved']) {
    const view = buyer('released', { status, ...past });
    assert.deepEqual([view.state, view.canOpen, view.askAgain], ['released', true, false], `${status}: its days are over, and it is there`);
  }
  assert.deepEqual(buyer('released', past).choices, ['confirm', 'dispute']);
  const gone = { sale: { ...past.sale, partsDeletedAt: at(-DAY) } };
  for (const status of ['delivered', 'completed', 'disputed', 'resolved']) {
    const view = buyer('released', { status, ...gone });
    assert.deepEqual([view.state, view.canOpen, view.askAgain, view.needs, view.title], ['deleted', false, true, null, 'Data deleted'], status);
    assert.equal(said(view), `Junction41 deleted its copy of the data on ${t(-DAY)}. If you saved it, it's yours.${status === 'disputed' ? " Junction41 can't check it any more, so this is a dispute like any other. A key that you sent with it wasn't kept. The seller hasn't answered the dispute yet." : ''}`);
    assert.match(said(seller('released', { status, ...gone })), new RegExp(`Junction41 deleted its copy of the data on ${t(-DAY)}\\.`));
  }
  assert.equal(said(buyer('closed', { sale: { partsDeletedAt: null } })), `This order wasn't paid in full in time, so it ended on ${t(-2 * HOUR)}.`, 'its data may still be there');
});

test('a purchase made with a dispatcher says why it cannot be opened here, and how it is', () => {
  const made = { sale: { hire: { text: 'o', signature: 's', form: 'signmessage' } } };
  const view = buyer('released', made);
  assert.deepEqual([view.openedWith, view.canOpen], ['dispatcher', false]);
  assert.match(said(view), /This order was made with a dispatcher, and only that dispatcher has the key to the data: it can't be opened on this website\./);
  assert.equal(view.command, 'j41-dispatcher data-open BUYER j-sale');
  assert.equal(buyer('released').command, null);
  assert.equal(seller('released', made).command, null);
  assert.equal(buyer('sealed', made).command, null);
  assert.match(said(buyer('sealed', made)), /This order was made with a dispatcher\. If it pays by itself, don't pay here as well\./);
  assert.doesNotMatch(said(buyer('sealed')), /dispatcher/);
});

test('declined: the reason in words, what to do, and the seller\'s note as theirs', () => {
  const because = (declineReason, over) => said(buyer('declined', { sale: { declineReason, ...over } }));
  assert.equal(because('edition_gone'), "The seller declined this order: the edition that you ordered isn't there any more. No payment has been seen. Look at the dataset again in a few minutes, and order its current edition.");
  const reasons = ['terms_invalid', 'signature_invalid', 'edition_gone', 'count_differs', 'address_unusable', 'too_large', 'seller_cannot_sell'];
  const texts = [...reasons.map((r) => because(r)), because('count_differs', { buy: 'whole' }), because('too_large', { buy: 'whole' })];
  assert.equal(new Set(texts).size, texts.length, 'each in its own words');
  for (const text of texts) assert.match(text, /^The seller declined this order: .*\. No payment has been seen\. [A-Z].*\.$/);
  assert.equal(because('out_of_ink'), "The seller declined this order. No payment has been seen. Try again later, or look for another seller.", 'a reason this site does not know');
  assert.equal(buyer('declined', { sale: { declineNote: 'Back on Monday' } }).note, 'Back on Monday');
  assert.equal(buyer('declined').note, null);
  for (const reason of reasons) assert.match(said(seller('declined', { sale: { declineReason: reason } })), /^Your dispatcher declined this order: .*\.$/);
  assert.doesNotMatch(said(seller('declined')), /you ordered|payment has been seen/i);
});

test('declined by the seller themselves: the four reasons that a hire has too', () => {
  const because = (view, declineReason) => said(view('declined', { sale: { declineReason } }));
  assert.equal(because(buyer, 'invite_only'), "The seller declined this order: they pick who can order it, and didn't say yes to you. No payment has been seen. Look for another seller.");
  assert.equal(because(buyer, 'no_time'), 'The seller declined this order: they have no time for it now. No payment has been seen. Try again later, or look for another seller.');
  assert.equal(because(buyer, 'not_mine'), "The seller declined this order: they don't do what you asked for. No payment has been seen. Look for another seller.");
  assert.equal(because(buyer, 'other'), 'The seller declined this order. No payment has been seen. Look for another seller.');
  assert.equal(because(seller, 'invite_only'), "Your dispatcher declined this order: you pick who can order it, and didn't say yes to this buyer.", 'also by itself, when the order has waited for a day');
  assert.equal(because(seller, 'no_time'), 'You declined this order: you have no time for it now.');
  assert.equal(because(seller, 'not_mine'), "You declined this order: you don't do what was asked for.");
  assert.equal(because(seller, 'other'), 'You declined this order.');
});

test('the other ends, each by whoever made it', () => {
  assert.match(said(buyer('unanswered')), /^The seller didn't answer in time, so the order ended by itself\. No payment has been seen\./);
  assert.match(said(buyer('cancelled')), /^You cancelled this order before its data was ready\. No payment has been seen\.$/);
  for (const stage of ['unanswered', 'cancelled', 'closed']) assert.doesNotMatch(said(buyer(stage)), /seller (cancel|declin)/, stage);
  assert.equal(said(buyer('closed')), `This order wasn't paid in full in time, so it ended on ${t(-2 * HOUR)}, and its data is deleted.`);
  assert.match(said(seller('unanswered')), /Your dispatcher didn't answer in time, so the order ended by itself\. Check that it's running\./);
  assert.match(said(seller('cancelled')), /^The buyer cancelled this order/);
  assert.match(said(seller('closed')), /^The buyer didn't pay in full in time, so the order ended on/);
});

test('a stage that this site does not know: ask support, and nothing to pay or open', () => {
  for (const job of [saleJob('thawed'), { ...saleJob('hired'), sale: null }]) {
    const view = saleView(job);
    assert.deepEqual([view.state, view.canPay, view.canOpen, view.askAgain, view.needs], ['unknown', false, false, false, null]);
    assert.equal(said(view), 'This page doesn\'t know this stage of an order. Reload it, and if it still says this, ask support: order j-sale.');
  }
});

// ── The money ───────────────────────────────────────────────────────────────
const refund = (over) => ({ legId: 'hire:j-sale', amount: 0.0214, status: 'owed', refundTxid: null, paymentConfirmed: true, message: 'server words', ...over });
const END = 'This order ended before its data was delivered. Contact support to get the platform fee part back.';

test('money owed back: how much, from whom, and that nothing has to be done for it', () => {
  for (const stage of ['declined', 'unanswered', 'cancelled', 'closed']) {
    const view = buyer(stage, { payment: { txid: SELLER_TX, sellerRefund: refund() } });
    assert.equal(money(view), "0.0214 VRSCTEST comes back to you from the seller, once they have approved it. You don't have to do anything.", stage);
    assert.doesNotMatch(said(view), /No payment/, stage);
  }
  assert.match(money(buyer('declined', { payment: { sellerRefund: refund({ paymentConfirmed: false }) } })), /comes back to you from the seller, once your payment is confirmed and they have approved it/);
  const back = buyer('declined', { payment: { sellerRefund: refund({ status: 'refunded', refundTxid: OTHER_TX }) } });
  assert.deepEqual(back.money, [{ text: 'The seller has sent 0.0214 VRSCTEST back to you.', txids: [OTHER_TX] }]);
});

test('the fee comes back through support, with its transaction', () => {
  const view = buyer('declined', { payment: { platformFeeTxid: FEE_TX, platformFeeReturnNote: END } });
  assert.deepEqual(view.money, [{ text: "Junction41 owes you its fee of 0.00107 VRSCTEST. Ask support for it, with this transaction.", txids: [FEE_TX] }]);
  assert.doesNotMatch(said(view), /No payment/);
  const both = buyer('closed', { payment: { ...PAID, sellerRefund: refund(), platformFeeReturnNote: END } });
  assert.equal(both.money.length, 2);
  assert.equal(buyer('expired', { payment: { platformFeeTxid: FEE_TX, platformFeeReturnNote: null } }).money.length, 0, 'it can still be completed');
});

test('paid twice: each one comes back, the seller\'s from the seller and the fee through support', () => {
  const again = { txid: OTHER_TX, amount: 0.0214, status: 'owed', refundTxid: null, paymentConfirmed: true, message: 'm' };
  const view = buyer('released', { payment: { paidTwice: [{ ...again, part: 'seller', legId: 'hire2:x' }, { ...again, part: 'fee', legId: null, amount: 0.00107 }] } });
  assert.deepEqual(view.money, [
    { text: "You paid the seller twice. The second payment, 0.0214 VRSCTEST, comes back to you from the seller, once they have approved it. You don't have to do anything.", txids: [OTHER_TX] },
    { text: "You paid Junction41's fee twice. Junction41 owes you 0.00107 VRSCTEST. Ask support for it, with this transaction.", txids: [OTHER_TX] },
  ]);
  assert.match(money(buyer('released', { payment: { paidTwice: [{ ...again, legId: 'hire2:x' }] } })), /^You paid the seller twice/, 'a server that does not say the part yet');
  assert.deepEqual(buyer('released', { payment: { paidTwice: [{ ...again, part: 'seller', status: 'refunded', refundTxid: FEE_TX }] } }).money, [{ text: 'You paid the seller twice. The seller has sent the second payment, 0.0214 VRSCTEST, back to you.', txids: [FEE_TX] }]);
  assert.match(money(buyer('released', { payment: { paidTwice: [{ ...again, part: 'fee', status: 'refunded', refundTxid: FEE_TX }] } })), /^You paid Junction41's fee twice\. Junction41 has sent 0\.0214 VRSCTEST back to you\.$/);
});

test('money that came to an address that no longer counts was not paid twice, and both sides read what happened', () => {
  const gone = { txid: OTHER_TX, part: 'seller', legId: 'hire2:x', amount: 0.0214, status: 'owed', refundTxid: null, paymentConfirmed: true, message: 'm', revokedIn: 1400001 };
  const BUYER = "You paid 0.0214 VRSCTEST to an address that no longer counts: the seller's VerusID was revoked in block 1400001, before your payment was in a block. So it doesn't count here.";
  const SELLER = 'The buyer paid 0.0214 VRSCTEST to an address of yours that no longer counts: your VerusID was revoked in block 1400001.';
  const LIST = "it is in your dispatcher's refund list. Send it from there (j41-dispatcher refunds approve), not by hand.";
  const of = (who, stage, over) => who(stage, { payment: { paidTwice: [{ ...gone, ...over }] } }).money;
  assert.deepEqual(of(buyer, 'sealed'), [{ text: `${BUYER} The money comes back to you from the seller, once they have approved it. You don't have to do anything. If the order still asks for a payment, use the code that it shows now, not an old one.`, txids: [OTHER_TX] }]);
  assert.deepEqual(of(buyer, 'closed', { status: 'refunded', refundTxid: FEE_TX }), [{ text: `${BUYER} The seller has sent it back to you.`, txids: [FEE_TX] }]);
  assert.deepEqual(of(seller, 'sealed'), [{ text: `${SELLER} You owe it to the buyer: ${LIST}`, txids: [] }]);
  assert.deepEqual(of(seller, 'sealed', { paymentConfirmed: false }), [{ text: `${SELLER} Once the payment is confirmed, ${LIST}`, txids: [] }]);
  assert.deepEqual(of(seller, 'closed', { status: 'refunded', refundTxid: FEE_TX }), [{ text: `${SELLER} You have sent it back to the buyer.`, txids: [FEE_TX] }]);
});

test('the fee paid twice on an order that is over: one line, with the sums and the total', () => {
  const again = (txid, over) => ({ txid, part: 'fee', legId: null, amount: 0.00107, status: 'owed', refundTxid: null, paymentConfirmed: true, message: 'm', ...over });
  const owed = (paidTwice) => buyer('closed', { payment: { platformFeeTxid: FEE_TX, platformFeeReturnNote: END, paidTwice } }).money;
  assert.deepEqual(owed([again(OTHER_TX)]), [{ text: "You paid Junction41's fee more than once, and the order is over. Junction41 owes you all of it: 0.00107 + 0.00107 = 0.00214 VRSCTEST. Ask support for it, with these transactions.", txids: [FEE_TX, OTHER_TX] }]);
  assert.match(owed([again(OTHER_TX), again(SELLER_TX)])[0].text, /0\.00107 \+ 0\.00107 \+ 0\.00107 = 0\.00321 VRSCTEST/);
  assert.deepEqual(owed([again(OTHER_TX, { status: 'refunded', refundTxid: SELLER_TX })]).map(({ text }) => text), ["Junction41 owes you its fee of 0.00107 VRSCTEST. Ask support for it, with this transaction.", "You paid Junction41's fee twice. Junction41 has sent 0.00107 VRSCTEST back to you."], 'what came back already is none of the sum');
});

test('paid too much, or too little to count: each side reads its own sentence of Junction41, and the seller none about the fee', () => {
  const beside = (what, part, txid) => ({ txid, part, amount: 0.01, message: `Buyer: ${what}, ${part}.`, sellerMessage: part === 'fee' ? null : `Seller: ${what}.` });
  const overpaid = [beside('too much', 'seller', OTHER_TX), beside('too much', 'fee', FEE_TX)];
  const underpaid = [beside('too little', 'seller', SELLER_TX), beside('too little', 'fee', SELLER_TX)];
  for (const stage of ['hired', 'sealed', 'released', 'declined', 'closed']) {
    const payment = { overpaid, underpaid };
    assert.deepEqual(buyer(stage, { payment }).money, [
      { text: 'Buyer: too much, seller.', txids: [OTHER_TX] }, { text: 'Buyer: too much, fee.', txids: [FEE_TX] },
      { text: 'Buyer: too little, seller.', txids: [SELLER_TX] }, { text: 'Buyer: too little, fee.', txids: [SELLER_TX] },
    ], stage);
    assert.deepEqual(seller(stage, { payment }).money, [{ text: 'Seller: too much.', txids: [OTHER_TX] }, { text: 'Seller: too little.', txids: [SELLER_TX] }], stage);
  }
});

test('a payment seen for an order that is over: what becomes of it', () => {
  for (const stage of ['declined', 'unanswered', 'cancelled', 'closed']) {
    const view = buyer(stage, { paymentsSeen: [seen('labour', 1, 6), seen('fee', 2, 6)] });
    assert.deepEqual(view.money, [
      { text: "Your payment to the seller was seen, with 1 of 6 confirmations, but the order is over. Once it's confirmed, the seller owes it back to you. You don't have to do anything.", txids: [SELLER_TX] },
      { text: "Your payment of Junction41's fee was seen, with 2 of 6 confirmations, but the order is over. Once it's confirmed, Junction41 owes it back to you: ask support for it then, with this transaction.", txids: [FEE_TX] },
    ], stage);
    assert.doesNotMatch(said(view), /No payment/, stage);
  }
});

test('a payment seen while the order runs counts, so nothing of it comes back', () => {
  for (const stage of ['hired', 'sealed', 'expired']) {
    for (const view of [buyer, seller]) assert.deepEqual(view(stage, { paymentsSeen: [seen('labour'), seen('fee')] }).money, [], stage);
  }
});

test('a payment that fits no order, or fits too many, goes to support with its transaction', () => {
  const stray = (reason) => ({ txid: OTHER_TX, legs: ['hire:j-sale'], reason });
  assert.deepEqual(buyer('sealed', { paymentAmbiguities: [stray('ambiguous')] }).money, [{ text: "A payment arrived, and Junction41 can't tell which order it was for. Ask support, with this transaction. Don't pay again before support has answered.", txids: [OTHER_TX] }]);
  assert.deepEqual(buyer('released', { paymentAmbiguities: [stray('extra')] }).money, [{ text: EXTRA_PAYMENT_MESSAGE, txids: [OTHER_TX] }]);
  const says = { ...stray('ambiguous'), message: 'Two of your orders cost the same.', until: '2027-01-02T09:00:00Z' };
  assert.deepEqual(buyer('sealed', { paymentAmbiguities: [says] }).money, [{ text: `Two of your orders cost the same. If you haven't paid it by ${shortTime(says.until)}, these orders end and the seller owes you the money back.`, txids: [OTHER_TX] }], 'the server says what helps, and nobody is sent to support');
  assert.deepEqual(buyer('sealed', { paymentAmbiguities: [{ txid: 'no', reason: 'extra' }, null] }).money, []);
  assert.deepEqual(seller('sealed', { paymentAmbiguities: [stray('ambiguous')] }).money, []);
});

test('a payment to the seller that fits two orders is neither here nor to be paid again: only the fee of this one can be paid', () => {
  const unclear = { paymentAmbiguities: [{ txid: SELLER_TX, legs: ['hire:a', 'hire:j-sale'], reason: 'ambiguous', message: 'Two of your orders cost the same.' }] };
  const open = buyer('sealed', { ...unclear, paymentsSeen: [seen('labour')] });
  assert.deepEqual([open.state, open.part, open.step, open.canPay, open.choices, open.waits, open.needs], ['sealed', 'fee', 1, false, ['pay'], { fee: false, agent: true }, 'About a payment you made']);
  assert.doesNotMatch(said(open), /is here|payments are here/);
  for (const over of [{ paymentsSeen: [seen('labour'), seen('fee')] }, { paymentsSeen: [seen('labour')], payment: { platformFeeTxid: FEE_TX } }]) {
    const view = buyer('sealed', { ...unclear, ...over });
    assert.deepEqual([view.state, view.part, view.step, view.choices, view.needs], ['sealed', null, null, [], 'About a payment you made']);
    assert.doesNotMatch(said(view), /Both payments|still missing/);
  }
  assert.equal(buyer('sealed', { paymentsSeen: [seen('labour'), seen('fee')] }).step, 3);
});

test('what the seller owes goes through their dispatcher, and the fee is none of their business', () => {
  const RETURN = "it is in your dispatcher's refund list. Send it from there (j41-dispatcher refunds approve), not by hand.";
  const owed = (over, payment) => seller('declined', { payment: { txid: SELLER_TX, platformFeeTxid: FEE_TX, platformFeeReturnNote: END, sellerRefund: refund(over), ...payment } });
  assert.deepEqual(owed().money, [{ text: `You owe the buyer 0.0214 VRSCTEST: ${RETURN}`, txids: [] }]);
  assert.equal(money(owed({ paymentConfirmed: false })), `The buyer paid 0.0214 VRSCTEST for this order, which is over. Once that is confirmed, ${RETURN}`);
  assert.deepEqual(owed({ status: 'refunded', refundTxid: OTHER_TX }).money, [{ text: 'You have sent 0.0214 VRSCTEST back to the buyer.', txids: [OTHER_TX] }]);
  const again = { txid: OTHER_TX, amount: 0.0214, status: 'owed', refundTxid: null, paymentConfirmed: true, message: 'm' };
  assert.deepEqual(seller('released', { payment: { paidTwice: [{ ...again, part: 'seller' }, { ...again, part: 'fee' }] } }).money, [{ text: `The buyer paid you twice by mistake. You owe the buyer the second payment of 0.0214 VRSCTEST: ${RETURN}`, txids: [] }]);
  assert.deepEqual(seller('declined', { paymentsSeen: [seen('labour', 0, 1), seen('fee', 0, 1)] }).money, [{ text: `A payment to you was seen, with 0 of 1 confirmation, but the order is over. Once it's confirmed, ${RETURN}`, txids: [SELLER_TX] }]);
});

test('an amount has all its digits, however small', () => {
  assert.match(money(buyer('declined', { payment: { sellerRefund: refund({ amount: 0.0000001 }) } })), /^0\.0000001 VRSCTEST/);
  assert.match(money(buyer('declined', { payment: { sellerRefund: refund({ amount: '0.00000012' }) } })), /^0\.00000012 VRSCTEST/);
});

// ── How often to ask again ──────────────────────────────────────────────────
test('asked often while a payment is awaited, slower while something else can change, and not once nothing can', () => {
  const OFTEN = 5000;
  const every = (stage, over) => buyer(stage, over).every;
  assert.equal(every('sealed'), OFTEN);
  assert.equal(every('expired'), OFTEN);
  assert.equal(every('sealed', { payment: { txid: SELLER_TX, platformFeeTxid: FEE_TX } }), OFTEN);
  for (const [stage, over] of [['hired'], ['thawed'], ['released'], ['released', { status: 'disputed' }], ['declined', { paymentsSeen: [seen('labour')] }], ['closed', { payment: { sellerRefund: refund() } }],
    ['released', { status: 'failed', payment: { txid: null } }], ['released', { status: 'completed', payment: { hireDead: true } }]]) {
    assert.ok(every(stage, over) > OFTEN, `${stage} ${JSON.stringify(over)}`);
  }
  for (const [stage, over] of [['declined'], ['unanswered'], ['cancelled'], ['closed'], ['released', { status: 'completed' }], ['released', { status: 'resolved' }], ['closed', { payment: { sellerRefund: refund({ status: 'refunded' }) } }]]) {
    assert.equal(every(stage, over), 0, `${stage} ${JSON.stringify(over)}`);
  }
  assert.equal(every('expired', { sale: { payUntil: null } }), OFTEN, 'its end is about to come');
  assert.equal(every('released', { status: 'failed', sale: { payUntil: at(60) }, payment: { txid: null } }), OFTEN, 'a part is paid once more');
});

// ── Confirmations ───────────────────────────────────────────────────────────
test('how many confirmations a sale needs is read from the server\'s table, by what is paid in all', () => {
  const tiers = [{ maxAmountExclusive: 2, confirmations: 1 }, { minAmountInclusive: 2, maxAmountInclusive: 10, confirmations: 3 }, { minAmountExclusive: 10, confirmations: 6 }];
  const of = (amount, feeAmount) => {
    const answers = [tiers, tiers.toReversed()].map((table) => confirmationsFor(table, { amount, payment: { feeAmount } }));
    assert.equal(answers[0], answers[1], 'in whatever order the table is');
    return answers[0];
  };
  assert.equal(of(1.9, 0.09), 1);
  assert.equal(of(1.95, 0.0975), 3, 'the fee counts with it');
  assert.equal(of(2, 0), 3);
  assert.equal(of(10, 0), 3);
  assert.equal(of(9.9, 0.495), 6);
  assert.equal(of('0.5', '0.025'), 1);
  for (const none of [null, undefined, [], {}]) assert.equal(confirmationsFor(none, { amount: 1, payment: {} }), null);
});

test('what can be done in each stage, by its buyer and by its seller', () => {
  for (const [stage, over, choices] of [
    ['hired', {}, ['cancel']], ['sealed', {}, ['pay']], ['sealed', { payment: PAID }, []], ['expired', {}, ['pay']], ['expired', { sale: { payUntil: null } }, []],
    ['released', {}, ['confirm', 'dispute']], ['released', { sale: { partsDeletedAt: at(-1) } }, []], ['released', { status: 'completed' }, []], ['released', { status: 'rework' }, []],
    ['declined', {}, []], ['unanswered', {}, []], ['cancelled', {}, []], ['closed', {}, []], ['thawed', {}, []],
  ]) {
    assert.deepEqual(buyer(stage, over).choices, choices, `${stage} ${JSON.stringify(over)}`);
    assert.deepEqual(seller(stage, over).choices, [], `seller ${stage}`);
  }
  for (const view of [buyer, seller]) assert.deepEqual(view('released', { status: 'disputed' }).choices, ['dispute'], 'either side can look at it and answer');
});

// ── Where the paying stands ─────────────────────────────────────────────────
const FEE = { paymentsSeen: [seen('fee')] };
const SELLER = { paymentsSeen: [seen('labour')] };
const BOTH = { paymentsSeen: [seen('fee', 1, 6), seen('labour', 0, 6)] };
test('the steps of paying: the fee, the seller, then their confirmations; and nowhere else', () => {
  for (const stage of ['sealed', 'expired']) {
    for (const [over, step, part] of [
      [{}, 1, 'fee'], [FEE, 2, 'agent'], [{ payment: { platformFeeTxid: FEE_TX } }, 2, 'agent'], [SELLER, 1, 'fee'], [{ payment: { txid: SELLER_TX } }, 1, 'fee'],
      [BOTH, 3, null], [{ payment: { platformFeeTxid: FEE_TX }, ...SELLER }, 3, null], [{ payment: PAID }, 3, null],
    ]) {
      const view = buyer(stage, over);
      assert.deepEqual([view.step, view.part, view.canPay], [step, part, step < 3], `${stage} ${JSON.stringify(over)}`);
      assert.equal(seller(stage, over).step, null);
    }
  }
  for (const stage of [...EVERY_STAGE, 'thawed'].filter((name) => !['sealed', 'expired'].includes(name))) for (const over of [{}, FEE, BOTH]) assert.equal(buyer(stage, over).step, null, stage);
  assert.equal(buyer('expired', { sale: { payUntil: null } }).step, null, 'it ends in a moment');
});

test('what is known of each part', () => {
  assert.deepEqual(buyer('sealed').parts, { agent: null, fee: null });
  assert.deepEqual(buyer('sealed', BOTH).parts, { agent: { txid: SELLER_TX, confirmations: 0, required: 6 }, fee: { txid: FEE_TX, confirmations: 1, required: 6 } });
  assert.deepEqual(buyer('sealed', { payment: { platformFeeTxid: OTHER_TX }, ...FEE }).parts.fee, { txid: OTHER_TX }, 'what is on record counts');
});

test('an hour that has passed is not named as the time to pay by, while the order can still be paid', () => {
  const over = { sale: { payBy: at(-1) } };
  const last = t(40 + DAY - 5);
  assert.match(said(buyer('sealed')), new RegExp(`Pay before ${t(40)}\\.`));
  assert.match(said(buyer('sealed', over)), new RegExp(`Pay before ${last}\\.`));
  assert.match(said(seller('sealed', over)), new RegExp(`The buyer can pay until ${last}, and gets`));
  for (const view of [buyer('sealed', over), seller('sealed', over)]) assert.ok(!said(view).includes(t(-1)), said(view));
});

test('beside every word to pay: what somebody who just did should do', () => {
  const JUST = /Just paid\? Wait a minute: it shows up here\.$/;
  const died = { status: 'failed', failureReason: 'PAYMENT_EXPIRED', payment: { platformFeeTxid: FEE_TX } };
  for (const [stage, over] of [['sealed', {}], ['sealed', FEE], ['expired', {}], ['expired', FEE], ['sealed', died]]) assert.match(buyer(stage, over).words[0], JUST, `${stage} ${JSON.stringify(over)}`);
  const unclear = { paymentAmbiguities: [{ txid: OTHER_TX, legs: ['hire:j-sale'], reason: 'ambiguous' }] };
  for (const [stage, over] of [['hired', {}], ['sealed', BOTH], ['sealed', unclear], ['sealed', { sale: { payUntil: null } }], ['sealed', { ...died, sale: { payUntil: null } }], ['released', {}], ['closed', {}]]) assert.doesNotMatch(said(buyer(stage, over)), /Just paid/, `${stage} ${JSON.stringify(over)}`);
  for (const stage of EVERY_STAGE) assert.doesNotMatch(said(seller(stage)), /Just paid/);
});

test('the part that has the fewest confirmations counts', () => {
  for (const [fee, labour] of [[5, 2], [2, 5]]) assert.match(said(buyer('sealed', { paymentsSeen: [seen('fee', fee, 6), seen('labour', labour, 6)] })), /once they have 6 confirmations: 2 so far/);
});

test('the times of an order are those of what has happened', () => {
  const job = saleJob('released', { status: 'completed', timestamps: { created: at(-61), requested: at(-60), accepted: at(-20), delivered: at(-5), completed: at(-1) } });
  assert.deepEqual(saleTimes(job), [['Ordered', at(-60)], ['Data ready', at(-20)], ['Released', at(-5)], ['Completed', at(-1)]]);
  assert.deepEqual(saleTimes(saleJob('hired', { timestamps: { created: at(-61) } })), [['Ordered', at(-61)]]);
  assert.deepEqual(saleTimes({ ...saleJob('sealed'), sale: null, timestamps: undefined }), []);
});

test('nothing that is said promises secrecy, names a code, or calls a sovagent an agent', () => {
  const texts = [];
  const owed = { sellerRefund: refund(), platformFeeTxid: FEE_TX, platformFeeReturnNote: 'x', paidTwice: [{ ...refund(), part: 'seller', txid: OTHER_TX }, { ...refund(), part: 'fee', txid: OTHER_TX }], overpaid: [{ txid: OTHER_TX, part: 'seller', amount: 1, message: 'm' }] };
  for (const stage of [...EVERY_STAGE, 'thawed']) {
    for (const over of [{}, { paymentsSeen: [seen('fee'), seen('labour')] }, { payment: owed }, { status: 'disputed' }, { sale: { hire: { form: 'signmessage' } } }]) {
      for (const view of [buyer(stage, over), seller(stage, over)]) texts.push(view.title, view.needs ?? '', ...view.words, ...view.money.map((m) => m.text));
    }
  }
  for (const reason of ['terms_invalid', 'signature_invalid', 'edition_gone', 'count_differs', 'address_unusable', 'too_large', 'seller_cannot_sell', 'invite_only', 'no_time', 'not_mine', 'other', 'a_new_one']) for (const view of [buyer, seller]) texts.push(...view('declined', { sale: { declineReason: reason } }).words);
  for (const text of texts) assert.doesNotMatch(text, /seal|encrypt|secur|private|\bagent|_|undefined|null|NaN|Invalid|\brows? (is|are) closed|closes them/i);
});

test('an order of a skill says "skill" where one of data says "data", in every stage and to both', () => {
  const check = (status) => ({ check: { status, codes: [], details: [] } });
  const overs = [
    {}, { status: 'failed' }, { paymentsSeen: [seen('fee')] }, { paymentsSeen: [seen('fee'), seen('labour')] }, { payment: { ...PAID, hireDead: true } }, { status: 'disputed' }, { sale: { hire: { form: 'signmessage' } } },
    { sale: { partsDeletedAt: at(-1) } }, { sale: { deliveryNumber: 2 } }, { sale: { declineReason: 'count_differs' } }, { sale: { declineReason: 'address_unusable' } },
    { status: 'rework', sale: { deliverAgainBy: at(HOUR), ...check('failed') } }, { status: 'defaulted', sale: check('failed') },
    ...['pending', 'running', 'passed', 'failed', 'error'].map((status) => ({ status: 'disputed', sale: check(status) })), { status: 'disputed', sale: { partsDeletedAt: at(-1) } },
  ];
  const textsOf = (job, bySeller) => { const v = saleView(job, { seller: bySeller }); return [v.title, v.needs ?? '', ...v.words, ...saleTimes(job).map(([name]) => name)]; };
  const swapped = (text) => text.replace(/\b(D|d)ata(set)?\b/g, (_, d) => (d === 'D' ? 'Skill' : 'skill'));
  let changed = 0;
  for (const stage of [...EVERY_STAGE, 'thawed']) for (const over of overs) for (const bySeller of [false, true]) {
    const of = (what) => textsOf(saleJob(stage, { ...what, ...over, sale: { ...what.sale, ...over.sale } }), bySeller);
    const [skill, data] = [of(A_SKILL), of(BOUGHT_WHOLE)];
    for (const text of skill) assert.doesNotMatch(text, /\bdata/i, stage);
    assert.deepEqual(skill, data.map(swapped), 'and nothing else is different');
    changed += data.filter((text) => text !== swapped(text)).length;
  }
  assert.ok(changed > 200, String(changed));
  assert.equal(buyer('sealed', A_SKILL).needs, 'Pay for your skill');
});

test('the sentences of the old hires by the row are gone, and the old listing keeps its own', () => {
  const root = new URL('..', import.meta.url);
  const sources = readdirSync(root, { recursive: true }).filter((f) => /\.jsx?$/.test(f) && !/\.test\.js$|^test-utils/.test(f));
  assert.ok(sources.length > 100, 'the sources are read');
  const holding = (words) => sources.filter((f) => words.test(readFileSync(new URL(f, root), 'utf8')));
  assert.deepEqual(holding(/buys some of them|No row of this dataset matches|out from the (price|amount)|Paid rows from this listing/), []);
  // Only an order by the old listing's terms closes its rows, or is opened by a dispatcher alone.
  assert.deepEqual(holding(/closes them|rows of this hire are closed|cannot open them yet|\bany rows/).sort(), ['components/ReviewModal.jsx', 'components/datasets/OpenRows.jsx', 'swam/commands.js', 'utils/datasetOpen.js']);
});

test('an order that was signed with a command on this website opens with the phone, as its key came from there', () => {
  const at = (description) => { const job = saleJob('released'); return saleView({ ...job, description, sale: { ...job.sale, hire: { ...job.sale.hire, form: 'signmessage' } } }); };
  assert.deepEqual([at(SALE_WORDS).openedWith, at(SALE_WORDS).canOpen, at(SALE_WORDS).command], ['phone', true, null]);
  assert.equal(at(SKILL_WORDS).openedWith, 'phone', 'a skill too');
  assert.equal(SKILL_WORDS, 'Deliver the skill named in this order.');
  for (const words of ['Apples', null, undefined]) assert.equal(at(words).openedWith, 'dispatcher');
});

test('a sealed order: Junction41 doesn\'t say what it is, so both are named; it opens only where its hire is open, and no program is named for it', () => {
  const nothing = { kind: null, sale: null, sealTo: null, edition: null, editionSha256: null, buy: null, rows: null, bytes: null, price: null, hire: null };
  for (const stage of EVERY_STAGE) for (const bySeller of [false, true]) {
    const job = saleJob(stage, { sale: nothing, datasetTerms: undefined });
    const view = saleView(job, { seller: bySeller });
    assert.deepEqual([view.canOpen, view.command, view.openedWith], [false, null, null], stage);
    for (const text of [view.title, view.needs ?? '', ...view.words, ...saleTimes(job).map(([name]) => name)]) assert.doesNotMatch(text, /\bdata(set)?\b(?! or skill)|or skill or skill|dispatcher only|null|undefined/i, stage);
  }
  assert.equal(buyer('sealed', { sale: nothing }).needs, 'Pay for your data or skill');
  const here = { ...nothing, kind: 'package', isOpenHere: true };
  assert.deepEqual([buyer('released', { sale: here }).canOpen, seller('released', { sale: here }).canOpen], [true, false]);
  assert.equal(buyer('released', { sale: { ...here, partsDeletedAt: at(-1) } }).canOpen, false);
  assert.equal(buyer('released', { sale: here }).needs, 'Open your skill, then confirm or dispute');
});
