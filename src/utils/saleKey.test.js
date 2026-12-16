import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { forgetKey, idHex, recallKey, refusalText, rememberKey } from './saleKey.js';

let kept;
beforeEach(() => {
  kept = new Map();
  globalThis.sessionStorage = {
    getItem: (k) => kept.get(k) ?? null,
    setItem: (k, v) => kept.set(k, String(v)),
    removeItem: (k) => kept.delete(k),
  };
});
afterEach(() => { delete globalThis.sessionStorage; });

test('a key is kept by name in this tab, replaced by the next one, and forgotten alone', () => {
  assert.equal(recallKey('a'), null);
  rememberKey('a', 'key 1', { sale: 7 });
  rememberKey('b', 'key 2', { sale: 8 });
  assert.deepEqual(recallKey('a'), { ivkHex: 'key 1', about: { sale: 7 } });
  rememberKey('a', 'key 3', { sale: 9 });
  assert.deepEqual(recallKey('a'), { ivkHex: 'key 3', about: { sale: 9 } });
  forgetKey('a');
  assert.equal(recallKey('a'), null);
  assert.deepEqual(recallKey('b'), { ivkHex: 'key 2', about: { sale: 8 } });
  for (const name of kept.keys()) assert.match(name, /^j41-sale-key:/);
});

test("idHex gives the 20 bytes inside an i-address (vectors from Verus's own library)", () => {
  assert.equal(idHex('i9LGrcmXCKe6YeyQNEZ3WqMLxBonfswMjV'), '404142434445464748494a4b4c4d4e4f50515253');
  assert.equal(idHex('iJhCezBExJHvtyH3fGhNnt2NhU4Ztkf2yq'), 'a6ef9ea235635e328124ff3429db9f9e91b64e2d');
  assert.equal(idHex('i3UXS5QPRQGNRDDqVnyWTnmFCTHDbzmsYk'), '00'.repeat(20));
  assert.equal(idHex('iSp8RBhg8ajFEeMvXDJpwv32pxYAA3AVQM'), 'ff'.repeat(20));
});

const CODES = [
  'no-worker', 'no-wasm', 'no-subtle', 'SEAL_LIB', 'SEAL_LIB_HASH', 'WORKER_FAILED',
  'UNREACHABLE', 'UNAUTHORIZED', 'RATE_LIMITED', 'SELLER_IS_BUYER', 'SELLER_NOT_FOUND', 'SALE_NOT_FOUND', 'CHAIN_SYNCING', 'RPC_UNAVAILABLE', 'BAD_LINK',
  'NO_ANSWER', 'SIGNER_MISMATCH', 'INVALID_SIGNATURE', 'PLAINTEXT_KEY_RESPONSE', 'INLINE_KEY_LEAK', 'REQUEST_EXPIRED',
  'NO_REQUEST_ID', 'OTHER_REQUEST', 'SEAL_SPENDING_KEY', 'SEAL_OPEN_FAILED', 'SEAL_KEY', 'SEAL_WIRE',
];

test('every reason has its own sentence; one nobody thought of is named by its code', () => {
  const unknown = refusalText('SOMETHING_NEW', 'mia@');
  assert.match(unknown, /SOMETHING_NEW/);
  for (const code of CODES) {
    const text = refusalText(code, 'mia@');
    assert.match(text, /^[A-Z].*\.$/, code);
    assert.ok(!text.includes(code), `${code} has no sentence of its own`);
    assert.doesNotMatch(text, /encrypt|\bseal|\bsafe/i, `${code}: no promise before the outside review`);
  }
  assert.match(refusalText('SIGNER_MISMATCH', 'mia@'), /choose mia@/);
  assert.match(refusalText('WORKER_FAILED'), /Reload the page/);
  assert.match(refusalText('NO_ANSWER'), /^Nothing came back\. In Verus Mobile, turn on Wallet Settings → General Settings → Enable experimental deeplinks\./);
});
