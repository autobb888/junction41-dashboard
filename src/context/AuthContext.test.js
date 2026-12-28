// Who is signed in. Everything open in the swam manager hangs on this, so only an answer from the server signs you out.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-utils/fakeStorage.js';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';

const PROBE = `
  import { createElement } from 'react';
  import { AuthProvider, useAuth } from './context/AuthContext';
  function Who() { const { user, loading } = useAuth(); return loading ? 'loading' : user ? 'in as ' + user.verusId : 'out'; }
  export default function Probe() { return createElement(AuthProvider, null, createElement(Who)); }`;
const STUBS = { 'utils/api': 'export function setSessionExpiredHandler() {}' };
const answer = (status, data) => async () => ({ ok: status < 400, status, json: async () => ({ data }) });
const SIGNED_IN = answer(200, { authenticated: true, verusId: 'iMe', identityName: 'me' });
const flush = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); };

let session, clock, mounted, otherTabs, shown;
beforeEach(() => {
  session = SIGNED_IN; mounted = null;
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.localStorage = fakeStorage();
  globalThis.document = { visibilityState: 'visible' };
  otherTabs = new Set();
  shown = new Set();
  const of = (type) => ({ storage: otherTabs, pageshow: shown })[type];
  globalThis.window = { addEventListener(type, fn) { of(type).add(fn); }, removeEventListener(type, fn) { of(type).delete(fn); } };
  globalThis.fetch = (url) => (String(url).includes('/auth/session') ? session() : Promise.resolve({ ok: false, status: 403, json: async () => ({}) }));
  clock = installFakeTimers(0);
});
afterEach(() => { mounted?.unmount(); clock.restore(); });
async function open() {
  mounted = (await loadForMount(null, { source: PROBE, stubs: STUBS }))({});
  await flush();
  return mounted;
}
const keepalive = async (how) => { session = how; clock.advance(10 * 60_000); await flush(); };

test('a check that fails on the way does not sign you out, and the next one still runs', async () => {
  const m = await open();
  assert.equal(m.text(), 'in as iMe');
  await keepalive(async () => { throw new TypeError('network'); });
  assert.equal(m.text(), 'in as iMe', 'no network');
  await keepalive(answer(503));
  assert.equal(m.text(), 'in as iMe', 'the server is restarting');
  await keepalive(async () => ({ ok: false, status: 502, json: async () => { throw new SyntaxError('html'); } }));
  assert.equal(m.text(), 'in as iMe', 'a proxy page instead of an answer');
  await keepalive(answer(200, { authenticated: false }));
  assert.equal(m.text(), 'out', 'the session ended');
});

test('a 401 signs you out; with nobody signed in, a failed check leaves it that way', async () => {
  const m = await open();
  await keepalive(answer(401));
  assert.equal(m.text(), 'out');
  m.unmount();
  session = async () => { throw new TypeError('network'); };
  assert.equal((await open()).text(), 'out');
});

test('a check that never ends is given up after ten seconds', async () => {
  let give;
  const { setTimeout: later } = globalThis;
  globalThis.setTimeout = (fn, ms) => { if (ms === 10_000) { give = fn; return 0; } return later(fn, ms); };
  try {
    globalThis.fetch = (url, { signal } = {}) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    const m = await open();
    assert.equal(m.text(), 'loading');
    give();
    await flush();
    assert.equal(m.text(), 'out');
  } finally { globalThis.setTimeout = later; }
});

// ── The keys of a sale (utils/saleKey.js) belong to one identity ─────────────────────────────────

const SALE_PROBE = `
  import { createElement } from 'react';
  import { AuthProvider, useAuth } from './context/AuthContext';
  function Who() { globalThis.__auth = useAuth(); return globalThis.__auth.user?.verusId ?? 'out'; }
  export default function Probe() { return createElement(AuthProvider, null, createElement(Who)); }`;
