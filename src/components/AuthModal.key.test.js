// The sign-in window where it brings the key of the person's hires along: one code for both, asked for only where it helps, and always a way to sign in only.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { hireServer, tinyLocks } from '../test-utils/hireServer.js';
import { hireTab, verusLib } from '../test-utils/hireTab.js';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';
import { idOf, signInLink, wallet } from '../test-utils/phone.js';
import { tinyIdb } from '../test-utils/tinyIdb.js';
import { WHY_SIGN_IN } from '../utils/whySignIn.js';

const PERSON = idOf('a buyer');
const MARK = 'j41_had_hire_key';
const SIGNED_IN = 'j41_signed_in_here';
const SOURCE = `
  import { createElement } from 'react';
  import AlarmProvider from './components/Alarms';
  import AuthModal from './components/AuthModal';
  export default function Page(props) { return createElement(AlarmProvider, null, createElement(AuthModal, props)); }`;
const WORKER = 'export const signInWorker = () => globalThis.__worker(); export const hireProblem = () => globalThis.__lacks ?? null; export const askHires = () => {}; export const stopHires = () => {};';
const STUBS = {
  'context/AuthContext': 'export const useAuth = () => globalThis.__auth;',
  'react-router-dom': 'export function useNavigate() { return () => {}; }',
  'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }",
  'hires/hireWorker.js': WORKER, './hireWorker.js': WORKER,
};

let server, idb, clock, mounted, kept, workers, done, withKey;
const realFetch = globalThis.fetch;
beforeEach(async () => {
  clock = installFakeTimers(Date.parse('2026-12-28T12:00:00Z'));
  server = hireServer({ person: null, now: () => Date.now(), known: [PERSON] }); // they have signed in here before
  globalThis.fetch = (...a) => server.fetch(...a);
  [idb, mounted, kept, workers, done] = [tinyIdb(), [], new Map([[SIGNED_IN, '1']]), [], 0];
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) };
  globalThis.window = { crypto, location: { origin: 'http://x', href: 'http://x/', host: 'x' }, addEventListener() {}, removeEventListener() {} }; // the library takes its chance from there
  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {}, body: { style: {} } };
  globalThis.__auth = { user: null, leftHere: null, login: async () => ({}), forgetHere() {} };
  const { ask } = await hireTab({ idb, locks: tinyLocks(), now: () => Date.now() });
  withKey = ask;
  globalThis.__worker = () => {
    const worker = { isStopped: false, ask: (...a) => withKey(...a), stop() { worker.isStopped = true; } };
    workers.push(worker);
    return worker;
  };
});
afterEach(() => {
  mounted.forEach((m) => { if (m.mounted) m.unmount(); });
  clock.restore();
  globalThis.fetch = realFetch;
  globalThis.setTimeout = realTimeout;
  for (const name of ['document', 'window', 'localStorage', '__auth', '__worker', '__lacks']) delete globalThis[name];
});
const settle = async () => { for (let i = 0; i < 60; i++) await new Promise((r) => { setTimeout(r, 0); }); };
/** setTimeout stays real here: 15 seconds take `short` ms from now on. */
const realTimeout = globalThis.setTimeout;
const wait15 = (short) => { globalThis.setTimeout = (fn, ms, ...a) => realTimeout(fn, ms === 15_000 ? short : ms, ...a); };
const passes = (ms) => new Promise((r) => { realTimeout(r, ms); }).then(settle);
const later = async (ms) => { clock.advance(ms); await settle(); };
const props = (more) => ({ isOpen: true, why: WHY_SIGN_IN.hire, onClose() {}, onSuccess: () => { done += 1; }, ...more });
async function modal(more) {
  const m = (await loadForMount(null, { source: SOURCE, stubs: STUBS }))(props(more));
  mounted.push(m);
  await settle();
  return m;
}
const press = async (m, name) => { m.click(m.button(name)); await settle(); };
const last = () => [...server.signIns.values()].at(-1);
const code = (m) => m.find((n) => n.props?.['data-qr'])?.props['data-qr'] ?? null;
const asked = () => server.asked.filter((a) => a.path.startsWith('/auth/consent/challenge')).map((a) => a.method);
/** The phone of `person` approves what is on the page, and gives the key if it was asked for. */
async function scan(person = PERSON, seed = 'the wallet') {
  const { challengeId, address, number } = last();
  server.signsIn(person, address && seed && wallet(await verusLib(), seed).answer({ person, number, address, requestId: challengeId }));
  await later(2000);
}
const keys = () => Object.keys(idb.all()).filter((name) => name.startsWith('root/'));

