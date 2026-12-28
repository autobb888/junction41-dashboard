import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { hireWords, monthOf } from './words.js';

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
const codesIn = (file, pattern) => [...read(file).matchAll(pattern)].map((m) => m[1]);

test('each code that the worker can say has a sentence, plain and with nothing of the code in it', () => {
  const thrown = [
    ...['core.js', 'key.js', 'order.js', 'codes.js', '../utils/talkToWorker.js'].flatMap((file) => codesIn(file, /(?:failure|end)\('([A-Z_]+)'|code: '([A-Z_]+)'/g)),
    ...['seller.ts', 'order.ts'].flatMap((file) => codesIn(`sdk/browser-hire/${file}`, /BuyerHireError\('([A-Z_]+)'/g)), 'SELLER_REVOKED', 'OFFER_CHANGED', 'SELLER_UNREACHABLE',
    ...codesIn('hireWorker.js', /'(no-[a-z]+)'/g), 'WORKER_FAULT', 'FORGOTTEN', 'KEY_ANSWER_WRONG', 'HIRE_KEY_NOT_HERE', 'NOT_FOUND', 'UNREACHABLE', 'RATE_LIMITED', 'CHAIN_SYNCING', 'SEAL_OPEN_FAILED', 'SEAL_SPENDING_KEY',
  ].filter((code) => code && code !== 'STOPPED');
  for (const code of ['SIGNED_OUT', 'OTHER_PERSON', 'KEY_REQUEST_WRONG', 'WORKER_FAILED', 'no-locks', 'LISTING_GONE', 'BEING_UPDATED', 'HIRE_VIEW_DIFFERS', 'PAY_NOBODY', 'SIGN_REQUEST_WRONG']) assert.ok(thrown.includes(code), code);
  for (const code of thrown) {
    const text = hireWords({ code }, 'mia@');
    assert.match(text, /^[A-Z].*\.$/s, code);
    assert.ok(!text.includes(code), code);
  }
  assert.match(hireWords({ code: 'constructor' }, 'mia@'), /constructor/);
});

test('what a field changes', () => {
  assert.equal(hireWords({ code: 'HIRE_VIEW_DIFFERS', field: 'the price' }), "Don't pay. What Junction41 gives for this hire isn't what you signed (the price). Load the page again, and tell us if it says this again.");
  assert.match(hireWords({ code: 'SELLER_NOT_NOW', field: 'expired' }), /ran out/);
  for (const field of ['bad_signature', 'epoch_rollback']) assert.match(hireWords({ code: 'SELLER_NOT_NOW', field }), /isn't one that they stand for now/);
});

test('the month of a key', () => {
  assert.deepEqual([0, 11, 12, 299].map(monthOf), ['January 2026', 'December 2026', 'January 2027', 'December 2050']);
});
