import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fakeStorage } from '../test-utils/fakeStorage.js';
import { forgetKey, forgetKeys, idHex, isPageFault, outageText, recallKey, refusalText, rememberKey } from './saleKey.js';

beforeEach(() => { globalThis.sessionStorage = fakeStorage(); });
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
  for (const name of Object.keys(sessionStorage)) assert.match(name, /^j41-sale-key:/);
});

test('forgetKeys forgets every key, or those of everybody but one identity, and nothing else in the tab', () => {
  for (const name of ['iMia/iShop/sale', 'iMia/iShop/request', 'iMiaToo/iShop/sale', 'iZoe/iMia/sale']) rememberKey(name, 'key', {});
  sessionStorage.setItem('iMia/other', 'x');
  forgetKeys('iMia');
  assert.deepEqual(Object.keys(sessionStorage).sort(), ['iMia/other', 'j41-sale-key:iMia/iShop/request', 'j41-sale-key:iMia/iShop/sale']);
  rememberKey('undefined/iShop/sale', 'key', {}); // a name made with nobody signed in
  forgetKeys();
  assert.deepEqual(Object.keys(sessionStorage), ['iMia/other']);
});

test("idHex gives the 20 bytes inside an i-address (vectors from Verus's own library)", () => {
  assert.equal(idHex('i9LGrcmXCKe6YeyQNEZ3WqMLxBonfswMjV'), '404142434445464748494a4b4c4d4e4f50515253');
  assert.equal(idHex('iJhCezBExJHvtyH3fGhNnt2NhU4Ztkf2yq'), 'a6ef9ea235635e328124ff3429db9f9e91b64e2d');
  assert.equal(idHex('i3UXS5QPRQGNRDDqVnyWTnmFCTHDbzmsYk'), '00'.repeat(20));
  assert.equal(idHex('iSp8RBhg8ajFEeMvXDJpwv32pxYAA3AVQM'), 'ff'.repeat(20));
});

const SRC = path.dirname(import.meta.dirname);
const codesIn = (file, pattern) => [...fs.readFileSync(file, 'utf8').matchAll(pattern)].map((m) => m[1]);

