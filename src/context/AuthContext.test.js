// Who is signed in. Everything open in the swam manager hangs on this, so only an answer from the server signs you out.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { enter } from '../hires/keep.js';
import { fakeStorage } from '../test-utils/fakeStorage.js';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';
import { tinyIdb } from '../test-utils/tinyIdb.js';

const PROBE = `
  import { createElement } from 'react';
  import { AuthProvider, useAuth } from './context/AuthContext';
  function Who() { const { user, loading } = useAuth(); return loading ? 'loading' : user ? 'in as ' + user.verusId : 'out'; }
  export default function Probe() { return createElement(AuthProvider, null, createElement(Who)); }`;
const STUBS = { 'utils/api': 'export function setSessionExpiredHandler() {}', 'utils/lastUse': 'export const tellOfUse = (tell) => { globalThis.__tell = tell; }; export const lastUse = () => 0; export const withUse = (options) => options; export const hearUse = () => {};' };
const answer = (status, data) => async () => ({ ok: status < 400, status, json: async () => ({ data }) });
const SIGNED_IN = answer(200, { authenticated: true, verusId: 'iMe', identityName: 'me' });
const flush = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); };

let session, leaving, clock, mounted, otherTabs, shown;
beforeEach(() => {
  session = SIGNED_IN; mounted = null;
  leaving = answer(200, { success: true });
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.localStorage = fakeStorage();
  globalThis.document = { visibilityState: 'visible' };
  otherTabs = new Set();
  shown = new Set();
  const of = (type) => ({ storage: otherTabs, pageshow: shown })[type];
  globalThis.window = { addEventListener(type, fn) { of(type).add(fn); }, removeEventListener(type, fn) { of(type).delete(fn); } };
  globalThis.fetch = (url) => (String(url).includes('/auth/session') ? session() : String(url).includes('/auth/logout') ? leaving() : Promise.resolve({ ok: false, status: 403, json: async () => ({}) }));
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

test('somebody signed in uses the page: Junction41 hears it although nothing else was asked, and nothing is drawn anew', async () => {
  let asked = 0;
  session = () => { asked += 1; return SIGNED_IN(); };
  const m = await open();
  assert.equal(asked, 1);
  globalThis.__tell();
  await flush();
  assert.equal(asked, 2);
  assert.equal(m.text(), 'in as iMe');
  session = answer(200, { authenticated: false });
  await keepalive(session);
  assert.equal(m.text(), 'out');
  assert.equal(globalThis.__tell, null, 'nobody is there to speak of');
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

// ── Nobody can say whether somebody is signed in ─────────────────────────────────────────────────

const LOST_PROBE = `
  import { createElement } from 'react';
  import { AuthProvider, useAuth } from './context/AuthContext';
  function Who() { const a = globalThis.__auth = useAuth(); return a.user?.verusId ?? (a.loading ? 'loading' : a.sessionUnknown ? 'unknown' : 'out'); }
  export default function Probe() { return createElement(AuthProvider, null, createElement(Who)); }`;
const LOST_STUBS = { 'utils/api': 'export function setSessionExpiredHandler(handler) { globalThis.__expire = handler; }' };
const LOST = async () => { throw new TypeError('network'); };
/** Opens the page with `how` as the server's answer, and counts the questions. */
async function openCounting(how) {
  let asked = 0;
  const { fetch } = globalThis;
  globalThis.fetch = (url, init) => { if (String(url).includes('/auth/session')) asked += 1; return fetch(url, init); };
  session = how;
  mounted = (await loadForMount(null, { source: LOST_PROBE, stubs: LOST_STUBS }))({});
  await flush();
  return { m: mounted, asked: () => asked, wait: async (ms) => { for (let left = ms; left > 0; left -= 1000) { clock.advance(1000); await flush(); } } };
}

test('without an answer it is asked again every 15 seconds, only on a page that is visible, and never after an answer', async () => {
  for (const [how, then] of [[SIGNED_IN, 'iMe'], [answer(200, { authenticated: false }), 'out'], [answer(401), 'out']]) {
    const { m, asked, wait } = await openCounting(LOST);
    assert.deepEqual([m.text(), asked()], ['unknown', 1]);
    await wait(14_000);
    assert.equal(asked(), 1);
    await wait(1000);
    assert.equal(asked(), 2);
    await wait(45_000);
    assert.equal(asked(), 5, 'once in 15 seconds');
    document.visibilityState = 'hidden';
    await wait(60_000);
    assert.equal(asked(), 5);
    session = how;
    document.visibilityState = 'visible';
    await wait(1000);
    assert.deepEqual([m.text(), asked()], [then, 6], 'somebody looks at it again');
    await wait(120_000);
    assert.equal(asked(), 6);
    m.unmount();
  }
});

test('"Try again" counts as a question: the next one comes 15 seconds after it', async () => {
  const { m, asked, wait } = await openCounting(LOST);
  await wait(10_000);
  await m.act(() => globalThis.__auth.askAgain());
  await flush();
  assert.equal(asked(), 2);
  await wait(14_000);
  assert.equal(asked(), 2);
  await wait(1000);
  assert.equal(asked(), 3);
});

test('who signs out after a look without an answer is signed out, and so is who gets a 401', async () => {
  for (const leave of [() => globalThis.__auth.logout(), () => globalThis.__expire(), () => otherTabs.forEach((hear) => hear({ key: 'j41-signed-out' }))]) {
    const { m, asked, wait } = await openCounting(SIGNED_IN);
    session = LOST;
    await m.act(() => globalThis.__auth.refreshUser());
    await flush();
    assert.equal(m.text(), 'iMe', 'a look without an answer changes nothing');
    await m.act(leave);
    await flush();
    assert.equal(m.text(), 'out');
    const before = asked();
    await wait(60_000);
    assert.equal(asked(), before);
    m.unmount();
  }
});

test('an answer to an older question changes nothing: who has signed in meanwhile stays signed in', async () => {
  const { m, wait } = await openCounting(LOST);
  let old;
  session = () => new Promise((r) => { old = r; });
  await wait(15_000);
  const { fetch } = globalThis;
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ data: { identityAddress: 'iMe', identityName: 'me' } }), json: async () => ({}) });
  await m.act(() => globalThis.__auth.login('challenge', 'me@', 'signature'));
  globalThis.fetch = fetch;
  old(await answer(200, { authenticated: false })());
  await flush();
  assert.equal(m.text(), 'iMe');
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
  session = LOST;
  const m = await openWithKeys();
  await flush();
  assert.equal(m.text(), 'out');
  assert.equal(owners().length, 3, 'Junction41 says nothing: nothing is known');
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ data: { identityAddress: 'iMe', identityName: 'me' } }), json: async () => ({}) });
  await globalThis.__auth.login('challenge', 'me@', 'signature');
  await flush();
  assert.equal(m.text(), 'iMe');
  assert.deepEqual(owners(), MINE);
});

