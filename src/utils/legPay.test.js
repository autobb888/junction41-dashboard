// Follow-up Task 8: the leg payment helpers (utils/legPay.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isTxid, legQrQuery, legPayBody, extensionLegState, reactivationLegState, ambiguityNotice, AMBIGUOUS_PAYMENT_MESSAGE, LEG_COPY } from './legPay.js';

const A = 'a'.repeat(64);
const B = 'B'.repeat(64);

test('a txid is 64 hex characters, trimmed; an opid is not', () => {
  assert.equal(isTxid(A), true);
  assert.equal(isTxid(` ${B} `), true);
  for (const bad of ['', 'opid-1', A.slice(1), `${A}0`, 'g'.repeat(64), null, undefined]) assert.equal(isTxid(bad), false, String(bad));
});

test('the invoice query names the leg and its id; the hire has none', () => {
  assert.equal(legQrQuery('agent', { kind: 'extension', id: 'e1' }), 'type=agent&leg=extension&legId=e1');
  assert.equal(legQrQuery('fee', { kind: 'reactivation', id: 'r 1' }), 'type=fee&leg=reactivation&legId=r+1');
  assert.equal(legQrQuery('agent'), 'type=agent');
  assert.equal(legQrQuery('fee', { kind: 'hire', id: 'j1' }), 'type=fee');
});

test('separate: each filled, open leg goes as its own field; one txid is never both legs', () => {
  assert.deepEqual(legPayBody({ mode: 'separate', agentTxid: A }, { agent: true, fee: true }), { body: { agentTxid: A } });
  assert.deepEqual(legPayBody({ mode: 'separate', feeTxid: B }, { agent: true, fee: true }), { body: { feeTxid: B } });
  assert.deepEqual(legPayBody({ mode: 'separate', agentTxid: A, feeTxid: B }, { agent: true, fee: true }), { body: { agentTxid: A, feeTxid: B } });
  // a leg already recorded is never sent again, even if its box were filled
  assert.deepEqual(legPayBody({ mode: 'separate', agentTxid: A, feeTxid: B }, { agent: false, fee: true }), { body: { feeTxid: B } });
});

test('combined: only the CLI\'s one transaction for both, and only while both legs are open', () => {
  assert.deepEqual(legPayBody({ mode: 'combined', txid: A }, { agent: true, fee: true }), { body: { txid: A } });
  assert.deepEqual(legPayBody({ mode: 'combined', txid: A }, { agent: false, fee: true }), { error: LEG_COPY.nothing });
});

test('refusals: nothing pasted, or a malformed txid', () => {
  assert.deepEqual(legPayBody({ mode: 'separate' }, { agent: true, fee: true }), { error: LEG_COPY.nothing });
  assert.deepEqual(legPayBody({ mode: 'separate', agentTxid: 'opid-9' }, { agent: true, fee: true }), { error: LEG_COPY.badTxid });
  assert.deepEqual(legPayBody({ mode: 'combined', txid: 'xyz' }, { agent: true, fee: true }), { error: LEG_COPY.badTxid });
});

test('leg state from the extension row and from the job\'s reactivation invoice', () => {
  assert.deepEqual(extensionLegState({ agentTxid: A, feeTxid: null, status: 'approved' }), { agent: true, fee: false, done: false, isGone: false });
  assert.deepEqual(extensionLegState({ agentTxid: A, feeTxid: B, status: 'paid' }), { agent: true, fee: true, done: true, isGone: false });
  assert.deepEqual(extensionLegState(undefined), { agent: false, fee: false, done: false });
  for (const status of ['expired', 'stranded', 'closed', 'rejected', 'unpaid', 'pending']) assert.equal(extensionLegState({ agentTxid: null, feeTxid: null, status }).isGone, true, status);
  assert.deepEqual(reactivationLegState({ status: 'paused', reactivationInvoice: { legsRecorded: { agent: true, fee: false } } }), { agent: true, fee: false, done: false });
  assert.deepEqual(reactivationLegState({ status: 'in_progress', reactivationInvoice: null }), { agent: false, fee: false, done: true });
});

test('the ambiguity notice lists the txids the watcher would not guess', () => {
  assert.equal(ambiguityNotice({ paymentAmbiguities: [] }), null);
  assert.equal(ambiguityNotice({}), null);
  assert.deepEqual(ambiguityNotice({ paymentAmbiguities: [{ txid: A, legs: ['ext:1', 'ext:2'] }, { txid: 'bad' }] }), { message: AMBIGUOUS_PAYMENT_MESSAGE, txids: [A] });
});

