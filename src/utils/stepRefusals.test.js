import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wordsFor } from './stepRefusals.js';
import { refusalText } from './sealedHire.js';
import { apiErrorMessage } from './paymentState.js';

// Every code that came with the signed order and the signed steps (the server's src/hire-v1 and src/sealed-hire).
const CODES = ['FORM_NOT_READ', 'FORM_OVER', 'OFFER_NEEDED', 'HIRE_WORDS_CHANGED', 'SOVGUARD_NOT_SAID', 'SOVGUARD_REQUIRED', 'SALE_TERMS_DIFFER', 'BOUNTY_NOT_HERE', 'DELIVERY_HASH_FORM',
  'STEP_NOT_SIGNED', 'NO_SIGNED_STEPS', 'STEP_OTHER_HIRE', 'STEP_OTHER_KIND', 'MINUTES_DIFFER', 'REQUEST_CHANGED', 'WORDS_FRAME_MISSING', 'REFUND_DIFFERS', 'DISPUTE_CHANGED',
  'HIRE_ACCEPT_OTHER_HIRE', 'INVALID_TIMESTAMP', 'SEND_BACK_RENTED', 'REWORK_RENTED', 'RENTAL_ENDED'];

test('every new refusal says what to do, in our words and not in those for a program', () => {
  for (const code of CODES) {
    const body = { error: { code, message: 'Sign it with SG-ToSeller:-.' } };
    const words = wordsFor(body);
    assert.ok(words && words.endsWith('.') && !/undefined|null|SG-|[A-Z]_[A-Z]/.test(words), `${code}: ${words}`);
    assert.equal(refusalText(body), words);
    assert.equal(apiErrorMessage(body), words);
  }
});

test('what the server gives with a refusal is said, and only if it is what it should be', () => {
  assert.match(wordsFor({ error: { code: 'MINUTES_DIFFER', minutes: 90 } }), /now adds 90 minutes/);
  assert.match(wordsFor({ error: { code: 'MINUTES_DIFFER', minutes: null } }), /now adds no time/);
  assert.match(wordsFor({ error: { code: 'REFUND_DIFFERS', amount: '2.5' } }), /another amount: 2\.5\. /);
  assert.doesNotMatch(wordsFor({ error: { code: 'REFUND_DIFFERS', amount: 'call me' } }), /call me/);
  assert.match(wordsFor({ error: { code: 'FORM_OVER', page: 'https://docs.junction41.io/api/signed-forms' } }), /More: https:\/\/docs\.junction41\.io\/api\/signed-forms$/);
  assert.doesNotMatch(wordsFor({ error: { code: 'FORM_OVER', page: 'https://docs.junction41.io.example/x' } }), /example/);
});

test('a code that this page has no words for keeps the words of the server, also the one that two things share', () => {
  for (const code of ['OFFER_CHANGED', 'PAYMENT_HOLD', 'toString', undefined]) {
    assert.equal(wordsFor({ error: { code, message: 'The words of the server.' } }), null);
    assert.equal(refusalText({ error: { code, message: 'The words of the server.' } }), 'The words of the server.');
  }
  assert.equal(wordsFor(null), null);
});
