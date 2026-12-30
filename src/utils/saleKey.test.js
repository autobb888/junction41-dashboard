import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fakeStorage } from '../test-utils/fakeStorage.js';
import { forgetKey, forgetKeys, hearSignOuts, idHex, isPageFault, outageText, recall, recallKey, recallUnder, refusalText, remember, rememberKey, saySignOut } from './saleKey.js';
import { serverWith } from '../test-utils/serverRepo.js';

const now = Date.now;
beforeEach(() => { globalThis.sessionStorage = fakeStorage(); globalThis.localStorage = fakeStorage(); });
afterEach(() => { for (const name of ['sessionStorage', 'localStorage', 'window']) delete globalThis[name]; Date.now = now; });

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

test('what has no key of its own is kept the same way, and goes with the keys', () => {
  assert.equal(recall('iMia/hire'), null);
  remember('iMia/hire', { form: { q: 'ripe' } });
  assert.deepEqual(recall('iMia/hire'), { form: { q: 'ripe' } });
  forgetKeys('iZoe');
  assert.equal(recall('iMia/hire'), null);
});

test('a tab with no room: a key says so, what is only handy is not kept, and what was there stays', () => {
  let full = false;
  globalThis.sessionStorage = fakeStorage(() => full);
  remember('iMia/hire', 'before');
  full = true;
  assert.throws(() => rememberKey('iMia/iShop/1', 'key', { sale: 1 }), { code: 'NO_ROOM' });
  remember('iMia/hire', 'after');
  assert.deepEqual([recall('iMia/hire'), recallKey('iMia/iShop/1')], ['before', null]);
  assert.equal(refusalText('NO_ROOM'), 'This tab has no room left to keep your key. Open Junction41 in a new tab and go on there.');
  forgetKey('iMia/hire');
  assert.equal(recall('iMia/hire'), null);
});

test('all that is kept under a place, and nothing beside it', () => {
  for (const name of ['iMia/order/iShop/a', 'iMia/order/iShop/b', 'iMia/order/iShopToo/a', 'iMia/order', 'iZoe/order/iShop/a']) remember(name, name);
  assert.deepEqual(recallUnder('iMia/order/iShop').sort(), ['iMia/order/iShop/a', 'iMia/order/iShop/b']);
  assert.deepEqual(recallUnder('iMia/order/iNobody'), []);
});

test('a tab keeps the 100 newest: the oldest go first, and nothing else in the tab is counted', () => {
  sessionStorage.setItem('other', 'x');
  let clock = 1000;
  Date.now = () => clock;
  for (let sale = 1; sale <= 100; sale += 1) { clock += 1; rememberKey(`iMia/iShop/${sale}`, 'key', { sale }); }
  assert.ok(recallKey('iMia/iShop/1'), '100 are kept');
  clock += 1;
  rememberKey('iMia/iShop/1', 'key', { sale: 1 }); // written again, so it is new
  clock += 1;
  rememberKey('iMia/iShop/101', 'key', { sale: 101 });
  assert.deepEqual([1, 2, 3, 101].map((sale) => Boolean(recallKey(`iMia/iShop/${sale}`))), [true, false, true, true]);
  assert.equal(Object.keys(sessionStorage).length, 101);
});

test('with more than 100 the questions go first, and last the keys and a hire that may have been made, however old they are', () => {
  let clock = 1000;
  const after = (fn) => { clock += 1; fn(); };
  Date.now = () => clock;
  after(() => rememberKey('iMia/iShop/1', 'key', { sale: 1 }));
  after(() => rememberKey('iMia/iShop/request', 'one-time key', {}));
  after(() => remember('iMia/order/iShop/apples', { phase: 'checking' }));
  after(() => remember('iMia/order/iShop/pears', { phase: 'waiting' }));
  after(() => remember('iMia/hire', { at: '/' }));
  const question = (i) => `iMia/hire/iShop/d${i}`;
  for (let i = 1; i <= 150; i += 1) after(() => remember(question(i), { form: {} }));
  const there = (...names) => names.filter((name) => recall(name));
  const purchase = ['iMia/iShop/1', 'iMia/iShop/request', 'iMia/order/iShop/apples', 'iMia/order/iShop/pears', 'iMia/hire'];
  assert.deepEqual(there(...purchase), purchase);
  assert.deepEqual(there(question(55), question(56), question(150)), [question(56), question(150)], 'of the questions the newest stay');
  for (let sale = 2; sale <= 98; sale += 1) after(() => rememberKey(`iMia/iShop/${sale}`, 'key', { sale }));
  assert.deepEqual(there(...purchase, question(150)), ['iMia/iShop/1', 'iMia/iShop/request', 'iMia/order/iShop/apples']);
  after(() => remember(question(1), { form: {} }));
  assert.deepEqual(there('iMia/iShop/1', question(1)), ['iMia/iShop/1'], 'a question takes the place of no key');
});