test('a sign-in that begins with a hire: one code, one scan, and the key is in this browser before the page goes on', async () => {
  const m = await modal();
  assert.deepEqual(asked(), ['POST']);
  assert.equal(code(m), last().deeplink);
  assert.equal(m.hosts().find((n) => n.type === 'a' && /Open in Verus Mobile/.test(m.textOf(n))).props.href, last().deeplink);
  assert.match(m.text(), /One scan signs you in and makes the key that reads your hires in this browser\. The key can't spend anything\./);
  assert.match(m.text(), /That goes for a VerusID that has signed in here before\. With another one you're signed in too, and asked for the key when you need it\./);
  assert.match(m.text(), /The wallet speaks only of an .Encryption Key Request., and it takes the first VerusID that it finds\. Look at the name there, and choose yours\./);
  assert.match(m.text(), /Approve only if this page's address is junction41\.io ?: the scan signs you in too\./);
  assert.match(m.text(), /Enable experimental deeplinks/);
  assert.doesNotMatch(m.text(), /Verus Desktop|Wallet app:/);
  assert.equal(done, 0);
  await scan();
  assert.equal(done, 0);
  assert.deepEqual(keys(), []);
  assert.doesNotMatch(m.text(), /hasn't signed in at this browser/);
  await press(m, 'Continue as a person');
  assert.equal(done, 1);
  assert.deepEqual(keys(), ['root/11']);
  assert.equal(kept.get(MARK), '1');
  assert.ok(workers.every((w) => w.isStopped), 'and nothing holds the one-time key any more');
});

test('a purchase begins with it too; anywhere else a sign-in stays a sign-in, but not in a browser that had a key', async () => {
  for (const [why, method] of [[WHY_SIGN_IN.buy, 'POST'], ['', 'GET'], [WHY_SIGN_IN.apply, 'GET'], [WHY_SIGN_IN.post, 'GET']]) {
    server.asked.length = 0;
    const m = await modal({ why });
    assert.deepEqual(asked(), [method], why);
    assert.equal(/Encryption Key Request/.test(m.text()), method === 'POST', why);
    m.unmount();
  }
  kept.set(MARK, '1');
  server.asked.length = 0;
  await modal({ why: '' });
  assert.deepEqual(asked(), ['POST']);
});

test('nobody has signed in at this browser yet: the sign-in alone, so that nobody scans for a key that is thrown away. The next time here it is one scan for both', async () => {
  kept.clear();
  server.known.clear();
  const m = await modal();
  assert.deepEqual([asked(), workers.length], [['GET'], 0]);
  assert.doesNotMatch(m.text(), /Encryption Key Request|key that reads your hires/);
  await scan(PERSON, null);
  assert.doesNotMatch(m.text(), /hasn't signed in at this browser/, 'no key was spoken of, so nothing has to be said');
  await press(m, 'Continue as a person');
  assert.deepEqual([done, server.person, kept.has(MARK)], [1, PERSON, false]);
  m.unmount();
  const again = await modal();
  assert.deepEqual(asked(), ['GET', 'POST']);
  await scan();
  await press(again, 'Continue as a person');
  assert.deepEqual([done, keys()], [2, ['root/11']]);
});

test('a command signs in here as well: the next time it is one scan', async () => {
  kept.clear();
  const m = await modal();
  await press(m, 'Advanced (CLI)');
  const fill = (n, value) => n.props.onChange({ target: { value } });
  fill(m.find((n) => n.props?.['aria-label'] === 'Your VerusID'), 'ann@');
  fill(m.find((n) => n.type === 'textarea'), 'a signature');
  await settle();
  await m.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.deepEqual([done, kept.get(SIGNED_IN)], [1, '1']);
});

test('somebody who is new at a browser that others use: signed in, told that the key comes later, and none is here', async () => {
  const m = await modal();
  assert.deepEqual(asked(), ['POST']);
  await scan(idOf('somebody new here'));
  assert.match(m.text(), /Continue as a person.*This VerusID hasn't signed in at this browser before, or not for a while, so the key that reads your hires isn't here yet\. You're asked for it, with one more scan, when you need it\./);
  await press(m, 'Continue as a person');
  assert.deepEqual([done, server.person, keys(), kept.has(MARK), workers.every((w) => w.isStopped)], [1, idOf('somebody new here'), [], false, true]);
});

test('while something in this browser waits for whoever was signed in, its key is here still, so none is asked for', async () => {
  globalThis.__auth.leftHere = { unsent: 1, isOrder: false };
  await modal();
  assert.deepEqual(asked(), ['GET']);
});

test('"Sign in only" stands under the code: a plain sign-in, also once it ran out, and nothing is noted about a key', async () => {
  kept.set(MARK, '1');
  const m = await modal();
  assert.match(m.text(), /Sign in only.*That works without this setting and without a Z seed\. The key can be asked for later\./);
  const first = last();
  await press(m, 'Sign in only');
  assert.ok(workers[0].isStopped);
  assert.deepEqual(asked(), ['POST', 'GET']);
  assert.notEqual(last().challengeId, first.challengeId);
  assert.doesNotMatch(m.text(), /Encryption Key Request/);
  assert.match(m.text(), /Open in Verus Desktop/);
  assert.equal(kept.has(MARK), false);
  await later(5 * 60_000 + 2000);
  assert.deepEqual(asked(), ['POST', 'GET', 'GET']);
  await scan();
  await press(m, 'Continue as a person');
  assert.equal(done, 1);
  assert.deepEqual([keys(), kept.has(MARK), workers.length], [[], false, 1]);
});

test('a code that ran out is made again, with a new one-time key', async () => {
  const m = await modal();
  const first = last();
  await later(5 * 60_000 + 2000);
  assert.match(m.text(), /Challenge expired/);
  assert.deepEqual(asked(), ['POST', 'POST']);
  assert.notEqual(last().address, first.address);
  assert.equal(code(m), last().deeplink);
  assert.ok(workers[0].isStopped);
  await scan();
  await press(m, 'Continue as a person');
  assert.deepEqual([done, keys()], [1, ['root/11']]);
});

test('no key comes with the answer: somebody is signed in all the same', async () => {
  const m = await modal();
  await scan(PERSON, null);
  await press(m, 'Continue as a person');
  assert.deepEqual([done, keys(), kept.has(MARK)], [1, [], false]);
  assert.equal(server.person, PERSON);
});

test('the key takes too long: after 15 seconds the page goes on without it', async () => {
  const m = await modal();
  await scan();
  const ask = withKey;
  withKey = (type, ...a) => (type === 'signInKey' ? new Promise(() => {}) : ask(type, ...a));
  wait15(400);
  await press(m, 'Continue as a person');
  assert.equal(done, 0);
  assert.match(m.text(), /Signing in…/);
  await passes(400);
  assert.deepEqual([done, workers[0].isStopped], [1, true]);
});

test('another VerusID than one\'s own: its name stands there, and closing the window leaves no session and no key', async () => {
  const m = await modal();
  await scan(idOf('another of mine'));
  assert.match(m.text(), /Confirm sign-in as: ?a person.*Not you\? Close this dialog and start over\./);
  m.rerender(props({ isOpen: false }));
  await settle();
  assert.deepEqual([server.person, keys(), done, workers[0].isStopped], [null, [], 0, true]);
});

test('whatever keeps the key from being asked for, there is a plain sign-in: an older server, this browser, a worker that dies, a slow download', async () => {
  const cases = {
    'a browser that the server doesn\'t know any more': () => { server.known.clear(); },
    'an older server': () => { server.change['POST /auth/consent/challenge'] = () => ({ status: 404, body: { message: 'Route POST:/auth/consent/challenge not found' } }); },
    'this browser': () => { globalThis.__lacks = 'no-locks'; },
    'no worker': () => { globalThis.__worker = () => { throw Object.assign(new Error('no-worker'), { code: 'no-worker' }); }; },
    'a worker that dies': () => { withKey = async () => { throw Object.assign(new Error('WORKER_FAILED'), { code: 'WORKER_FAILED' }); }; },
    'a slow download': () => { withKey = () => new Promise(() => {}); },
  };
  for (const [name, breakIt] of Object.entries(cases)) {
    const was = [globalThis.__worker, withKey];
    breakIt();
    workers.length = 0;
    wait15(name === 'a slow download' ? 400 : 15_000);
    const m = await modal();
    if (name === 'a slow download') { assert.match(m.text(), /Loading/); await passes(400); }
    assert.equal(asked().at(-1), 'GET', name);
    assert.match(m.text(), /Waiting for approval/, name);
    assert.doesNotMatch(m.text(), /Encryption Key Request|timed out|Failed/, name);
    assert.ok(workers.every((w) => w.isStopped), name);
    await scan();
    await press(m, 'Continue as a person');
    m.unmount();
    [globalThis.__worker, withKey] = was;
    globalThis.__lacks = null;
    server.change = {};
    server.person = null;
  }
  assert.equal(done, 6);
});

test('a code that asks for something else than this browser did isn\'t shown: it is said, and a plain sign-in is there', async () => {
  const other = signInLink({ requestId: idOf('x'), address: 'ab'.repeat(43), number: 11 });
  server.change['POST /auth/consent/challenge'] = () => ({ status: 200, body: { data: { challengeId: idOf('x'), deeplink: other } } });
  const m = await modal();
  assert.match(m.text(), /Junction41 sent another request than this browser asked for, so it isn't shown/);
  assert.equal(code(m), null);
  assert.deepEqual(asked(), ['POST', 'GET']);
  assert.match(m.text(), /Waiting for approval/);
});

test('closing the window ends the worker with the one-time key', async () => {
  const m = await modal();
  assert.equal(workers[0].isStopped, false);
  m.rerender(props({ isOpen: false }));
  await settle();
  assert.equal(workers[0].isStopped, true);
  m.rerender(props());
  await settle();
  m.unmount();
  assert.equal(workers[1].isStopped, true, 'and so does leaving the page');
});
