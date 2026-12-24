// The key test page with its hook (useSaleKey), as a person uses it: the browser check, a first scan, a second one, and
// what can go wrong in between. The server and the worker are stand-ins; the worker's real code has its own tests.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadForMount, installFakeTimers } from '../test-utils/mountHooks.js';

const STUBS = {
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__user, refreshUser: () => globalThis.__askWho() }; }',
  'sovdata/saleWorker.js': 'export const browserProblem = () => globalThis.__lacks; export const startSaleWorker = () => globalThis.__startWorker();',
  'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }",
};
const PLATFORM = 'iPlatform';
// Real i-addresses, with the 20 bytes inside them.
const IDS = [
  ['i9LGrcmXCKe6YeyQNEZ3WqMLxBonfswMjV', '404142434445464748494a4b4c4d4e4f50515253'],
  ['i6QQkMsmUXyU9R8PxrczHXP18AQkzvDzDJ', '202122232425262728292a2b2c2d2e2f30313233'],
  ['iJhCezBExJHvtyH3fGhNnt2NhU4Ztkf2yq', 'a6ef9ea235635e328124ff3429db9f9e91b64e2d'],
];
const linkOf = (n) => `i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/request-${n}`;
const address = (start) => start.padEnd(86, '0');
const FIRST = address('301dd963aa');
const OTHER = address('af2312e2bb');

const real = { timeout: AbortSignal.timeout, setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout };

let sent, server, workers, worker, secrets, clock, mounted, tab, timers, askedWho;
beforeEach(() => {
  globalThis.__user = { verusId: 'iMia', identityName: 'mia' };
  globalThis.__lacks = null;
  globalThis.__askWho = () => { askedWho += 1; };
  sent = []; workers = []; secrets = []; mounted = []; tab = new Map(); timers = new Set(); askedWho = 0;
  AbortSignal.timeout = undefined; // as in an older browser
  globalThis.setTimeout = (fn, ms, ...rest) => { // a long one runs on the fake clock, see poll()
    if (ms < 1000) return real.setTimeout(fn, ms, ...rest);
    const timer = { at: Date.now() + ms, fn };
    timers.add(timer);
    return timer;
  };
  globalThis.clearTimeout = (timer) => { if (!timers.delete(timer)) real.clearTimeout(timer); };
  server = { minted: 0, sales: 1000, status: { status: 'pending', lastError: null, answer: null }, refuse: {} };
  // What the stand-in worker answers; a test replaces a method to change it.
  worker = {
    load: async () => ({ loadMs: 12 }),
    roundTrip: async () => ({ ok: true, sealMs: 400, openMs: 1600 }),
    openAnswer: async () => walletKey(FIRST, IDS[server.minted - 1][1]),
  };
  globalThis.__startWorker = () => {
    const calls = [];
    let end;
    const ended = new Promise((_, reject) => { end = () => reject(Object.assign(new Error(), { code: 'STOPPED' })); });
    ended.catch(() => {});
    const ask = (name, answer) => async (fields) => { calls.push([name, fields]); return Promise.race([answer(fields), ended]); };
    const w = {
      calls, stopped: false, stop() { w.stopped = true; end(); },
      load: ask('load', () => worker.load()),
      newOneTimeKey: ask('newOneTimeKey', () => ({ addressHex: address(`1${workers.indexOf(w)}`), ivkHex: secret() })),
      openAnswer: ask('openAnswer', (f) => worker.openAnswer(f)),
      roundTrip: ask('roundTrip', (f) => worker.roundTrip(f)),
    };
    workers.push(w);
    return w;
  };
  globalThis.sessionStorage = { getItem: (k) => tab.get(k) ?? null, setItem: (k, v) => tab.set(k, String(v)), removeItem: (k) => tab.delete(k) };
  const listeners = new Set();
  globalThis.document = {
    title: '', visibilityState: 'visible', comeBack() { for (const fn of listeners) fn(); },
    addEventListener(type, fn) { if (type === 'visibilitychange') listeners.add(fn); }, removeEventListener(type, fn) { listeners.delete(fn); },
  };
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Testbrowser 1' }, configurable: true });
  globalThis.fetch = async (url, { method = 'GET', body, signal, cache } = {}) => {
    sent.push({ method, url, body: body && JSON.parse(body), ...(cache && method === 'GET' && { cache }) });
    if (server.hangs?.(method)) await new Promise((resolve, reject) => {
      server.release = resolve;
      signal?.addEventListener('abort', () => reject(signal.reason));
    });
    const [status, answer] = reply(method, url);
    if (server.stalls && method === 'GET') return new Response(new ReadableStream({ start(body) { signal.addEventListener('abort', () => body.error(signal.reason)); } }), { status });
    return new Response(typeof answer === 'string' ? answer : JSON.stringify(answer), { status });
  };
  clock = installFakeTimers(Date.parse('2026-12-16T10:00:00Z'));
});
afterEach(() => {
  for (const m of mounted) if (m.mounted) m.unmount();
  clock.restore();
  AbortSignal.timeout = real.timeout;
  Object.assign(globalThis, { setTimeout: real.setTimeout, clearTimeout: real.clearTimeout });
  for (const name of ['document', 'sessionStorage', 'fetch', 'navigator']) delete globalThis[name];
});