// What the page itself can run into, read from where it is thrown.
const SEALING = fs.readdirSync(path.join(SRC, 'sovdata'), { recursive: true }).filter((f) => /\.(js|ts)$/.test(f) && !f.endsWith('.test.js')).map((f) => path.join(SRC, 'sovdata', f));
const NOT_HERE = ['SEAL_SCOPE', 'STOPPED']; // a wrong argument of ours; a worker this page stopped itself
const OURS = [
  ...SEALING.flatMap((f) => codesIn(f, /(?:new SealError|end)\('([A-Z_]+)'/g)),
  ...codesIn(path.join(SRC, 'sovdata/saleWorker.js'), /return '(no-[a-z]+)'/g),
  ...codesIn(path.join(SRC, 'hooks/useSaleKey.js'), /failure\('([A-Z_]+)'\)/g),
].filter((code) => !NOT_HERE.includes(code));
const REFUSALS = ['UNAUTHORIZED', 'RATE_LIMITED', 'SELLER_IS_BUYER', 'SELLER_NOT_FOUND', 'SALE_NOT_FOUND', 'CHAIN_SYNCING', 'RPC_UNAVAILABLE'];
// What the server may note about an answer it refused. Two tests down, this list is held against the server's source.
const NOTES = [
  'REQUEST_EXPIRED', 'SIGNER_MISMATCH', 'ALREADY_ANSWERED', 'INVALID_SIGNATURE', 'PLAINTEXT_KEY_RESPONSE', 'INLINE_KEY_LEAK',
  'NO_DETAILS', 'DISALLOWED_DETAIL_TYPE', 'NO_ENCRYPTED_DETAIL', 'MULTIPLE_ENCRYPTED_DETAILS', 'NOT_DATA_DESCRIPTOR', 'NOT_ENCRYPTED',
  'NO_OBJECTDATA', 'NO_EPK', 'NOT_OPAQUE',
];

test('every reason has its own sentence; one nobody thought of is named by its code', () => {
  for (const code of ['SEAL_LIB', 'SEAL_EPK', 'SEAL_TOO_LARGE', 'LIB_DOWNLOAD', 'WORKER_FAILED', 'no-wasm', 'OTHER_REQUEST']) assert.ok(OURS.includes(code), `the source was read: ${code}`);
  assert.match(refusalText('SOMETHING_NEW', 'mia@'), /SOMETHING_NEW/);
  for (const code of [...OURS, ...REFUSALS, ...NOTES, 'NO_ANSWER']) {
    const text = refusalText(code, 'mia@');
    assert.match(text, /^[A-Z].*\.$/s, code);
    assert.ok(!text.includes(code), `${code} has no sentence of its own`);
    assert.doesNotMatch(text, /encrypt|\bseal|\bsafe/i, `${code}: no promise before the outside review`);
  }
  assert.match(refusalText('SIGNER_MISMATCH', 'mia@'), /answer with the wallet profile that holds mia@\.$/);
  assert.match(refusalText('NO_ANSWER', 'mia@'), /^No usable answer yet\..*\n1\. mia@ .*testnet\.\n2\. Wallet Settings → General Settings → Enable experimental deeplinks is on\.\n3\. .*Z seed/);
});

test('an answer in a form nobody expected, as from a new wallet, asks for the report', () => {
  const forms = NOTES.slice(6).concat('SEAL_EPK', 'SEAL_TOO_LARGE', 'SEAL_WIRE');
  for (const code of forms) assert.equal(refusalText(code), "The wallet's answer has a form Junction41 doesn't take. Copy the report and send it to us.", code);
  for (const code of ['PLAINTEXT_KEY_RESPONSE', 'INLINE_KEY_LEAK']) assert.match(refusalText(code), /a form others could read.*Copy the report and send it to us\.$/, code);
});

const REPO = path.dirname(SRC);
const SERVER = [REPO.replace(/wt-dash-/, 'wt-j41-'), path.resolve(REPO, '../junction41')]
  .map((d) => path.join(d, 'src')).find((d) => fs.existsSync(path.join(d, 'wallet-requests/app-encryption-guard.ts')));
test('the list of notes is the whole of what the server may store', { skip: !SERVER && 'the backend repo is not beside this one' }, () => {
  const reasons = /OpaqueRejectReason =([^;]+);/.exec(fs.readFileSync(path.join(SERVER, 'wallet-requests/app-encryption-guard.ts'), 'utf8'))[1];
  const stored = [
    ...[...reasons.matchAll(/'([A-Z_]+)'/g)].map((m) => m[1]).filter((code) => code !== 'GUARD_UNAVAILABLE'), // isRecordableOpaqueRejection
    ...codesIn(path.join(SERVER, 'wallet-requests/app-encryption-callback.ts'), /return '([A-Z_]+)'/g),
    ...codesIn(path.join(SERVER, 'api/routes/encryption.ts'), /(?:recordKeyreqError\(db, echoedId, |e\.reason : )'([A-Z_]+)'/g),
  ];
  assert.deepEqual([...new Set(stored)].sort(), [...NOTES].sort());
  assert.match(refusalText('REQUEST_EXPIRED'), /30 minutes/);
  assert.deepEqual(codesIn(path.join(SERVER, 'api/routes/encryption.ts'), /KEYREQ_LIFETIME_MS = (.*);/g), ['30 * 60 * 1000']);
});

test('a fault of the page, not of the answer: the next step is what the caller offers, or a reload', () => {
  assert.equal(refusalText('WORKER_FAILED'), 'The part of this page that works with keys stopped. Reload the page.');
  for (const code of ['WORKER_FAILED', 'SEAL_LIB', 'SEAL_LIB_HASH', 'LIB_DOWNLOAD']) {
    assert.ok(isPageFault(code));
    assert.match(refusalText(code), /Reload the page\./, code);
    assert.match(refusalText(code, 'mia@', 'Open the answer again.'), /\. Open the answer again\.$/, code);
    assert.doesNotMatch(refusalText(code, 'mia@', 'Open the answer again.'), /[Rr]eload|newer browser/, code);
  }
  for (const code of ['SEAL_KEY', 'OTHER_REQUEST', 'toString']) assert.equal(isPageFault(code), false, code);
  assert.match(refusalText('SEAL_LIB'), /newer browser/);
  assert.match(refusalText('LIB_DOWNLOAD'), /Check your connection\./);
  assert.doesNotMatch(refusalText('LIB_DOWNLOAD'), /browser/);
});

test('an outage says that the request still stands, and the code when there is one', () => {
  assert.equal(outageText('UNREACHABLE'), "Junction41 can't be reached. Your request still stands, and this page goes on asking.");
  assert.equal(outageText('HTTP_502'), 'Junction41 answers with an error (HTTP_502). Your request still stands, and this page goes on asking.');
});
