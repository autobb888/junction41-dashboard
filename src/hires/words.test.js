import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadModule } from '../test-utils/loadModule.js';
import { awardWords, endedText, faultWords, hireWords, isAlarm, monthNow, monthOf, orderWords, waitWords } from './words.js';

const { PRICE_ANSWERS } = await loadModule('hires/sdk/sealed-hire/price-question.ts');
const read = (file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
const codesIn = (file, pattern) => [...read(file).matchAll(pattern)].map((m) => m[1]);

/** For a seller's program, or a mistake in one of ours. */
const NOT_THE_BUYERS = ['HIRE_OTHER_INTAKE_KEY', 'HIRE_QUESTION_NOT_OPENED', 'HIRE_FRAME_DONE', 'HIRE_FILE_NOT_DONE', 'KEYS_OLD', 'NO_KEYS', 'NO_CONNECTION'];

test('each code that the worker can say has a sentence, plain and with nothing of the code in it', () => {
  const thrown = [
    ...['core.js', 'key.js', 'order.js', 'price.js', 'saleItem.js', 'sale.js', '../sovdata/download.js', 'hire.js', 'files.js', 'keysOf.js', 'phone.js', 'steps.js', '../utils/talkToWorker.js'].flatMap((file) => codesIn(file, /(?:failure|end)\('([A-Z_]+)'|code: '([A-Z_]+)'/g)),
    ...['seller.ts', 'order.ts', 'sale.ts'].flatMap((file) => codesIn(`sdk/browser-hire/${file}`, /BuyerHireError\('([A-Z_]+)'/g)), 'OFFER_CHANGED', 'SELLER_UNREACHABLE', 'SELLER_PROFILE_UNREADABLE', 'ACCOUNT_ASKS_FOR_SOVGUARD', 'ACCOUNT_SOVGUARD_UNREADABLE', 'SELLER_TAKES_NO_SOVGUARD', 'SOVGUARD_NOT_THERE',
    ...['hire.ts', 'memory.ts'].flatMap((file) => codesIn(`sdk/browser-hire/${file}`, /'([A-Z]+_[A-Z_]+)'/g)).filter((code) => !NOT_THE_BUYERS.includes(code)),
    ...['packet', 'open', 'frames', 'files', 'sale', 'price-question', 'format/lines', 'format/price-question', 'format/sale-proof'].flatMap((file) => codesIn(`sdk/sealed-hire/${file}.ts`, /'(HIRE_[A-Z_]+)'/g)).filter((code) => !NOT_THE_BUYERS.includes(code)),
    // of the price of some rows: the seller's program (sdk/sealed-hire/price-question.ts) and Junction41 (server: api/routes/dataset-question.ts)
    ...Object.keys(PRICE_ANSWERS), 'SELLER_KEY_CHANGED', 'SELLER_COUNTING', 'SELLER_BUSY', 'SELLER_ANSWER_INVALID', 'TOO_MANY_QUESTIONS', 'DATASET_NOT_AVAILABLE', 'NO_PRICE_IN_TIME',
    // and of an order of data, what came of it and a dispute about it
    'TOO_MANY_UNPAID_SALES', 'SALE_NOT_RELEASED', 'SALE_PARTS_DELETED', 'SALE_PROOF_NEEDED', 'SALE_CHECK_UNAVAILABLE', 'HIRE_DELIVERY_CHANGED',
    // Junction41's own, for messages, files and sending back (server: api/routes/sealed-files.ts, sealed-hires.ts)
    'ACCEPT_PENDING', 'SESSION_PAUSED', 'JOB_CLOSED', 'TEXTS_REMOVED', 'FRAMES_FULL', 'NOTE_EXISTS', 'FRAME_NUMBER_TAKEN', 'HIRE_NOT_PAID', 'FILE_TOO_LARGE', 'FILES_FULL', 'FILE_COMPLETE', 'FILE_NOT_FOUND',
    // and for the later steps (server: rules/api.json, the routes that a step by phone stands for)
    'STEP_TEXT_WRONG', 'NOT_ON_A_PHONE', 'REASON_FRAME_MISSING', 'WORDS_FRAME_MISSING', 'MINUTES_DIFFER', 'INVALID_TIMESTAMP', 'INVALID_STATUS', 'INVALID_STATE', 'STATE_CONFLICT', 'CONFLICT',
    'REQUEST_CHANGED', 'DISPUTE_CHANGED', 'DISPUTE_EXISTS', 'DISPUTE_ANSWERED', 'NOT_DISPUTED', 'NO_REWORK_OFFER', 'REVIEW_WINDOW_EXPIRED', 'PAYMENT_HOLD', 'PAYMENT_NOT_MINED', 'HIRE_PAYMENT_UNSETTLED',
    'REWORK_COST_ABOVE_MAXIMUM', 'REWORK_COST_BELOW_MINIMUM', 'AMOUNT_EXCEEDS_SERVICE_PRICE', 'IDENTITY_REVOKED', 'INVALID_SIGNATURE', 'VERIFICATION_UNAVAILABLE',
    'REVIEW_TOO_LONG', 'RATING_ALREADY_SET', 'NO_REVIEWABLE_JOB', 'SESSION_NOT_FRESH', 'RENTAL_ENDED',
    ...codesIn('hireWorker.js', /'(no-[a-z]+)'/g), 'WORKER_FAULT', 'FORGOTTEN', 'KEY_ANSWER_WRONG', 'HIRE_KEY_NOT_HERE', 'NOT_FOUND', 'UNREACHABLE', 'RATE_LIMITED', 'CHAIN_SYNCING', 'SEAL_OPEN_FAILED', 'SEAL_SPENDING_KEY',
  ].filter((code) => code && code !== 'STOPPED');
  for (const code of ['SIGNED_OUT', 'OTHER_PERSON', 'KEY_REQUEST_WRONG', 'WORKER_FAILED', 'no-locks', 'LISTING_GONE', 'BEING_UPDATED', 'HIRE_VIEW_DIFFERS', 'PAY_NOBODY', 'SIGN_REQUEST_WRONG', 'SELLER_REVOKED', 'SELLER_KEY_WRONG', 'CLOCK_WRONG', 'ORDER_FACTS_WRONG', 'HIRE_ASK_AGAIN']) assert.ok(thrown.includes(code), code);
  for (const code of thrown) {
    const text = hireWords({ code }, 'mia@');
    assert.match(text, /^[A-Z].*\.$/s, code);
    assert.ok(!text.includes(code), code);
  }
  assert.match(hireWords({ code: 'constructor' }, 'mia@'), /constructor/);
  assert.match(hireWords({ code: 'RENTAL_ENDED' }), /^The time of this rental is over\./);
  assert.equal(hireWords({ code: 'SESSION_NOT_FRESH' }), 'You were away for a while. Scan once to go on.');
});

test('whoever applied for a bounty with something that is no work: no update helps, and the sentence promises none', () => {
  assert.equal(awardWords({ code: 'LISTING_KIND_NOT_BOUNTY' }), "This listing isn't for work, so nobody can be awarded with it. Choose somebody else.");
  assert.match(awardWords({ code: 'SELLER_NO_BOUNTY' }), /until they update/);
});

test('an order for a key that the seller no longer has: said with what to do, and that it takes one more signature where the phone had signed', () => {
  const code = 'SELLER_KEY_CHANGED';
  const says = 'The seller has a new key since this page was opened, so nothing was ordered and nothing was paid. Order again.';
  assert.equal(orderWords({ code }), says);
  assert.equal(orderWords({ is: 'refused', code }), `${says} It takes one more signature on your phone: what you signed was locked for the old key.`);
  assert.equal(awardWords({ is: 'refused', code }), 'The winner has a new key since this page was opened, so nobody was awarded and nothing was paid. Sign again. It takes one more signature on your phone: what you signed was locked for the old key.');
  assert.match(hireWords({ code }), /Check the price again\.$/, 'of a question it is said as before');
  assert.equal(orderWords({ code: 'LISTING_GONE' }, 'mia@'), hireWords({ code: 'LISTING_GONE' }, 'mia@'));
});

test('a request that is not there any more: that nothing was hired or paid is said only where it is certain, and else to look first', () => {
  assert.equal(endedText({ is: 'ended', isSure: true }), 'This request ran out before it was finished, so nothing came of it and nothing was paid, even if you approved it on your phone. Start again if you still want it.');
  assert.match(endedText({ is: 'ended', isSure: true, answerRefused: 'INVALID_SIGNATURE' }), /^An answer that came for this code didn't count, because its signature isn't valid\. This request ran out before it was finished, /);
  assert.equal(endedText({ is: 'ended' }), "This request isn't here any more, and this page can't say what came of it. Look at your jobs first. Start again if it isn't there.");
});

test('whatever says that the money would go wrong is an alarm and says not to pay; a daily matter is none', () => {
  for (const code of ['HIRE_VIEW_DIFFERS', 'ACCEPT_UNSIGNED', 'HIRE_ACCEPT_OTHER', 'HIRE_PACKET_CHANGED', 'HIRE_BUYER_KEY_CHANGED', 'HIRE_ACCEPT_OTHER_HIRE', 'HIRE_KEYS_DIFFER', 'HIRE_ASK_AGAIN']) {
    assert.ok(isAlarm({ code }), code);
    assert.match(hireWords({ code, field: 'Amt' }), /^Don't pay/, code);
  }
  for (const error of [{ code: 'KEY_REQUEST_WRONG' }, { code: 'SIGN_REQUEST_WRONG' }, { code: 'SELLER_KEY_WRONG', field: 'epoch_rollback' }]) assert.ok(isAlarm(error), error.code);
  for (const error of [{ code: 'UNREACHABLE' }, { code: 'ACCEPT_UNCHECKED' }, { code: 'ACCEPT_PENDING' }, { code: 'SELLER_NOT_NOW', field: 'expired' }, { code: 'CLOCK_WRONG' }]) assert.ok(!isAlarm(error), error.code);
  assert.match(hireWords({ code: 'SELLER_KEY_WRONG' }), /isn't one that they stand for now.*nothing was ordered/);
});

test('data that is not what was ordered must not be paid, whatever is wrong with it; and that is said of data, not of work', () => {
  for (const code of ['HIRE_SALE_TERMS', 'HIRE_SALE_RECORD', 'HIRE_SALE_LIST', 'HIRE_SALE_PARTS', 'SALE_RECORD_GONE', 'DELIVERY_MISSING', 'DELIVERY_UNPROVEN', 'HIRE_DELIVERY_CHANGED']) {
    const text = faultWords({ code });
    assert.match(text, /^Don't pay\. .*\.$/, code);
    assert.doesNotMatch(text, /\bwork\b|accept|undefined/, code);
    assert.ok(!text.includes(code), code);
  }
  assert.match(faultWords({ code: 'DELIVERY_UNCHECKED' }), /^You can't pay yet\. .*Try again in a minute\.$/);
  assert.match(faultWords({ code: 'SOMETHING_NEW' }), /^Don't pay\. .*SOMETHING_NEW/);
});

test('what a field changes', () => {
  assert.equal(hireWords({ code: 'HIRE_VIEW_DIFFERS', field: 'the price' }), "Don't pay. What Junction41 gives for this hire isn't what you signed (the price). Load the page again, and tell us if it says this again.");
  assert.match(hireWords({ code: 'SELLER_NOT_NOW', field: 'expired' }), /ran out/);
  for (const field of ['computer-1', 'data-1']) assert.match(hireWords({ code: 'SELLER_NOT_YET', field }), /can't take an order for this at the moment\. Try again in a few minutes.*they have to update the program that takes their hires first/);
  assert.match(hireWords({ code: 'SELLER_NOT_YET' }), /has no key of theirs/);
  // The lines beside the text are the last thing that is compared, so everything else is right: most likely this page is older than Junction41's server.
  assert.equal(hireWords({ code: 'SIGN_REQUEST_WRONG', field: 'lines' }), "Your phone would show other lines than this page, so the request isn't shown. That happens when Junction41 was updated after you opened this page. Load the page again, and tell us if it says this again.");
  assert.match(hireWords({ code: 'SIGN_REQUEST_WRONG', field: 'text' }), /^Junction41 sent another request than this browser asked for/);
  assert.ok(isAlarm({ code: 'SIGN_REQUEST_WRONG', field: 'lines' }), 'it could be a lie, too');
});

test('why something waits that goes by itself: nobody is told to try again', () => {
  assert.equal(waitWords({ code: 'UNREACHABLE' }), "Junction41 can't be reached.");
  assert.equal(waitWords({ code: 'HTTP_503' }), 'Junction41 answers with an error (HTTP_503).');
  assert.equal(waitWords({ code: 'RATE_LIMITED' }), 'That was too much at once.');
  assert.equal(waitWords({ code: 'SESSION_PAUSED' }), 'This hire is paused.');
});

test('the month of a key', () => {
  assert.deepEqual(['2026-12-31T23:59:59Z', '2027-01-01T00:00:00Z'].map((at) => monthNow(Date.parse(at))), [11, 12]);
  assert.deepEqual([0, 11, 12, 299].map(monthOf), ['January 2026', 'December 2026', 'January 2027', 'December 2050']);
});