function secret() { const key = `${secrets.length + 1}`.padStart(2, 'c').repeat(32); secrets.push(key); return key; }
const hangs = () => new Promise(() => {});
const walletKey = (addressHex, requestIdHex) => ({ addressHex, ivkHex: secret(), requestIdHex, wrapped: true });

function reply(method, url) {
  for (const [part, refusal] of Object.entries(server.refuse)) if (url.endsWith(part)) return refusal;
  if (method === 'GET') return [200, { data: server.status }];
  if (url === '/v1/datasets/sales') return [200, { data: { seller: PLATFORM, sale: ++server.sales } }];
  const n = server.minted++;
  server.status = { status: 'pending', lastError: null, answer: null };
  return [200, { challengeId: IDS[n][0], deeplink: linkOf(n), expiresAt: 0, expectedSigner: server.signer ?? globalThis.__user.verusId }]; // no `data` around this one
}
const refused = (status, code) => [status, { error: { code, message: 'server words' } }];

const flush = async () => { for (let i = 0; i < 25; i++) await new Promise((r) => setTimeout(r, 0)); };
let load;
async function open() {
  load ||= await loadForMount('pages/KeyTestPage.jsx', { stubs: STUBS });
  const m = load({});
  mounted.push(m);
  await flush();
  return m;
}
/** The browser drops the tab while the wallet is in front, and loads it again later. */
async function reload(m) { m.unmount(); return open(); }
async function press(m, name) { m.click(m.button(name)); await flush(); }
async function poll(ms = 2500) {
  clock.advance(ms);
  for (const timer of [...timers]) if (timer.at <= clock.now) { timers.delete(timer); timer.fn(); }
  await flush();
}
async function reportOf(m) {
  let copied = '';
  navigator.clipboard = { writeText: async (text) => { copied = text; } };
  await press(m, /Copy this report|Copied/);
  return copied;
}
async function becomes(m, verusId, identityName) { globalThis.__user = verusId && { verusId, identityName }; m.rerender({}); await flush(); }
const saleKeys = () => [...tab.keys()].filter((name) => name.startsWith('j41-sale-key:'));
async function answerComes(extra = {}) {
  server.status = { status: 'answered', lastError: null, answer: { epk: 'ee', objectdata: 'dd' }, ...extra };
  await poll();
}
const posts = () => sent.filter((c) => c.method === 'POST');
const polls = () => sent.filter((c) => c.method === 'GET').length;
const qr = (m) => m.find((n) => n.props['data-qr'])?.props['data-qr'];
const buttons = (m) => m.hosts().filter((n) => n.type === 'button').map((n) => m.textOf(n).trim());
const SHOW = 'Show the QR code';

// ── This browser ─────────────────────────────────────────────────────────────────────────────

test('the browser is tried first, with nothing sent: the library, then 16 MB, with times', async () => {
  let finish;
  worker.roundTrip = () => new Promise((r) => { finish = r; });
  const m = await open();
  assert.match(m.text(), /The Verus library started in 12 ms\./);
  assert.match(m.text(), /Trying it with 16 MB\. This can take some seconds…/);
  assert.equal(m.button(SHOW).props.disabled, true, 'no request before the browser is known to work');
  finish({ ok: true, sealMs: 400, openMs: 1600 });
  await flush();
  assert.match(m.text(), /16 MB closed with a test key in 0\.4 s, and opened again in 1\.6 s\./);
  assert.doesNotMatch(m.text(), /Trying it/);
  assert.equal(m.button(SHOW).props.disabled, false);
  const [check] = workers;
  assert.deepEqual(check.calls.map(([name]) => name), ['load', 'newOneTimeKey', 'roundTrip']);
  assert.deepEqual(check.calls[2][1], { addressHex: address('10'), ivkHex: secrets[0], bytes: 16777216 });
  assert.ok(check.stopped, 'its memory never shrinks, so it is stopped');
  assert.deepEqual(sent, []);
});

test('a browser that lacks something is told what, and gets no QR button', async () => {
  for (const [lacks, words] of [['no-wasm', /WebAssembly/], ['no-worker', /in the background/], ['no-subtle', /https/]]) {
    globalThis.__lacks = lacks;
    const m = await open();
    assert.match(m.text(), words);
    assert.deepEqual(buttons(m), ['Copy this report'], lacks);
    assert.match(m.text(), /2\. First scan Step 1 has to work first\./);
    assert.equal(workers.length, 0);
  }
});

test('a library that does not start here is found before any QR code', async () => {
  worker.load = async () => { throw Object.assign(new Error(), { code: 'SEAL_LIB' }); };
  const m = await open();
  assert.match(m.text(), /The Verus library did not work in this browser\./);
  assert.ok(!buttons(m).includes(SHOW));
  assert.ok(workers[0].stopped);
});

test('16 MB too much, or wrong: said, and the phone can still be tried', async () => {
  worker.roundTrip = async () => { throw Object.assign(new Error(), { code: 'WORKER_FAILED' }); };
  let m = await open();
  assert.match(m.text(), /started in 12 ms.*Reload the page\./);
  assert.equal(m.button(SHOW).props.disabled, false);
  worker.roundTrip = async () => ({ ok: false, sealMs: 1, openMs: 1 });
  m = await open();
  assert.doesNotMatch(m.text(), /opened again in/);
  assert.match(m.text(), /It did not open with the key/);
  m = await reload(m);
  assert.match(m.text(), /It did not open with the key/, 'tried again, not kept');
});

