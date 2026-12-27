// The seller's no to a hire: who can say it, what it costs them, what each side reads, and that it is told apart from a hire that the buyer cancelled.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterNo, canSayNo, HIDDEN_IN_NOTE, isDeclined, NO_REASONS, noRefusal, noteProblem, refundTime, shownStatus } from './declined.js';
import { canLeaveReview, isJobReviewable } from './jobReview.js';
import { stepperTerminal } from './jobStepperLabel.js';
import { endedUnpaid, takesLatePayment } from './paymentState.js';

const DECLINED = { reason: 'no_time', message: 'The seller has no time for this now. Try again later, or look for another seller.', note: null };
const job = (over = {}) => ({ id: 'j1', status: 'requested', declined: null, sale: null, payment: { txid: null, platformFeeTxid: null, verified: false }, paymentsSeen: [], timestamps: {}, signatures: {}, ...over });
const no = (over) => job({ status: 'cancelled', declined: DECLINED, ...over });

test('a no can be said to a hire that waits, paid or not, and to one that was taken as long as nothing of it is paid or on its way', () => {
  assert.equal(canSayNo(job()), true);
  assert.equal(canSayNo(job({ status: 'accepted' })), true);
  assert.equal(canSayNo(job({ paymentsSeen: undefined, payment: undefined })), true);
  for (const over of [{ payment: { txid: 'a', platformFeeTxid: 'b' } }, { payment: { platformFeeTxid: 'b' } }, { paymentsSeen: [{ txid: 'c', side: 'labour' }] }]) assert.equal(canSayNo(job(over)), true);
  assert.equal(canSayNo(job({ sale: { stage: 'hired' } })), false);
  for (const [why, over] of [
    ['the price is on record', { payment: { txid: 'a' } }], ['the fee is on record', { payment: { platformFeeTxid: 'b' } }], ['a payment was seen', { paymentsSeen: [{ txid: 'c', side: 'fee' }] }],
    ['an order for data: its program answers', { sale: { stage: 'hired' } }],
    ...['in_progress', 'delivered', 'completed', 'cancelled', 'disputed', 'failed'].map((status) => [status, { status }]),
  ]) assert.equal(canSayNo(job({ status: 'accepted', ...over })), false, why);
});

test('what a no costs: the price if it is paid or on its way, and Junction41 its fee', () => {
  assert.equal(afterNo(job({ amount: 2, payment: { txid: 'a', platformFeeTxid: 'b' } })), 'price');
  assert.equal(afterNo(job({ amount: 2, payment: { txid: 'a' } })), 'price');
  assert.equal(afterNo(job({ amount: 2, paymentsSeen: [{ txid: 'c', side: 'fee' }, { txid: 'c', side: 'labour' }] })), 'price');
  assert.equal(afterNo(job({ amount: 2, payment: { platformFeeTxid: 'b' } })), 'fee');
  assert.equal(afterNo(job({ amount: 2, paymentsSeen: [{ txid: 'c', side: 'fee' }] })), 'fee');
  assert.equal(afterNo(job({ amount: 2 })), null);
  assert.equal(afterNo(job({ amount: 2, payment: undefined, paymentsSeen: undefined })), null);
});

test('how long the seller has to pay it back: as it was when the hire was made, and for an old one the least that a listing can give', () => {
  assert.equal(refundTime(job({ terms: { refundHours: 96 } })), 'within 96 hours');
  for (const terms of [null, undefined, { refundHours: null }]) assert.equal(refundTime(job({ terms })), 'within the time that the listing gives for it, 72 hours at least,');
});

test('an older Junction41 takes no such no, and shows it by saying nothing of `declined`', () => {
  const { declined: _, ...older } = job();
  assert.equal(canSayNo(older), false);
});

test('the four reasons, in the words of whoever says no', () => {
  assert.deepEqual(Object.keys(NO_REASONS), ['invite_only', 'no_time', 'not_mine', 'other']);
  for (const words of Object.values(NO_REASONS)) assert.doesNotMatch(words, /_|\bagent\b/);
});

test('a hire that was declined is called so, and not cancelled, unpaid or rejected', () => {
  assert.equal(shownStatus(no()), 'declined');
  assert.equal(shownStatus(job({ status: 'cancelled' })), 'cancelled');
  assert.equal(shownStatus(job({ status: 'accepted' })), 'accepted');
  assert.equal(isDeclined(no()), true);
  assert.equal(isDeclined(job({ status: 'cancelled' })), false);
  assert.equal(isDeclined(null), false);
  assert.deepEqual(stepperTerminal('declined'), { label: 'Declined', tone: 'neutral' });
  assert.equal(endedUnpaid(no({ signatures: { acceptance: 's' } })), false, 'taken first, then declined: it did not run out of time');
  assert.equal(endedUnpaid(job({ status: 'cancelled', signatures: { acceptance: 's' } })), true);
  assert.equal(takesLatePayment(no()), true, 'who paid all the same reports it, and is owed it back');
});