test('signing out and in again in one tab: its own sign-out is not heard later as one of another tab', () => {
  const shown = new Set();
  globalThis.window = { addEventListener(type, fn) { if (type === 'pageshow') shown.add(fn); }, removeEventListener() {} };
  let clock = 1000;
  Date.now = () => clock;
  let heard = 0;
  hearSignOuts(() => { heard += 1; });
  clock = 2000;
  saySignOut();
  assert.deepEqual(Object.values(localStorage), ['2000'], 'the word to the others: only the time');
  clock = 3000;
  rememberKey('iMia/iShop/1', 'key', {}); // signed in again, and a purchase
  shown.forEach((fn) => fn()); // to another site, and back
  assert.deepEqual([heard, Boolean(recallKey('iMia/iShop/1'))], [0, true]);
  localStorage.setItem(Object.keys(localStorage)[0], 4000); // another tab, while this page was put aside
  shown.forEach((fn) => fn());
  assert.equal(heard, 1);
});

test('signing out is heard in the other tabs, and one that was put away meanwhile finds it out when it is opened again', () => {
  const listeners = new Set();
  const shown = new Set();
  const of = (type) => ({ storage: listeners, pageshow: shown })[type];
  globalThis.window = { addEventListener(type, fn) { of(type).add(fn); }, removeEventListener(type, fn) { of(type).delete(fn); } };
  let clock = 1000;
  Date.now = () => clock;
  let heard = 0;
  rememberKey('iMia/iShop/1', 'key', {});
  const stop = hearSignOuts(() => { heard += 1; });
  assert.ok(recallKey('iMia/iShop/1'), 'nobody has ever signed out');
  const another = () => localStorage.setItem('j41-signed-out', clock); // as another tab says it
  clock = 2000;
  another();
  for (const fn of listeners) { fn({ key: 'theme' }); fn({ key: Object.keys(localStorage)[0] }); }
  assert.equal(heard, 1);
  assert.deepEqual(Object.values(localStorage), ['2000'], 'only the time is told');
  shown.forEach((fn) => fn());
  assert.equal(heard, 1, 'it was heard already');
  clock = 2500;
  another(); // while the browser kept this page aside: nothing was heard
  shown.forEach((fn) => fn());
  assert.equal(heard, 2, 'it looks when it is shown again');
  shown.forEach((fn) => fn());
  assert.equal(heard, 2);
  stop();
  assert.deepEqual([listeners.size, shown.size], [0, 0]);

  globalThis.localStorage = fakeStorage(() => true);
  saySignOut(); // no room for the word: this tab signs out all the same
  globalThis.localStorage = fakeStorage();
  clock = 2000;
  saySignOut();

  clock = 3000;
  rememberKey('iMia/iShop/2', 'key', {});
  hearSignOuts(() => {});
  assert.deepEqual([recallKey('iMia/iShop/1'), Boolean(recallKey('iMia/iShop/2'))], [null, true], 'what came after the sign-out stays');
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
  ...codesIn(path.join(SRC, 'utils/talkToWorker.js'), /end\('([A-Z_]+)'/g),
  ...['hooks/useSaleKey.js', 'components/datasets/OpenSale.jsx'].flatMap((f) => codesIn(path.join(SRC, f), /failure\('([A-Z_]+)'\)/g)),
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

const SERVER = serverWith('src/wallet-requests/app-encryption-guard.ts');
test('the list of notes is the whole of what the server may store', { skip: !SERVER && 'the backend repo is not beside this one' }, () => {
  const reasons = /OpaqueRejectReason =([^;]+);/.exec(fs.readFileSync(path.join(SERVER, 'src/wallet-requests/app-encryption-guard.ts'), 'utf8'))[1];
  const stored = [
    ...[...reasons.matchAll(/'([A-Z_]+)'/g)].map((m) => m[1]).filter((code) => code !== 'GUARD_UNAVAILABLE'), // isRecordableOpaqueRejection
    ...codesIn(path.join(SERVER, 'src/wallet-requests/app-encryption-callback.ts'), /return '([A-Z_]+)'/g),
    ...codesIn(path.join(SERVER, 'src/api/routes/encryption.ts'), /(?:recordKeyreqError\(db, echoedId, |e\.reason : )'([A-Z_]+)'/g),
  ];
  assert.deepEqual([...new Set(stored)].sort(), [...NOTES].sort());
  assert.match(refusalText('REQUEST_EXPIRED'), /30 minutes/);
  assert.deepEqual(codesIn(path.join(SERVER, 'src/api/routes/encryption.ts'), /KEYREQ_LIFETIME_MS = (.*);/g), ['30 * 60 * 1000']);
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

test('the phone has answered and a payment lost its block: that is said, and not that something is wrong', () => {
  assert.equal(outageText('PAYMENT_NOT_MINED'), "Your phone's answer is here. A payment for this hire isn't in a block yet, and once it is, this goes on by itself. Leave this page open.");
});