test('signing out removes every key, and the readable draft of an order', async () => {
  const m = await openWithKeys();
  await flush();
  sessionStorage.setItem('hire-draft', '{"description":"my words"}');
  m.batching += 1; // React draws a moment later, and until then the page works on
  assert.deepEqual(await globalThis.__auth.logout(), { hasForgotten: true, isOut: true });
  sessionStorage.setItem('j41-sale-key:iMe/iShop/sale', 'opened in that moment');
  sessionStorage.setItem('hire-draft', 'typed in that moment');
  sessionStorage.setItem('review-draft:j1', '{"buyer":"iMe","rating":4,"words":"Quick."}');
  m.batching -= 1;
  m.render();
  assert.equal(m.text(), 'out');
  assert.deepEqual([owners(), sessionStorage.getItem('hire-draft'), sessionStorage.getItem('review-draft:j1')], [[], null, null]);
});

test('without a clear answer to the sign-out the page never looks signed out, but every key is gone, and the other tabs hear nothing', async () => {
  for (const [name, how] of [['no network', LOST], ['the server is restarting', answer(503)], ['too often', answer(429)], ["somebody else's page", async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('html'); } })]]) {
    const m = await openWithKeys();
    await flush();
    sessionStorage.setItem('hire-draft', '{}');
    leaving = how;
    assert.deepEqual(await globalThis.__auth.logout(), { hasForgotten: true, isOut: false }, name);
    await flush();
    assert.deepEqual([m.text(), owners(), sessionStorage.getItem('hire-draft'), localStorage.getItem('j41-signed-out')], ['iMe', [], null, null], name);
    leaving = answer(401);
    assert.equal((await globalThis.__auth.logout()).isOut, true, 'there is no session any more');
    await flush();
    assert.equal(m.text(), 'out');
    m.unmount();
    localStorage.removeItem('j41-signed-out');
  }
});