test('nobody rates a hire that was declined, also when a payment came after it', () => {
  const paid = { payment: { txid: 'a', platformFeeTxid: 'b', verified: true } };
  assert.equal(canLeaveReview(no(paid)), false);
  assert.equal(isJobReviewable(no(paid)), false);
  assert.equal(canLeaveReview(job({ status: 'cancelled', ...paid })), true, 'one that the buyer cancelled can be, as before');
});

test('why a no was not taken, and what to do now', () => {
  const says = (code, over, more) => noRefusal({ code, status: 409, says: `server: ${code}`, ...more }, job(over));
  assert.equal(says('PAYMENT_UNDER_WAY', { status: 'accepted' }), "A payment for this hire is here or on its way, so you can't say no any more. Nothing was changed. Do the work. Or tell the buyer that you can't: when they open a dispute, you give the money back as usual.");
  assert.match(says('PAYMENT_UNDER_WAY', { status: 'requested' }), /when they cancel the hire, you give the money back as usual\.$/);
  assert.equal(says('CHAIN_UNAVAILABLE', {}, { status: 503 }), "There may be a payment for this hire, and Junction41 can't read the chain just now. Nothing was changed. Try again in a minute.");
  assert.equal(says('INVALID_STATUS'), 'This hire has begun, or it is over, so there is nothing to say no to any more. This page now shows how it stands.');
  assert.equal(says('VALIDATION_ERROR', {}, { status: 400 }), "Junction41 didn't take this. Write the note in plain letters, without signs that nobody can see, or leave it out.");
  assert.equal(says('SOMETHING_NEW'), 'server: SOMETHING_NEW');
  assert.equal(says('SOMETHING_NEW', {}, { says: undefined }), "That didn't work, and nothing was changed. Try again in a minute.");
  for (const more of [{ status: undefined }, { status: 502 }]) {
    assert.equal(says('UNREACHABLE', {}, { ...more, says: undefined }), "Junction41 didn't answer, so this page doesn't know whether it has your no. If the hire still waits for you, say it once more: it counts only once.");
  }
});

const CANT_BE_SEEN = "The note has characters in it that can't be seen. Write it as plain text.";
test('a note is counted as Junction41 counts it, where an emoji is two', () => {
  for (const text of ['', 'Back on Monday', 'x'.repeat(200), '\u{1F600}'.repeat(100), `${'x'.repeat(198)}\u{1F600}`, 'ça va, 日本語, עברית: 5 € “ja”']) assert.equal(noteProblem(text), null, text);
  for (const text of ['x'.repeat(201), '\u{1F600}'.repeat(101), `${'x'.repeat(199)}\u{1F600}`]) {
    assert.equal(noteProblem(text), 'The note is too long: it can have 200 characters, and an emoji counts as two or more.', text);
  }
});

test('a note with a character that can\'t be seen is told so in the words of Junction41', () => {
  for (const char of ['\u200B', '\u200D', '\u202E', '\u2066', '\u00AD', '\uFEFF', '\u0007', '\u0085', '\u2028', '\uE000', '\uFFFC', '\uFFFD', '\uD83D', '\uDE00', '\u{E0041}']) {
    assert.equal(noteProblem(`Back on${char} Monday`), CANT_BE_SEEN, char.codePointAt(0).toString(16));
  }
});

const REPO = path.resolve(import.meta.dirname, '../..');
const SERVER = [REPO.replace(/wt-dash-/, 'wt-j41-'), path.resolve(REPO, '../junction41')].find((d) => fs.existsSync(path.join(d, 'src/api/shapes/data.ts')));
test('both rules of the note are the ones of the server', { skip: !SERVER && 'the backend repo is not beside this one' }, () => {
  const from = (file) => fs.readFileSync(path.join(SERVER, file), 'utf8');
  const takes = from('src/api/shapes/data.ts');
  assert.match(takes, /const note = z\.string\(\)\.max\(200\)/);
  assert.ok(takes.includes(CANT_BE_SEEN.replace("'", "\\'")), 'its words');
  const rule = from('src/authenticity/statement-message.ts');
  for (const part of HIDDEN_IN_NOTE) assert.ok(rule.includes(String(part)), String(part));
});