test('leaving during the check stops its worker, and nothing is said about that', async () => {
  for (const name of ['roundTrip', 'load']) {
    worker[name] = hangs;
    const m = await open();
    const said = [];
    m.schedule = () => said.push('drawn again');
    m.unmount();
    await flush();
    assert.ok(workers.at(-1).stopped, name);
    assert.deepEqual(said, [], name);
  }
});

test('a download of the library that hangs: the page says what to do, and starting over or leaving ends it', async () => {
  const { load: loads } = worker;
  worker.load = hangs;
  const stuck = await open();
  assert.match(stuck.text(), /Starting the Verus library… If this takes long, reload the page\./);
  stuck.unmount();

  worker.load = loads;
  const m = await open();
  worker.load = hangs;
  await press(m, SHOW);
  assert.match(m.text(), /Making the request…/);
  assert.deepEqual(sent, []);
  await press(m, 'Start over');
  assert.ok(workers.at(-1).stopped);
  assert.doesNotMatch(m.text(), /Making the request|STOPPED/);
  await press(m, SHOW);
  m.unmount();
  assert.ok(workers.at(-1).stopped, 'left while it hangs');

  worker.load = loads;
  await press(await open(), SHOW);
  assert.equal(posts().length, 2);
});

test('the 16 MB are tried once per tab: a reload shows what came of it', async () => {
  let m = await open();
  const said = m.text().match(/1\. This browser (.*) 2\. First scan/)[1];
  assert.equal(workers.length, 1);
  m = await reload(m);
  assert.equal(m.text().match(/1\. This browser (.*) 2\. First scan/)[1], said);
  assert.equal(m.button(SHOW).props.disabled, false);
  assert.equal(workers.length, 1);
  assert.ok(![...tab.values()].some((v) => v.includes(secrets[0]) || v.includes(address('10'))), 'its test key is not kept');
});

test('the 16 MB are not tried beside a scan: after a reload in the middle of one, they wait for its end', async () => {
  const { roundTrip } = worker;
  worker.roundTrip = async () => { throw Object.assign(new Error(), { code: 'WORKER_FAILED' }); };
  let m = await open();
  await press(m, SHOW);
  worker.roundTrip = roundTrip;
  const before = workers.length;
  m = await reload(m);
  assert.equal(workers.length, before);
  assert.match(m.text(), /The 16 MB test waits until the scan is done\./);
  server.refuse = { [IDS[0][0]]: refused(410, 'REQUEST_EXPIRED') };
  await poll();
  assert.equal(workers.length, before);
  server.refuse = {};
  await press(m, 'Ask again');
  await answerComes();
  assert.match(m.text(), /301dd963…/);
  assert.match(m.text(), /16 MB closed with a test key/);
  assert.deepEqual(workers.slice(before).map((w) => w.calls.map(([name]) => name).at(-1)), ['newOneTimeKey', 'openAnswer', 'roundTrip']);
  assert.equal(m.button('Scan again').props.disabled, false);
});

// ── The first scan ───────────────────────────────────────────────────────────────────────────