test('a payment that fits two orders: the sentence of the server, until when it waits, and nobody is told that a block is missing', async () => {
  const { seenForLeg, seenText } = await import('./legPay.js');
  const { shortTime } = await import('./date.js');
  const until = '2027-01-02T09:00:00Z';
  const wait = (txid, over) => ({ txid, legs: ['hire:j1', 'hire:j2'], reason: 'ambiguous', message: 'We see a payment of 2 VRSC. Pay the part of the one that you meant.', until, ...over });
  const back = `If you haven't paid it by ${shortTime(until)}, these orders end and the seller owes you the money back.`;
  assert.deepEqual(ambiguityNotice({ paymentAmbiguities: [wait(A), wait(B)] }), { message: `We see a payment of 2 VRSC. Pay the part of the one that you meant. ${back}`, txids: [A, B] }, 'said once for both');
  assert.equal(ambiguityNotice({ paymentAmbiguities: [wait(A, { until: null })] }).message, 'We see a payment of 2 VRSC. Pay the part of the one that you meant.');
  assert.equal(ambiguityNotice({ paymentAmbiguities: [wait(A, { message: undefined })] }).message, AMBIGUOUS_PAYMENT_MESSAGE, 'a server that says nothing of it');

  const paymentsSeen = [{ txid: A, leg: 'hire:j1', side: 'labour', confirmations: 3, required: 1 }];
  const of = (...list) => seenText(seenForLeg({ paymentsSeen, paymentAmbiguities: list }, 'hire:j1').agent);
  assert.equal(of(wait(A)), 'We see a payment that fits more than one of your orders, so it waits.');
  for (const other of [[], [wait(B)], [wait(A, { reason: 'extra' })], [wait(A, { legs: ['hire:j2'] })]]) assert.equal(of(...other), 'We see your payment. It is confirmed, and this page goes on in a moment.');
});

test('an unclear payment is named by whoever sent it, and the other side only reads that it came', async () => {
  const { theirUnclearNotice } = await import('./legPay.js');
  const mixed = { paymentAmbiguities: [{ txid: A, legs: ['hire:j1', 'ext:1'], reason: 'ambiguous' }, { txid: B, legs: ['refund:j1'], reason: 'ambiguous' }] };
  assert.deepEqual(ambiguityNotice(mixed).txids, [A], 'the buyer is asked for their own alone');
  for (const leg of ['refund:j1', 'srefund:hire:j1']) {
    const refund = { paymentAmbiguities: [{ txid: B, legs: [leg], reason: 'ambiguous' }] };
    assert.equal(ambiguityNotice(refund), null);
    assert.deepEqual(theirUnclearNotice(refund, true), { message: "A payment came that may be your refund, and it isn't clear yet. The seller says what it was for, so there is nothing for you to do.", txids: [B] });
    assert.equal(theirUnclearNotice(refund, false), null);
  }
  assert.match(theirUnclearNotice({ ...mixed, runBy: { ownerName: 'olive@' } }, true).message, /The owner of this sovagent says what it was for/);
  assert.deepEqual(theirUnclearNotice(mixed, false), { message: "A payment of the buyer came, and it isn't clear yet what it was for. The buyer says that, so there is nothing for you to do.", txids: [A] });
  const extra = { paymentAmbiguities: [{ txid: A, legs: ['ext:1'], reason: 'extra' }, { txid: 'bad', legs: ['ext:1'] }] };
  for (const isBuyer of [true, false]) for (const none of [extra, {}, null]) assert.equal(theirUnclearNotice(none, isBuyer), null);
});

test('a refund on its way: which one pays this, and how far it is', async () => {
  const { onItsWay, wayText } = await import('./legPay.js');
  const seen = (over) => ({ txid: A, leg: 'refund:j1', side: 'labour', confirmations: 0, required: 6, ...over });
  assert.deepEqual(onItsWay([seen({ txid: B, leg: 'refund:j2' }), seen()], 'refund:j1'), seen());
  for (const list of [undefined, null, [], 'x', [null, seen({ txid: 'bad' }), seen({ leg: 'srefund:hire:j1' })]]) assert.equal(onItsWay(list, 'refund:j1'), null);
  assert.equal(wayText(seen()), "Your payment is on its way, waiting for a block. Don't pay again.");
  assert.equal(wayText(seen({ confirmations: 2 })), "Your payment is in the chain, with 2 of the 6 confirmations that it needs. Don't pay again.");
});