test('a sign-out that never gets an answer is given up after ten seconds', async () => {
  const m = await openWithKeys();
  await flush();
  const { setTimeout: later } = globalThis;
  let give;
  globalThis.setTimeout = (fn, ms) => { if (ms === 10_000) { give = fn; return 0; } return later(fn, ms); };
  try {
    globalThis.fetch = (url, { signal }) => new Promise((resolve, reject) => { signal.addEventListener('abort', () => reject(signal.reason)); });
    const going = globalThis.__auth.logout();
    await flush();
    give();
    assert.equal((await going).isOut, false);
    assert.equal(m.text(), 'iMe');
  } finally { globalThis.setTimeout = later; }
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

test('signing out ends the worker of the hires before the keys go, also from another tab, and so does another person', async () => {
  const idb = globalThis.indexedDB = tinyIdb();
  const steps = globalThis.__steps = [];
  const stubs = { ...STUBS, 'hires/hireWorker': `export const stopHires = () => { globalThis.__steps.push('worker ends'); };`, 'hires/keep': `export const waitsHere = async () => ({ unsent: 0, orders: 0 }); export const keepOnly = async (person) => { globalThis.__steps.push('keep only ' + person); }; export const forgetAll = async () => { globalThis.__steps.push('empty'); return true; };` };
  const source = PROBE.replace('return loading', 'globalThis.__auth = useAuth(); return loading');
  try {
    mounted = (await loadForMount(null, { source, stubs }))({});
    await flush();
    assert.deepEqual(steps.splice(0), ['keep only iMe']);
    await globalThis.__auth.refreshUser();
    await flush();
    assert.ok(!steps.splice(0).includes('worker ends'), 'the same person goes on');
    session = answer(200, { authenticated: true, verusId: 'iYou', identityName: 'you' });
    await globalThis.__auth.refreshUser();
    await flush();
    assert.deepEqual(steps.splice(0), ['worker ends', 'keep only iYou']);
    globalThis.fetch = async () => { steps.push('server'); return { ok: true, status: 200, json: async () => ({ data: { success: true } }) }; };
    await globalThis.__auth.logout();
    assert.deepEqual(steps.splice(0, 3), ['worker ends', 'empty', 'server']);
    await flush();
    steps.length = 0;
    localStorage.setItem('j41-signed-out', String(Date.now() + 1));
    for (const hear of otherTabs) hear({ key: 'j41-signed-out' });
    assert.ok(steps.includes('worker ends'));
  } finally { delete globalThis.indexedDB; delete globalThis.__steps; void idb; }
});

// ── What this browser keeps of sealed hires (hires/keep.js) ──────────────────────────────────────

const settle = async () => { for (let i = 0; i < 60; i++) await new Promise((r) => setTimeout(r, 0)); };
/** As long as the other tabs have to say that they keep a draft. */
const tabsHeard = async () => { await new Promise((r) => setTimeout(r, 250)); await settle(); };
/** The page of iMe, with a key and `unsent` messages in the store, and keys of sales and a draft in the tab. */
async function openWithHires({ unsent = [] } = {}) {
  const idb = globalThis.indexedDB = tinyIdb();
  const m = await openWithKeys();
  await settle();
  const keep = await enter('iMe');
  await keep.put('root/11', { root: 'mine' });
  await keep.put('notes/a', { unsent });
  sessionStorage.setItem('hire-draft', '{"description":"my words"}');
  const kept = () => [Object.keys(idb.all()).some((name) => name.includes('/')), owners().length > 0, sessionStorage.getItem('hire-draft') !== null];
  return { m, idb, keep, kept };
}
const ALL = [true, true, true], NOTHING = [false, false, false];
const NOBODY = answer(200, { authenticated: false });
afterEach(() => { delete globalThis.indexedDB; });

test('sealed hires: what is kept of them is this person\'s alone, and signing out empties it first, then tells the server', async () => {
  const before = globalThis.indexedDB = tinyIdb();
  await (await enter('iOther')).put('root/11', { root: 'theirs' });
  const page = await openWithKeys();
  await settle();
  assert.equal('root/11' in before.all(), false, 'somebody else had signed in here before');
  page.unmount();

  const { idb, keep } = await openWithHires();
  let atTheServer;
  leaving = async () => { atTheServer = Object.keys(idb.all()); throw new TypeError('network'); };
  assert.equal((await globalThis.__auth.logout()).hasForgotten, true);
  assert.deepEqual(atTheServer, []);
  await assert.rejects(keep.put('root/11', { root: 'late' }), { code: 'FORGOTTEN' });
  globalThis.indexedDB = { open() { throw new Error('broken'); } };
  assert.equal((await globalThis.__auth.logout()).hasForgotten, false, 'and whoever signs out is told');
});

test('a session that has run out empties this browser as signing out does, but only once Junction41 says itself that nobody is signed in', async () => {
  for (const [name, how, left] of [['one route refused, the session is there', SIGNED_IN, ALL], ['no answer', LOST, ALL], ['the server is restarting', answer(503), ALL], ['nobody is signed in', NOBODY, NOTHING], ['401', answer(401), NOTHING]]) {
    const { m, kept } = await openWithHires();
    session = how;
    m.act(() => globalThis.__expire());
    assert.equal(m.text(), 'out');
    await tabsHeard();
    assert.deepEqual([m.text(), kept()], ['out', left], name);
    assert.equal(localStorage.getItem('j41-signed-out'), null, 'each tab asks for itself');
    m.unmount();
    session = SIGNED_IN;
  }
  const { m, kept } = await openWithHires();
  await keepalive(NOBODY);
  await tabsHeard();
  assert.deepEqual([m.text(), kept(), globalThis.__auth.showAuthModal, globalThis.__auth.leftHere], ['out', NOTHING, false, null], 'the check says the session ended');
});

test('and so does a page that is opened after the session ran out', async () => {
  const { m, kept, idb } = await openWithHires();
  m.unmount();
  const tab = globalThis.sessionStorage;
  session = NOBODY;
  mounted = (await loadForMount(null, { source: SALE_PROBE, stubs: SALE_STUBS }))({});
  await tabsHeard();
  assert.equal(globalThis.sessionStorage, tab);
  assert.deepEqual([mounted.text(), kept(), globalThis.__auth.showAuthModal], ['out', NOTHING, false]);
  assert.deepEqual(idb.all(), {});
});

test('with a message that isn\'t sent yet it asks first: nothing goes, and the sign-in window says how many wait', async () => {
  const { m, kept } = await openWithHires({ unsent: ['one', 'two'] });
  await keepalive(NOBODY);
  await tabsHeard();
  assert.deepEqual([m.text(), kept(), globalThis.__auth.showAuthModal, globalThis.__auth.leftHere], ['out', ALL, true, { unsent: 2, isOrder: false }]);
  session = SIGNED_IN;
  await globalThis.__auth.refreshUser();
  await settle();
  assert.deepEqual([m.text(), kept(), globalThis.__auth.leftHere], ['iMe', ALL, null], 'the same person goes on');
  await keepalive(NOBODY);
  await tabsHeard();
  await globalThis.__auth.forgetHere();
  await settle();
  assert.deepEqual([m.text(), kept(), globalThis.__auth.leftHere], ['out', NOTHING, null], 'they said that it may go');
});

const DRAFT = 'j41-sale-key:iMe/draft';
const theirDraft = JSON.stringify({ about: { serviceId: 's1', kept: {} }, at: 1 });

test('an order that somebody began to write in this tab, or that waits at the phone, is asked about in the same way', async () => {
  const until = Date.now() + 24 * 3_600_000;
  for (const [name, begins] of [
    ['a draft', () => sessionStorage.setItem(DRAFT, theirDraft)],
    ['at the phone', (keep) => keep.put('order/a', { challengeId: 'c1', at: 1, until })],
  ]) {
    const { m, keep, kept } = await openWithHires();
    await begins(keep);
    await keepalive(NOBODY);
    await tabsHeard();
    assert.deepEqual([m.text(), kept(), globalThis.__auth.showAuthModal, globalThis.__auth.leftHere], ['out', ALL, true, { unsent: 0, isOrder: true }], name);
    session = SIGNED_IN;
    await globalThis.__auth.refreshUser();
    await settle();
    assert.deepEqual([m.text(), kept(), globalThis.__auth.leftHere], ['iMe', ALL, null], `${name}: the same person goes on`);
    await keepalive(NOBODY);
    await tabsHeard();
    await globalThis.__auth.forgetHere();
    await settle();
    assert.deepEqual([kept(), sessionStorage.getItem(DRAFT), globalThis.__auth.leftHere], [NOTHING, null, null], `${name}: they said that it may go`);
    m.unmount();
    session = SIGNED_IN;
  }
  const { kept, keep } = await openWithHires();
  await keep.put('order/a', { end: { is: 'placed', jobId: 'j1' }, until });
  await keepalive(NOBODY);
  await tabsHeard();
  assert.deepEqual([kept(), globalThis.__auth.leftHere], [NOTHING, null], 'an order that is placed waits no more');
});

test('a browser in which tabs can\'t talk to each other still asks about the draft of this one', async () => {
  const { BroadcastChannel: real } = globalThis;
  delete globalThis.BroadcastChannel;
  try {
    const { m, kept } = await openWithHires();
    sessionStorage.setItem(DRAFT, theirDraft);
    await keepalive(NOBODY);
    await settle();
    assert.deepEqual([kept(), globalThis.__auth.leftHere], [ALL, { unsent: 0, isOrder: true }]);
    m.unmount();
  } finally { globalThis.BroadcastChannel = real; }
});

test('a draft in another tab counts too: what would be deleted here is what opens it there', async () => {
  const there = new BroadcastChannel('j41-drafts');
  const heard = [];
  try {
    there.onmessage = ({ data }) => { heard.push(data); if (data === 'draft?') there.postMessage('draft'); };
    const { m, kept } = await openWithHires();
    await keepalive(NOBODY);
    await tabsHeard();
    assert.deepEqual([m.text(), kept(), globalThis.__auth.leftHere], ['out', ALL, { unsent: 0, isOrder: true }]);
    heard.length = 0;
    there.postMessage('draft?');
    await tabsHeard();
    assert.deepEqual(heard, [], 'this tab has none');
    sessionStorage.setItem(DRAFT, theirDraft);
    there.postMessage('draft?');
    await tabsHeard();
    assert.deepEqual(heard, ['draft'], 'and says so to a tab that asks, once it has one');
  } finally { there.close(); }
});

test('who signs in while this browser looks what is left loses nothing', async () => {
  const { m, kept } = await openWithHires();
  session = NOBODY;
  const asking = globalThis.__auth.refreshUser();
  await asking;
  session = SIGNED_IN;
  await globalThis.__auth.refreshUser();
  await settle();
  assert.deepEqual([m.text(), kept()], ['iMe', ALL]);
});

test('a browser that can\'t delete it says so to whoever was signed in, and not to everybody who opens the site', async () => {
  const { m } = await openWithHires();
  globalThis.indexedDB = { open() { throw new Error('broken'); } };
  await keepalive(NOBODY);
  await tabsHeard();
  assert.deepEqual([globalThis.__auth.showAuthModal, globalThis.__auth.leftHere], [true, { isStuck: true }]);
  m.unmount();
  mounted = (await loadForMount(null, { source: SALE_PROBE, stubs: SALE_STUBS }))({});
  await tabsHeard();
  assert.deepEqual([globalThis.__auth.showAuthModal, globalThis.__auth.leftHere], [false, null]);
});

// ── Away for more than an hour ──
const AWAY_PROBE = `
  import { createElement } from 'react';
  import { AuthProvider, useAuth } from './context/AuthContext';
  function Who() {
    const { user, isAdmin, showAuthModal, signInWhy, only, signedInAgain, setShowAuthModal, login } = useAuth();
    globalThis.__does = { signedInAgain, setShowAuthModal, login };
    return [user?.verusId ?? 'nobody', isAdmin && 'operator', showAuthModal && 'window: ' + signInWhy, only && 'only ' + only.verusId + ' ' + only.identityName].filter(Boolean).join(' | ');
  }
  export default function Probe() { return createElement(AuthProvider, null, createElement(Who)); }`;
const WINDOW = 'window: You were away for a while. Scan once to go on.';
/** The page, and what a press would ask of it. The scan is asked for as the module of the page itself does. */
async function away() {
  mounted = (await loadForMount(null, { source: AWAY_PROBE, stubs: { ...STUBS, 'utils/away': 'export const NOT_FRESH = "SESSION_NOT_FRESH"; export const AWAY = "You were away for a while. Scan once to go on."; export const setScan = (open) => { globalThis.__scan = open; };' } }))({});
  await flush();
  return mounted;
}

test('away for more than an hour: the window says why, takes only the one who is signed in here, and what waits hears that they did', async () => {
  const m = await away();
  const asked = globalThis.__scan();
  await flush();
  assert.equal(m.text(), `iMe | ${WINDOW} | only iMe me`);
  globalThis.__does.signedInAgain(1234);
  globalThis.__does.setShowAuthModal(false);
  assert.equal(await asked, 1234, 'when their phone answered');
  await flush();
  assert.equal(m.text(), 'iMe');
});

test('the window is closed, or the session ends, or somebody signs out in another tab: what waits hears that they didn\'t', async () => {
  for (const [end, now] of [
    [() => globalThis.__does.setShowAuthModal(false), /^iMe$/],
    [() => keepalive(answer(200, { authenticated: false })), /^nobody/],
    [() => { for (const hears of otherTabs) hears({ key: 'j41-signed-out' }); }, /./],
  ]) {
    session = SIGNED_IN;
    const m = await away();
    const asked = globalThis.__scan();
    await flush();
    end();
    await flush();
    assert.equal(await Promise.race([asked, new Promise((r) => { setTimeout(r, 20, 'still waits'); })]), false);
    assert.doesNotMatch(m.text(), /only iMe/);
    assert.match(m.text(), now);
    m.unmount();
  }
  mounted = null;
});

test('before the page knows who is signed in, it asks first', async () => {
  let say;
  session = () => new Promise((resolve) => { say = resolve; });
  const m = await away();
  const first = say; // the page's own question is still under way
  const asked = globalThis.__scan();
  say(await SIGNED_IN());
  await flush();
  first(await SIGNED_IN());
  await flush();
  assert.match(m.text(), /window: You were away/);
  globalThis.__does.setShowAuthModal(false);
  assert.equal(await asked, false);
});

test('an operator who was away is still shown the way to their pages, and the page doesn\'t ask for a scan by itself', async () => {
  const [was, options] = [globalThis.fetch, []];
  globalThis.fetch = (url, how) => {
    if (!String(url).includes('admin-stats')) return was(url, how);
    options.push(how);
    return Promise.resolve({ ok: false, status: 403, json: async () => ({ error: { code: 'SESSION_NOT_FRESH' } }) });
  };
  const m = await away();
  assert.equal(m.text(), 'iMe | operator');
  assert.deepEqual(options.map((o) => o.isQuiet), [true]);
});