test('first scan: a sale number for the platform, a one-time address, the QR code, and the key that comes back', async () => {
  const m = await open();
  await press(m, SHOW);
  const one = workers[1];
  assert.deepEqual(one.calls.map(([name]) => name), ['load', 'newOneTimeKey'], 'the library starts before anything is asked');
  assert.ok(one.stopped);
  assert.deepEqual(posts(), [
    { method: 'POST', url: '/v1/datasets/sales', body: { seller: 'wallet-check' } },
    { method: 'POST', url: '/v1/datasets/sales/iPlatform/1001/keyreq', body: { encryptToAddressHex: address('11') } },
  ]);
  assert.equal(qr(m), linkOf(0));
  assert.equal(m.find((n) => n.type === 'a' && m.textOf(n).includes('Open in Verus Mobile')).props.href, linkOf(0));
  assert.match(m.text(), /Enable experimental deeplinks/);
  assert.doesNotMatch(m.text(), /sign text/, 'this request asks for a key, not for a text to sign');
  assert.match(m.text(), /Waiting for the wallet/);
  assert.match(m.text(), /signed in as mia@/);
  assert.ok(sent.some((c) => c.url === `/v1/datasets/sales/iPlatform/1001/keyreq/${IDS[0][0]}`), 'it asks at once');

  await answerComes();
  const two = workers[2];
  assert.deepEqual(two.calls, [['load', undefined], ['openAnswer', { ivkHex: secrets[1], epk: 'ee', objectdata: 'dd' }]]);
  assert.ok(two.stopped);
  assert.equal(qr(m), undefined);
  assert.match(m.text(), /sale number 1001/);
  assert.match(m.text(), /Junction41's server checked that mia@ signed it/);
  assert.match(m.text(), /301dd963…/);
  assert.ok(!m.text().includes('301dd963aa'), 'the first 8 characters only');
  assert.doesNotMatch(m.text(), /encrypt|\bsealed|\bsafe|\bsecure/i, 'no promise before the outside review');
  const before = polls();
  await poll(10_000);
  assert.equal(polls(), before, 'an answered request is not asked after');
  assert.equal(timers.size, 0, 'no limit of a poll is left running');
});

test('coming back to the tab asks at once', async () => {
  const m = await open();
  await press(m, SHOW);
  const before = polls();
  document.visibilityState = 'hidden';
  document.comeBack();
  await flush();
  assert.equal(polls(), before);
  document.visibilityState = 'visible';
  server.status = { status: 'answered', lastError: null, answer: { epk: 'ee', objectdata: 'dd' } };
  document.comeBack();
  await flush();
  assert.equal(polls(), before + 1);
  assert.match(m.text(), /301dd963…/);
  document.comeBack();
  await flush();
  assert.equal(polls(), before + 1, 'there is an answer');
});

test('a minute with no answer names what to look at in the wallet, and the page goes on waiting', async () => {
  let m = await open();
  await press(m, SHOW);
  const said = (words) => m.text().split(words).length - 1;
  assert.match(m.text(), /First open the wallet profile that holds mia@, on testnet\. Otherwise the wallet's approve button stays off\. Your wallet needs a Z seed\. A testnet profile imported with 24 words has one\./);
  await poll(57_500);
  assert.doesNotMatch(m.text(), /No usable answer/);
  assert.equal(said('Enable experimental deeplinks'), 1);
  m = await reload(m); // the minute goes on over a reload
  await poll(5000);
  assert.match(m.text(), /No usable answer yet\. .*1\. mia@ is in the wallet profile that is open, on testnet\.\s+2\. Wallet Settings → General Settings → Enable experimental deeplinks is on\.\s+3\. .*Z seed/s);
  for (const words of ['Enable experimental deeplinks', 'wallet profile that']) assert.equal(said(words), 1, 'said once, not twice');
  assert.equal(qr(m), linkOf(0));
  await answerComes();
  assert.match(m.text(), /301dd963…/);
  assert.doesNotMatch(m.text(), /No usable answer/);
});

test('an answer from another identity: says who should answer, keeps waiting, and the right answer still counts', async () => {
  const m = await open();
  await press(m, SHOW);
  server.status = { status: 'pending', lastError: 'SIGNER_MISMATCH', answer: null };
  await poll();
  assert.match(m.text(), /An answer came back from another identity\. Scan again, and answer with the wallet profile that holds mia@\./);
  assert.match(await reportOf(m), /another identity.*\(SIGNER_MISMATCH\)/);
  assert.equal(qr(m), linkOf(0));
  await answerComes({ lastError: 'SIGNER_MISMATCH' }); // the note stays beside the answer
  assert.match(m.text(), /301dd963…/);
  assert.doesNotMatch(m.text(), /another identity\./);
});

test('a junk answer by anybody is a note too, never the end', async () => {
  const m = await open();
  await press(m, SHOW);
  for (const lastError of ['INVALID_SIGNATURE', 'REQUEST_EXPIRED', 'SOMETHING_NEW']) {
    server.status = { status: 'pending', lastError, answer: null };
    await poll();
    assert.equal(qr(m), linkOf(0), lastError);
  }
  assert.match(m.text(), /SOMETHING_NEW/);
  await answerComes();
  assert.match(m.text(), /301dd963…/);
});

test('polls that fail: from the second in a row the page says so, in place of any older note, until one works', async () => {
  const m = await open();
  await press(m, SHOW);
  const keyreq = IDS[0][0];
  server.status = { status: 'pending', lastError: 'SIGNER_MISMATCH', answer: null };
  await poll();
  for (const [refusal, code] of [[refused(429, 'RATE_LIMITED'), 'RATE_LIMITED'], [[502, '<html>'], 'HTTP_502'], [refused(503, 'RPC_UNAVAILABLE'), 'RPC_UNAVAILABLE']]) {
    server.refuse = { [keyreq]: refusal };
    await poll();
    assert.match(m.text(), /another identity\./, 'one failed poll is nothing yet');
    await poll();
    assert.ok(m.text().includes(`Junction41 answers with an error (${code}). Your request still stands, and this page goes on asking.`), code);
    assert.doesNotMatch(m.text(), /another identity\./);
    assert.equal(qr(m), linkOf(0));
    assert.match(await reportOf(m), new RegExp(`Note: Junction41 answers with an error.*asking\\. \\(${code}\\)`));
    server.refuse = {};
    await poll();
    assert.doesNotMatch(m.text(), /answers with an error/);
  }
  await answerComes();
  assert.match(m.text(), /301dd963…/);
});

test('one request that hangs holds up no other; when all of them do, each ends after 15 s and the page says so', async () => {
  const m = await open();
  let hung = 0;
  server.hangs = (method) => method === 'GET' && ++hung === 1;
  await press(m, SHOW);
  assert.equal(polls(), 1);
  assert.equal(sent.at(-1).cache, 'no-store', 'or Chrome itself keeps the next one waiting behind it');
  await answerComes();
  assert.equal(polls(), 2);
  assert.match(m.text(), /301dd963…/);

  server.hangs = (method) => method === 'GET';
  await press(m, 'Scan again');
  await poll(12_500);
  assert.doesNotMatch(m.text(), /reached/);
  await poll(5000);
  assert.match(m.text(), /Junction41 can't be reached\. Your request still stands/);
  server.hangs = null;
  await answerComes();
  assert.match(m.text(), /same key twice/);
});

test('an answer that starts and then stalls is no answer', async () => {
  const m = await open();
  server.stalls = true;
  await press(m, SHOW);
  await poll(17_500);
  assert.match(m.text(), /Junction41 can't be reached\./);
  assert.doesNotMatch(m.text(), /HTTP_200/);
});

test('an answer that makes no sense, a failure without a code, is said too', async () => {
  const m = await open();
  await press(m, SHOW);
  server.refuse = { [IDS[0][0]]: [200, {}] };
  await poll();
  await poll();
  assert.match(m.text(), /Junction41 answers with an error \(TypeError\)\. Your request still stands/);
  server.refuse = {};
  await answerComes();
  assert.match(m.text(), /301dd963…/);
});

test('after its 30 minutes a request has ended, also when Junction41 cannot say so', async () => {
  const ended = /This request has ended: it lasts 30 minutes\. Ask again\./;
  let m = await open();
  await press(m, SHOW);
  server.refuse = { [IDS[0][0]]: refused(503, 'RPC_UNAVAILABLE') };
  await poll(30 * 60_000 - 2500);
  assert.match(m.text(), /Your request still stands/);
  assert.equal(qr(m), linkOf(0));
  await poll(5000);
  assert.match(m.text(), ended);
  assert.doesNotMatch(m.text(), /still stands/);
  assert.equal(qr(m), undefined);
  assert.deepEqual(saleKeys(), []);

  await press(m, 'Ask again');
  assert.equal(qr(m), linkOf(1));
  m.unmount();
  clock.advance(31 * 60_000);
  server.hangs = (method) => method === 'GET';
  const before = polls();
  m = await open();
  assert.match(m.text(), ended, 'the phone was away for longer');
  assert.equal(polls(), before, 'nothing is asked after it');
});

test('a poll that comes back after its request ended changes nothing', async () => {
  const m = await open();
  let hung = 0;
  server.hangs = (method) => method === 'GET' && ++hung === 1;
  await press(m, SHOW);
  server.refuse = { [IDS[0][0]]: refused(410, 'REQUEST_EXPIRED') };
  await poll();
  assert.match(m.text(), /This request has ended/);
  server.refuse = {};
  server.release();
  await flush();
  assert.match(m.text(), /This request has ended/);
});

// ── Somebody else signs in while the page is open ────────────────────────────────────────────

test('another identity on the open page: it starts anew, waiting or ready, and nothing of the one before shows or stays at work', async () => {
  const m = await open();
  await press(m, SHOW);
  await becomes(m, 'iMia', 'mia');
  assert.equal(qr(m), linkOf(0), 'the same identity, checked again');
  await becomes(m, 'iZoe', 'zoe');
  const fresh = () => {
    assert.deepEqual(buttons(m), [SHOW, 'Copy this report']);
    assert.doesNotMatch(m.text(), /mia@|1001|301dd963|signed it/);
    assert.match(m.text(), /signed in as zoe@/);
  };
  fresh();
  const before = polls();
  await poll(10_000);
  assert.equal(polls(), before);

  await becomes(m, 'iMia', 'mia');
  assert.equal(qr(m), linkOf(0), 'back again: the wait goes on');
  await answerComes();
  assert.match(m.text(), /checked that mia@ signed it.*301dd963…/);
  await becomes(m, 'iZoe', 'zoe');
  fresh();

  await press(m, SHOW);
  worker.openAnswer = hangs;
  await answerComes();
  assert.match(m.text(), /Opening the answer/);
  const names = saleKeys();
  await becomes(m, 'iMia', 'mia');
  assert.ok(workers.at(-1).stopped);
  assert.match(m.text(), /checked that mia@ signed it.*301dd963…/);
  assert.deepEqual(saleKeys(), names);
  await becomes(m, null);
  assert.doesNotMatch(m.text(), /301dd963/);
});

test('the server says that another identity is signed in: the scan ends, and the site asks who it is', async () => {
  const words = /You are signed in with another identity now, perhaps from another tab\. Ask again\./;
  const m = await open();
  server.signer = 'iZoe'; // the cookie is already Zoe's, this page still says mia@
  await press(m, SHOW);
  assert.match(m.text(), words);
  assert.equal(qr(m), undefined);
  assert.equal(askedWho, 1);
  server.signer = null;

  await press(m, 'Ask again');
  assert.equal(qr(m), linkOf(1));
  server.refuse = { [IDS[1][0]]: refused(403, 'FORBIDDEN') };
  await poll();
  assert.match(m.text(), words);
  assert.doesNotMatch(m.text(), /An answer came back|answers with an error/);
  assert.equal(askedWho, 2);
  const before = polls();
  await poll(10_000);
  assert.equal(polls(), before);
});

// ── The second scan ──────────────────────────────────────────────────────────────────────────

async function firstScan() {
  const m = await open();
  await press(m, SHOW);
  await answerComes();
  return m;
}

test('second scan: the same sale number and a new one-time address; the same address back means the same key', async () => {
  const m = await firstScan();
  await press(m, 'Scan again');
  assert.deepEqual(posts().slice(2), [
    { method: 'POST', url: '/v1/datasets/sales/iPlatform/1001/keyreq', body: { encryptToAddressHex: address('13') } },
  ]);
  assert.equal(qr(m), linkOf(1));
  assert.match(m.text(), /301dd963…/, 'the first answer stays on the page');
  assert.ok(!buttons(m).includes('Scan again'));
  await answerComes();
  assert.match(m.text(), /The wallet gave the same key twice\./);
  assert.doesNotMatch(m.text(), /different key/);
});

test('second scan: another address means another key', async () => {
  const m = await firstScan();
  worker.openAnswer = async () => walletKey(OTHER, IDS[1][1]);
  await press(m, 'Scan again');
  await answerComes();
  assert.match(m.text(), /The wallet gave a different key\./);
  assert.match(m.text(), /301dd963….*af2312e2…/);
  assert.doesNotMatch(m.text(), /same key twice/);
});

// ── The tab is dropped and loaded again ──────────────────────────────────────────────────────

test('a tab loaded again goes on waiting for the same request, in the first scan and in the second', async () => {
  let m = await open();
  await press(m, SHOW);
  m = await reload(m);
  assert.equal(posts().length, 2, 'nothing new is asked');
  assert.equal(qr(m), linkOf(0));
  await answerComes();
  assert.match(m.text(), /301dd963…/);
  assert.equal(workers.at(-1).calls[1][1].ivkHex, secrets[1], 'opened with the one-time key of that request');

  m = await reload(m);
  assert.match(m.text(), /301dd963…/, 'the first key is still there');
  await press(m, 'Scan again');
  m = await reload(m);
  assert.equal(posts().length, 3);
  assert.equal(qr(m), linkOf(1));
  await answerComes();
  assert.match(m.text(), /The wallet gave the same key twice\./);
  m = await reload(m);
  assert.match(m.text(), /The wallet gave the same key twice\./);
});

test('somebody else who signs in in this tab sees nothing of it', async () => {
  let m = await firstScan();
  await press(m, 'Scan again');
  globalThis.__user = { verusId: 'iZoe', identityName: null };
  m = await reload(m);
  assert.equal(qr(m), undefined);
  assert.doesNotMatch(m.text(), /301dd963/);
  assert.match(m.text(), /signed in as iZoe/);
});

test('signed out, the page behind the sign-in window asks the server nothing', async () => {
  let m = await open();
  await press(m, SHOW);
  const before = sent.length;
  globalThis.__user = null;
  m = await reload(m);
  await poll(10_000);
  assert.equal(sent.length, before);
});

// ── What ends a scan ─────────────────────────────────────────────────────────────────────────

test("an answer for another request is not used, and neither is one that names none", async () => {
  for (const [requestIdHex, words] of [[IDS[2][1], /The answer is for another request/], [null, /doesn't say which request it is for/]]) {
    tab.clear();
    server.minted = 0;
    worker.openAnswer = async () => walletKey(FIRST, requestIdHex);
    const m = await open();
    await press(m, SHOW);
    await answerComes();
    assert.match(m.text(), words);
    assert.doesNotMatch(m.text(), /301dd963/);
    assert.ok(buttons(m).includes('Ask again'));
    assert.ok(![...tab.values()].some((v) => v.includes(FIRST)));
  }
});

test('a request that ended (410, or 404 once it is cleaned up) stops the waiting and can be asked again', async () => {
  for (const refusal of [refused(410, 'REQUEST_EXPIRED'), refused(404, 'NOT_FOUND')]) {
    tab.clear();
    server.minted = 0;
    server.refuse = {};
    let m = await open();
    await press(m, SHOW);
    server.refuse = { [IDS[0][0]]: refusal };
    await poll();
    assert.match(m.text(), /This request has ended: it lasts 30 minutes\. Ask again\./);
    assert.doesNotMatch(m.text(), /An answer came back/);
    assert.equal(qr(m), undefined);
    const before = polls();
    await poll(10_000);
    assert.equal(polls(), before);
    assert.deepEqual(saleKeys(), [], 'the one-time key ends with its request');
    server.refuse = { [IDS[1][0]]: [502, '<html>'] }; // nothing new about the second one yet
    await press(m, 'Ask again');
    assert.equal(qr(m), linkOf(1));
    assert.doesNotMatch(m.text(), /has ended/);
    m.unmount();
  }
});

test('a second request that ended is asked again for the same sale, and still compared with the first', async () => {
  const m = await firstScan();
  await press(m, 'Scan again');
  server.refuse = { [IDS[1][0]]: refused(410, 'REQUEST_EXPIRED') };
  await poll();
  await press(m, 'Ask again');
  assert.equal(posts().at(-1).url, '/v1/datasets/sales/iPlatform/1001/keyreq');
  await answerComes();
  assert.match(m.text(), /The wallet gave the same key twice\./);
});

test('a refused or unanswered request says why, and can be tried again', async () => {
  for (const [at, refusal, words] of [
    ['/v1/datasets/sales', refused(429, 'RATE_LIMITED'), /too many requests/],
    ['/keyreq', refused(503, 'CHAIN_SYNCING'), /Try again in a minute/],
    ['/keyreq', [502, '<html>'], /That did not work \(HTTP_502\)/],
    ['/keyreq', [200, '<html>'], /Junction41 could not be reached/],
  ]) {
    tab.clear();
    server.minted = 0;
    server.refuse = { [at]: refusal };
    const m = await open();
    await press(m, SHOW);
    assert.match(m.text(), words);
    assert.equal(qr(m), undefined);
    server.refuse = {};
    await press(m, 'Ask again');
    assert.equal(qr(m), linkOf(0));
    m.unmount();
  }
  tab.clear();
  const m = await open();
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await press(m, SHOW);
  assert.match(m.text(), /Junction41 could not be reached/);
});

test('a link that is not for a Verus wallet is never drawn', async () => {
  server.refuse = { '/keyreq': [200, { challengeId: IDS[0][0], deeplink: 'javascript:alert(1)', expectedSigner: 'iMia' }] };
  const m = await open();
  await press(m, SHOW);
  assert.equal(qr(m), undefined);
  assert.ok(!m.hosts().some((n) => n.type === 'a' && String(n.props.href).startsWith('javascript:')));
  assert.match(m.text(), /not one for a Verus wallet/);
});

test('a worker that dies while opening: reloading the page opens the same answer, with no new scan', async () => {
  let m = await open();
  await press(m, SHOW);
  const { openAnswer } = worker;
  worker.openAnswer = async () => { throw Object.assign(new Error(), { code: 'WORKER_FAILED' }); };
  await answerComes();
  worker.openAnswer = openAnswer;
  m = await reload(m);
  assert.match(m.text(), /301dd963…/);
  assert.equal(posts().length, 2);
});

test('when the page could not open an answer, the same one can be opened again with one press, and only that is offered', async () => {
  const { openAnswer, load: loads } = worker;
  const dies = (code) => async () => { throw Object.assign(new Error(), { code }); };
  for (const broken of [{ openAnswer: dies('WORKER_FAILED') }, { load: dies('LIB_DOWNLOAD') }, { load: dies('SEAL_LIB') }]) {
    tab.clear();
    server.minted = 0;
    const m = await open();
    await press(m, SHOW);
    Object.assign(worker, broken);
    await answerComes();
    assert.match(m.text(), /An answer came back.*Open the answer again\./);
    assert.doesNotMatch(m.text(), /[Rr]eload|Ask again/);
    assert.deepEqual(buttons(m), ['Open the answer again', 'Copy this report', 'Start over']);
    await press(m, 'Open the answer again');
    assert.ok(buttons(m).includes('Open the answer again'), 'still broken');
    Object.assign(worker, { openAnswer, load: loads });
    const before = sent.length;
    await press(m, 'Open the answer again');
    assert.match(m.text(), /301dd963…/);
    assert.equal(sent.length, before, 'nothing was asked for it');
    m.unmount();
  }
});

test('a fault of the page while the request is made: the button there asks again', async () => {
  const { load: loads } = worker;
  const m = await open();
  worker.load = async () => { throw Object.assign(new Error(), { code: 'LIB_DOWNLOAD' }); };
  await press(m, SHOW);
  assert.match(m.text(), /could not be downloaded\. Check your connection\. Ask again\./);
  worker.load = loads;
  await press(m, 'Ask again');
  assert.equal(qr(m), linkOf(0));
});

test('an answer that opens in the very moment of starting over, or of leaving, is not kept', async () => {
  let opened;
  worker.openAnswer = () => new Promise((resolve) => { opened = resolve; });
  const opening = async () => {
    const m = await open();
    await press(m, SHOW);
    await answerComes();
    opened(walletKey(FIRST, IDS[0][1]));
    return m;
  };
  const m = await opening();
  m.click(m.button('Start over'));
  await flush();
  assert.deepEqual(saleKeys(), []);
  assert.ok(buttons(m).includes(SHOW));
  m.unmount();

  server.minted = 0;
  const { length } = saleKeys();
  (await opening()).unmount();
  await flush();
  assert.equal(length, 0);
  assert.deepEqual(saleKeys(), ['j41-sale-key:iMia/wallet-check/request'], 'the request is still there, and opens after a reload');
});

test('starting over forgets every key, and an answer still being opened is dropped', async () => {
  const m = await firstScan();
  await press(m, 'Scan again');
  let finish;
  worker.openAnswer = () => new Promise((r) => { finish = r; });
  await answerComes();
  assert.match(m.text(), /Opening the answer/);
  await press(m, 'Start over');
  assert.deepEqual(saleKeys(), []);
  finish(walletKey(OTHER, IDS[1][1]));
  await flush();
  assert.deepEqual(saleKeys(), []);
  assert.doesNotMatch(m.text(), /af2312e2|301dd963/);
  await press(m, SHOW);
  assert.deepEqual(posts().at(-2).body, { seller: 'wallet-check' }, 'a new sale number');
  assert.equal(posts().at(-1).url, '/v1/datasets/sales/iPlatform/1002/keyreq');
});

test('starting over while the server still has to answer: what it says then is dropped', async () => {
  const { fetch } = globalThis;
  for (const [held, refuse] of [['/keyreq', {}], [IDS[0][0], {}], [IDS[0][0], { [IDS[0][0]]: refused(410, 'REQUEST_EXPIRED') }]]) {
    server.minted = 0;
    const m = await open();
    let arrives;
    globalThis.fetch = async (url, options) => {
      if (url.endsWith(held)) await new Promise((r) => { arrives = r; });
      return fetch(url, options);
    };
    await press(m, SHOW);
    await press(m, 'Start over');
    Object.assign(server, { refuse, status: { status: 'answered', lastError: null, answer: { epk: 'ee', objectdata: 'dd' } } });
    arrives();
    await flush();
    assert.deepEqual(buttons(m), [SHOW, 'Copy this report'], held);
    assert.deepEqual(saleKeys(), []);
    m.unmount();
    server.refuse = {};
    globalThis.fetch = fetch;
  }
});

// ── Where the keys go ────────────────────────────────────────────────────────────────────────

test('no key is on the page, in the report or in anything sent; the tab forgets the one-time key once it is used', async () => {
  const m = await firstScan();
  await press(m, 'Scan again');
  await answerComes();
  const copied = await reportOf(m);
  for (const words of ['Testbrowser 1', 'mia@', 'started in 12 ms', 'sale number 1001', PLATFORM, '301dd963…', 'same key twice', 'wrapped']) assert.ok(copied.includes(words), `the report has: ${words}`);
  assert.equal(secrets.length, 5, 'the check, two one-time keys and two answers');
  for (const key of secrets) {
    assert.ok(!copied.includes(key));
    assert.ok(!JSON.stringify(sent).includes(key));
    assert.ok(!JSON.stringify(m.tree).includes(key));
  }
  assert.doesNotMatch(copied, /[0-9a-f]{16}/i, 'nothing that could be a key');
  const kept = saleKeys().map((name) => tab.get(name));
  assert.deepEqual(secrets.filter((key) => kept.join().includes(key)), [secrets[4]]);
  assert.ok(!JSON.stringify(kept.map((v) => JSON.parse(v).about)).includes(secrets[4]), 'what the page knows of it has no key');
});

test('the report tells the two forms of an answer apart', async () => {
  let m = await firstScan();
  assert.match(await reportOf(m), /Form of the answer: wrapped\./);
  await press(m, 'Start over');
  const { openAnswer } = worker;
  worker.openAnswer = async () => ({ ...await openAnswer(), wrapped: false });
  await press(m, SHOW);
  await answerComes();
  assert.match(await reportOf(m), /Form of the answer: bare\./);
});

test('a failure is in the report with its code', async () => {
  worker.openAnswer = async () => { throw Object.assign(new Error('secret words'), { code: 'SEAL_WIRE' }); };
  const m = await firstScan();
  assert.match(m.text(), /has a form Junction41 doesn't take\. Copy the report/);
  const copied = await reportOf(m);
  assert.match(copied, /\(SEAL_WIRE\)/);
  assert.doesNotMatch(copied, /Note:/, 'said once');
  assert.doesNotMatch(copied, /secret words/);
});

test('the page is linked from nowhere, and asks for a sign-in', () => {
  const src = path.dirname(import.meta.dirname);
  const naming = fs.readdirSync(src, { recursive: true }).filter((f) => /\.jsx?$/.test(f) && !f.endsWith('.test.js') && fs.readFileSync(path.join(src, f), 'utf8').includes('key-test'));
  assert.deepEqual(naming.sort(), ['App.jsx', path.join('pages', 'KeyTestPage.jsx')]);
  assert.match(fs.readFileSync(path.join(src, 'App.jsx'), 'utf8'), /path="key-test" element=\{<ProtectedRoute><KeyTestPage \/><\/ProtectedRoute>\}/);
});

// ── The hook by itself: another seller than this page's ──────────────────────────────────────

const PROBE = `
  import useSaleKey from './hooks/useSaleKey';
  export default function Probe(props) { const key = globalThis.__key = useSaleKey(props); return key.phase + ' ' + (key.request ?? key.answer)?.sale; }`;

test('two sellers have nothing of each other, in the request and in what stays in the tab', async () => {
  const mount = await loadForMount(null, { source: PROBE, stubs: STUBS });
  const m = mount({ seller: 'iShop' });
  mounted.push(m);
  globalThis.__key.start();
  await flush();
  assert.deepEqual(posts()[0].body, { seller: 'iShop' });
  assert.equal(m.text(), 'waiting 1001');
  const showing = async (seller) => { m.rerender({ seller }); await flush(); return m.text(); };
  assert.equal(await showing('iOther'), 'idle undefined');
  assert.equal(await showing('iShop'), 'waiting 1001');
  await answerComes();
  assert.equal(m.text(), 'ready 1001');
  assert.equal(await showing('iOther'), 'idle undefined');
  assert.equal(await showing('iShop'), 'ready 1001');
});

test('the key of a sale there is already: asked for under its own number, and the number that waits for a hire stays', async () => {
  const mount = await loadForMount(null, { source: PROBE, stubs: STUBS });
  const m = mount({ seller: 'iShop' });
  mounted.push(m);
  globalThis.__key.start();
  await flush();
  await answerComes();
  const showing = async (props) => { m.rerender(props); await flush(); return m.text(); };
  assert.equal(await showing({ seller: 'iShop', sale: 77 }), 'idle undefined', 'it is gone from this tab');
  sent.length = 0;
  globalThis.__key.start();
  await flush();
  assert.deepEqual(posts().map((c) => c.url), ['/v1/datasets/sales/iShop/77/keyreq'], 'no new number');
  assert.equal(m.text(), 'waiting 77');
  assert.equal(await showing({ seller: 'iShop' }), 'ready 1001');
  assert.equal(await showing({ seller: 'iShop', sale: 77 }), 'waiting 77', 'also after a reload');
  await answerComes();
  assert.equal(m.text(), 'ready 77');
  assert.deepEqual(saleKeys().sort(), ['iMia/iShop/1001', 'iMia/iShop/77', 'iMia/iShop/new'].map((name) => `j41-sale-key:${name}`));
  assert.equal(await showing({ seller: 'iShop' }), 'ready 1001', 'the next purchase keeps its own');
  assert.equal(await showing({ seller: 'iShop', sale: 1001 }), 'ready 1001', 'by its number too');
});