test('no dashboard surface sends one txid as both legs any more', () => {
  for (const f of ['../components/JobActions.jsx', '../components/Chat.jsx', '../components/chat/BudgetCards.jsx', '../components/LegPay.jsx']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /agentTxid: (\w+)\.trim\(\), feeTxid: \1\.trim\(\)/, f);
    assert.doesNotMatch(src, /\{ agentTxid: txidInput\.trim\(\), feeTxid: txidInput\.trim\(\) \}/, f);
  }
});

// Task 8 fix round 1 (I4, M2, I6).
test('fix round 1: missing leg, half-paid extensions, extra and stranded notices', async () => {
  const m = await import('./legPay.js');
  assert.equal(m.missingLeg({ agent: true, fee: false }), 'fee');
  assert.equal(m.missingLeg({ agent: false, fee: true }), 'agent');
  assert.equal(m.missingLeg({ agent: true, fee: true }), null);
  assert.equal(m.missingLeg({ agent: false, fee: false }), null);
  assert.equal(m.missingLegText({ agent: true, fee: false }), 'Fee payment still needed.');
  assert.deepEqual(m.openFromRecorded({ agent: true, fee: false }), { agent: false, fee: true });
  const job = {
    currency: 'VRSCTEST',
    extensionsAwaitingConfirmation: [
      { extensionId: 'a', legsRecorded: { agent: true, fee: false } },
      { extensionId: 'b', legsRecorded: { agent: true, fee: true } },
    ],
    paymentAmbiguities: [{ txid: 'a'.repeat(64), legs: ['ext:a'], reason: 'extra' }, { txid: 'b'.repeat(64), legs: ['ext:a', 'ext:b'], reason: 'ambiguous' }],
    strandedReactivationPayments: [{ id: 'r1', paid: 2, agentTxid: 'c'.repeat(64), feeTxid: null }],
  };
  assert.deepEqual(m.halfPaidExtensions(job).map((e) => e.extensionId), ['a']);
  assert.deepEqual(m.extraPaymentNotice(job), { message: m.EXTRA_PAYMENT_MESSAGE, txids: ['a'.repeat(64)] });
  assert.deepEqual(m.ambiguityNotice(job).txids, ['b'.repeat(64)]);
  assert.deepEqual(m.strandedNotices(job), [{ id: 'r1', message: `You paid 2 VRSCTEST for a reactivation that was closed before it was paid in full. It was not applied. ${m.STRANDED_RETURN_FALLBACK}`, txids: ['c'.repeat(64)] }]);
  // Final fix wave (T5): the fallbacks never say "contact support"; the backend's own message wins when it sends one.
  const ext = m.strandedNotices({ currency: 'VRSCTEST', strandedExtensionPayments: [{ id: 'e1', paid: 3, agentTxid: 'd'.repeat(64), feeTxid: null }, { id: 'e2', paid: 1, agentTxid: null, feeTxid: null, message: 'From the backend.' }] });
  assert.equal(ext[0].message, `You paid 3 VRSCTEST for more time, or for a higher price, in this hire, but it can't count any more. ${m.STRANDED_RETURN_FALLBACK}`);
  assert.equal(ext[1].message, 'From the backend.');
  assert.match(m.STRANDED_RETURN_FALLBACK, /returned by the sovagent and Junction41's fee by Junction41/);
  assert.doesNotMatch(`${ext[0].message} ${m.strandedNotices(job)[0].message}`, /contact support/i);
  assert.deepEqual(m.strandedNotices({}), []);
  // Paid to an address that no longer counts: not paid twice, and what became of it is the server's own message.
  const back = { txid: 'e'.repeat(64), part: 'seller', legId: 'hire2:x', amount: 5, status: 'owed', message: 'It comes back.', revokedIn: 1400001 };
  const job2 = { currency: 'VRSCTEST', payment: { paidTwice: [back] } };
  assert.deepEqual(m.strandedNotices(job2), [{ id: 'hire2:x', message: "You paid 5 VRSCTEST to an address that no longer counts: the seller's VerusID was revoked in block 1400001, before your payment was in a block. So it doesn't count here. It comes back.", txids: ['e'.repeat(64)] }]);
  assert.deepEqual(m.strandedNotices({ ...job2, sale: { stage: 'sealed' } }), [], 'the card of the order says it');
});

test('what came for a part of Junction41 and counted for nothing: each with the words of the server, and those that went back say so', async () => {
  const m = await import('./legPay.js');
  const [late, twice] = ['a', 'b'].map((c) => c.repeat(64));
  const fee = { part: 'fee', status: 'owed', refundTxid: null, paymentConfirmed: null };
  const job = { id: 'j1', currency: 'VRSCTEST', payment: { paidTwice: [
    { ...fee, txid: late, legId: 'hire:j1', amount: 0.05000123, message: `0.05000123 VRSCTEST came for Junction41's part with payment ${late}, and that part can't be paid any more. Junction41 sends it back to your VerusID.` },
    { ...fee, txid: twice, legId: 'ext:e1', amount: 0.01000007, status: 'refunded', refundTxid: 'c'.repeat(64), message: `Junction41 returned this fee (transaction ${'c'.repeat(64)}).` },
    { ...fee, txid: twice, legId: null, amount: 1, message: 'It comes back.' },
  ] } };
  assert.deepEqual(m.strandedNotices(job), [
    { id: `hire:j1 ${late}`, message: "0.05000123 VRSCTEST came for Junction41's part, and that part can't be paid any more. Junction41 sends it back to your VerusID.", txids: [late] },
    { id: `ext:e1 ${twice}`, message: '0.01000007 VRSCTEST came for nothing. Junction41 returned this fee.', txids: ['c'.repeat(64)], isDone: true },
    { id: `fee ${twice}`, message: '1 VRSCTEST came for nothing. It comes back.', txids: [twice] },
  ]);
  assert.deepEqual(m.strandedNotices({ ...job, sale: { stage: 'sealed' } }), []);
});

test('what the seller was paid a second time: the sentence of the server, and the number of the payment below it, or that of the refund', async () => {
  const m = await import('./legPay.js');
  const [paid, sent] = ['a', 'b'].map((c) => c.repeat(64));
  const again = { txid: paid, part: 'seller', leg: 'hire:j1', legId: `hire:j1:again:${paid}`, amount: 5, status: 'owed', refundTxid: null, paymentConfirmed: true,
    message: `You paid the seller 5 VRSCTEST for this hire a second time, with transaction ${paid}. Only the seller can send it back.` };
  const told = (over, job) => m.strandedNotices({ currency: 'VRSCTEST', payment: { paidTwice: [{ ...again, ...over }] }, ...job });
  assert.deepEqual(told(), [{ id: again.legId, message: 'You paid the seller 5 VRSCTEST for this hire a second time. Only the seller can send it back.', txids: [paid] }]);
  const back = { status: 'refunded', refundTxid: sent, message: `The sovagent refunded its part (transaction ${sent}).` };
  assert.deepEqual(told(back), [{ id: again.legId, message: 'You paid the seller 5 VRSCTEST a second time. The sovagent refunded its part.', txids: [sent], isDone: true }]);
  assert.match(told({ message: undefined })[0].message, /^You paid the seller 5 VRSCTEST a second time\. The sovagent's part is returned by the sovagent/, 'a server that says nothing of it');
  assert.match(told({ message: undefined }, { runBy: { ownerName: 'mia@' } })[0].message, /^You paid the owner of this sovagent 5 VRSCTEST a second time\./);
  assert.deepEqual(told({ ...back, revokedIn: 9 })[0].txids, [sent]);
  assert.deepEqual(told({}, { sale: { stage: 'released' } }), []);
});

test('a payment that came a second time, until it is confirmed enough: it counts for nothing, and nobody has to ask support', async () => {
  const m = await import('./legPay.js');
  const txid = 'a'.repeat(64);
  const job = { paymentAmbiguities: [{ txid, legs: ['hire:j1'], reason: 'extra' }] };
  const { message, txids } = m.extraPaymentNotice(job);
  assert.deepEqual(txids, [txid]);
  assert.match(message, /a second time.*It counts for nothing\. Once it is confirmed enough, this page says who owes it back to you\.$/);
  assert.doesNotMatch(message, /support/i);
  assert.equal(m.extraPaymentNotice({ ...job, payment: { paidTwice: [{ txid, part: 'seller' }] } }), null, 'it stands with what goes back by now');
});

test('a hosted hire: what is still needed, and what comes back, names the owner', async () => {
  const m = await import('./legPay.js');
  assert.equal(m.missingLegText({ agent: false, fee: true }, 'the owner mia@'), 'Payment to the owner mia@ still needed.');
  assert.equal(m.missingLegText({ agent: false, fee: true }), 'Payment to the sovagent still needed.');
  const job = { currency: 'VRSCTEST', runBy: { ownerName: 'mia@' }, strandedReactivationPayments: [{ id: 'r1', paid: 2 }], payment: { paidTwice: [{ txid: 'a'.repeat(64), amount: 2, revokedIn: 9 }] } };
  const [back, revoked] = m.strandedNotices(job).map(({ message }) => message);
  assert.match(back, /What you paid to the owner of this sovagent comes back from them, and Junction41's fee from Junction41\./);
  assert.match(revoked, /the VerusID of the owner of this sovagent was revoked in block 9/);
});