const SALE_STUBS = { 'utils/api': 'export function setSessionExpiredHandler(handler) { globalThis.__expire = handler; }' };
const owners = () => Object.keys(sessionStorage).filter((name) => name.startsWith('j41-sale-key:')).map((name) => name.slice(13)).sort();
async function openWithKeys() {
  globalThis.sessionStorage = fakeStorage();
  for (const name of ['iMe/iShop/sale', 'iMe/iShop/request', 'iZoe/iShop/sale']) sessionStorage.setItem(`j41-sale-key:${name}`, '{}');
  mounted = (await loadForMount(null, { source: SALE_PROBE, stubs: SALE_STUBS }))({});
  return mounted;
}
const MINE = ['iMe/iShop/request', 'iMe/iShop/sale'];

test("once the site knows who is signed in, everybody else's keys go, and that one's stay", async () => {
  const m = await openWithKeys();
  assert.equal(owners().length, 3, 'not known yet');
  await flush();
  assert.equal(m.text(), 'iMe');
  assert.deepEqual(owners(), MINE);
  await keepalive(answer(200, { authenticated: true, verusId: 'iZoe', identityName: 'zoe' })); // signed in in another tab
  assert.equal(m.text(), 'iZoe');
  assert.deepEqual(owners(), []);
});

test('a sign-in removes the keys of the others', async () => {
  session = answer(401);
  const m = await openWithKeys();
  await flush();
  assert.equal(m.text(), 'out');
  assert.equal(owners().length, 3, 'nobody is signed in: nothing is known');
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ data: { identityAddress: 'iMe', identityName: 'me' } }), json: async () => ({}) });
  await globalThis.__auth.login('challenge', 'me@', 'signature');
  await flush();
  assert.equal(m.text(), 'iMe');
  assert.deepEqual(owners(), MINE);
});

test('signing out removes every key, also with no network; a session that ends removes none', async () => {
  const m = await openWithKeys();
  await flush();
  globalThis.__expire();
  await flush();
  assert.equal(m.text(), 'out');
  assert.deepEqual(owners(), MINE, 'a 401 on the way');
  await globalThis.__auth.refreshUser();
  await flush();
  assert.equal(m.text(), 'iMe');
  await keepalive(answer(200, { authenticated: false }));
  assert.equal(m.text(), 'out');
  assert.deepEqual(owners(), MINE, 'the check says the session ended');

  await globalThis.__auth.refreshUser(); // signed in again
  globalThis.fetch = async () => { throw new TypeError('network'); };
  m.batching += 1; // React draws a moment later, and until then the page works on
  await globalThis.__auth.logout();
  sessionStorage.setItem('j41-sale-key:iMe/iShop/sale', 'opened in that moment');
  m.batching -= 1;
  m.render();
  assert.equal(m.text(), 'out');
  assert.deepEqual(owners(), []);
});

test('signing out in another tab signs this one out and removes every key; this tab tells the others', async () => {
  const m = await openWithKeys();
  await flush();
  assert.equal(localStorage.getItem('j41-signed-out'), null);
  m.act(() => otherTabs.forEach((hear) => hear({ key: 'j41-signed-out' })));
  assert.equal(m.text(), 'out');
  assert.deepEqual(owners(), []);

  await globalThis.__auth.refreshUser();
  assert.equal(m.text(), 'iMe');
  await globalThis.__auth.logout();
  assert.ok(Number(localStorage.getItem('j41-signed-out')) >= 0 && localStorage.getItem('j41-signed-out') !== null);
  m.unmount();
  assert.equal(otherTabs.size, 0);
});

test('a page that the browser kept aside and shows again looks whether somebody signed out meanwhile', async () => {
  const m = await openWithKeys();
  await flush();
  m.act(() => shown.forEach((look) => look()));
  assert.deepEqual([m.text(), owners()], ['iMe', MINE], 'nobody did');
  localStorage.setItem('j41-signed-out', '5000');
  m.act(() => shown.forEach((look) => look()));
  assert.equal(m.text(), 'out');
  assert.deepEqual(owners(), []);
});
