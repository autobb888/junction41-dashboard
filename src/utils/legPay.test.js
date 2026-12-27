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
  assert.deepEqual(extensionLegState({ agentTxid: A, feeTxid: null, status: 'approved' }), { agent: true, fee: false, done: false });
  assert.deepEqual(extensionLegState({ agentTxid: A, feeTxid: B, status: 'paid' }), { agent: true, fee: true, done: true });
  assert.deepEqual(extensionLegState(undefined), { agent: false, fee: false, done: false });
  assert.deepEqual(reactivationLegState({ status: 'paused', reactivationInvoice: { legsRecorded: { agent: true, fee: false } } }), { agent: true, fee: false, done: false });
  assert.deepEqual(reactivationLegState({ status: 'in_progress', reactivationInvoice: null }), { agent: false, fee: false, done: true });
});

test('the ambiguity notice lists the txids the watcher would not guess', () => {
  assert.equal(ambiguityNotice({ paymentAmbiguities: [] }), null);
  assert.equal(ambiguityNotice({}), null);
  assert.deepEqual(ambiguityNotice({ paymentAmbiguities: [{ txid: A, legs: ['ext:1', 'ext:2'] }, { txid: 'bad' }] }), { message: AMBIGUOUS_PAYMENT_MESSAGE, txids: [A] });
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
  assert.equal(ext[0].message, `You paid 3 VRSCTEST toward a top-up that can no longer be finished because the job moved on. It was not applied. ${m.STRANDED_RETURN_FALLBACK}`);
  assert.equal(ext[1].message, 'From the backend.');
  assert.match(m.STRANDED_RETURN_FALLBACK, /returned by the sovagent and the platform fee by the platform/);
  assert.doesNotMatch(`${ext[0].message} ${m.strandedNotices(job)[0].message}`, /contact support/i);
  assert.deepEqual(m.strandedNotices({}), []);
  // Paid to an address that no longer counts: not paid twice, and what became of it is the server's own message.
  const back = { txid: 'e'.repeat(64), part: 'seller', legId: 'hire2:x', amount: 5, status: 'owed', message: 'It comes back.', revokedIn: 1400001 };
  const job2 = { currency: 'VRSCTEST', payment: { paidTwice: [back, { ...back, revokedIn: undefined }] } };
  assert.deepEqual(m.strandedNotices(job2), [{ id: 'hire2:x', message: "You paid 5 VRSCTEST to an address that no longer counts: the seller's VerusID was revoked in block 1400001, before your payment was in a block. So it doesn't count here. It comes back.", txids: ['e'.repeat(64)] }]);
  assert.deepEqual(m.strandedNotices({ ...job2, sale: { stage: 'sealed' } }), [], 'the card of the order says it');
});

test('a hosted hire: what is still needed, and what comes back, names the owner', async () => {
  const m = await import('./legPay.js');
  assert.equal(m.missingLegText({ agent: false, fee: true }, 'the owner mia@'), 'Payment to the owner mia@ still needed.');
  assert.equal(m.missingLegText({ agent: false, fee: true }), 'Payment to the sovagent still needed.');
  const job = { currency: 'VRSCTEST', runBy: { ownerName: 'mia@' }, strandedReactivationPayments: [{ id: 'r1', paid: 2 }], payment: { paidTwice: [{ txid: 'a'.repeat(64), amount: 2, revokedIn: 9 }] } };
  const [back, revoked] = m.strandedNotices(job).map(({ message }) => message);
  assert.match(back, /What you paid to the owner of this sovagent comes back from them, and the platform fee from Junction41\./);
  assert.match(revoked, /the VerusID of the owner of this sovagent was revoked in block 9/);
});
