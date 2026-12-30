import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { hireServer, tinyLocks } from '../../test-utils/hireServer.js';
import { hireTab, verusLib } from '../../test-utils/hireTab.js';
import { installFakeTimers, loadForMount } from '../../test-utils/mountHooks.js';
import { idOf, keyLink, wallet } from '../../test-utils/phone.js';
import { tinyIdb } from '../../test-utils/tinyIdb.js';

const PERSON = idOf('a buyer');
const SOURCE = `
  import { createElement, Fragment } from 'react';
  import AlarmProvider from './components/Alarms';
  import HireKey from './components/hires/HireKey';
  import useHireKey from './hooks/useHireKey';
  function Panel() { const hireKey = useHireKey(); return createElement(Fragment, null, createElement(HireKey, { hireKey }), hireKey.is === 'here' && createElement('p', null, 'KEY OF ' + hireKey.number)); }
  export default function Page() { return createElement(AlarmProvider, null, createElement(Panel)); }`;
const STUBS = {
  'context/AuthContext': 'export const useAuth = () => globalThis.__auth;',
  'hires/hireWorker.js': 'export const askHires = (...a) => globalThis.__ask(...a); export const hireProblem = () => globalThis.__lacks ?? null;',
};

let server, idb, locks, clock, mounted, looks, marks;
const realFetch = globalThis.fetch;
beforeEach(async () => {
  clock = installFakeTimers(Date.parse('2026-12-28T12:00:00Z'));
  server = hireServer({ person: PERSON, now: () => Date.now() });
  globalThis.fetch = (...a) => server.fetch(...a);
  [idb, locks, mounted, looks] = [tinyIdb(), tinyLocks(), [], new Set()];
  globalThis.document = { visibilityState: 'visible', addEventListener: (_, fn) => looks.add(fn), removeEventListener: (_, fn) => looks.delete(fn) };
  marks = new Map();
  globalThis.localStorage = { getItem: (name) => marks.get(name) ?? null, setItem: (name, value) => marks.set(name, value), removeItem: (name) => marks.delete(name) };
  globalThis.__auth = { user: { verusId: PERSON, identityName: 'mia' }, refreshUser: () => { globalThis.__asked = true; } };
});
afterEach(() => {
  mounted.forEach((m) => m.unmount());
  clock.restore();
  globalThis.fetch = realFetch;
  for (const name of ['document', 'localStorage', '__auth', '__ask', '__lacks', '__asked']) delete globalThis[name];
});
const settle = async () => { for (let i = 0; i < 60; i++) await new Promise((r) => { setTimeout(r, 0); }); };
/** A page in a tab of its own. After a reload it is a new one. */
async function page() {
  const { ask } = await hireTab({ idb, locks, now: () => Date.now() });
  globalThis.__ask = ask;
  const m = (await loadForMount(null, { source: SOURCE, stubs: STUBS }))({});
  mounted.push(m);
  await settle();
  return m;
}
const press = async (m, name) => { m.click(m.button(name)); await settle(); };
const later = async (ms) => { clock.advance(ms); await settle(); };
async function scan() {
  const [requestId, request] = [...server.requests].at(-1);
  server.answer(requestId, wallet(await verusLib(), 'the wallet').answer({ ...request, requestId }));
  await later(3000);
}

test('one press, one scan, and the panel is gone; after a reload there is nothing to do', async () => {
  const m = await page();
  assert.match(m.text(), /Open your hires.*What you write in a hire is locked in this browser\. Your wallet makes the key: one scan in each browser, and another one when a new month begins\. The browser keeps it until you are signed out\. That happens by itself when no page of Junction41 was open in front of you for 12 hours, or a day after you signed in\. On a computer that isn't yours, sign out when you are done\./);
  assert.match(m.text(), /Z seed of your wallet\. Keep its words/);
  await press(m, 'Get your key');
  const [, { deeplink }] = [...server.requests].at(-1);
  assert.match(m.text(), /Scan this with Verus Mobile\. It makes a key that reads your hires and can't spend anything\./);
  assert.equal(m.hosts().find((n) => n.type === 'a' && /Open in Verus Mobile/.test(m.textOf(n))).props.href, deeplink);
  assert.doesNotMatch(m.text(), /your other tab/);
  assert.deepEqual([...marks], []);
  await scan();
  assert.equal(m.text(), 'KEY OF 11');
  assert.deepEqual([...marks], [['j41_had_hire_key', '1']], 'a mark without any secret: the next sign-in here asks for the key too');
  assert.equal((await page()).text(), 'KEY OF 11');
});

test('the page that was dropped while the wallet was in front goes on with the same request', async () => {
  const first = await page();
  await press(first, 'Get your key');
  const [, { deeplink }] = [...server.requests].at(-1);
  first.unmount();
  const m = await page();
  assert.equal(m.hosts().find((n) => n.type === 'a' && /Open in/.test(m.textOf(n))).props.href, deeplink);
  await scan();
  assert.equal(m.text(), 'KEY OF 11');
  assert.equal(server.requests.size, 0);
});

test('a second tab that asks shows the same request and says so; one that is looked at again sees the key', async () => {
  const two = await page();
  const one = await page();
  await press(one, 'Get your key');
  await press(two, 'Get your key');
  assert.match(two.text(), /This is the same request as in your other tab\. Answer it once\./);
  await later(3000);
  assert.match(two.text(), /your other tab/, 'also after the next look');
  const three = await page();
  await scan();
  for (const look of looks) look();
  await settle();
  for (const m of [one, two, three]) assert.equal(m.text(), 'KEY OF 11');
});

test('a request that isn\'t the one asked for: never shown, and the alarm stays until the person closes it', async () => {
  server.change['POST /v1/me/hire-key'] = (body) => ({ body: { challengeId: idOf('r'), deeplink: keyLink({ requestId: idOf('r'), person: PERSON, number: 10, address: body.encryptToAddressHex }), expectedSigner: PERSON } });
  const m = await page();
  await press(m, 'Get your key');
  const said = "Junction41 sent another request than this browser asked for, so it isn't shown. Load the page again, and tell us if it says this again.";
  assert.equal(m.text().split(said).length, 2, 'once');
  assert.match(m.text(), /Code: KEY_REQUEST_WRONG \(number\)/);
  assert.equal(m.hosts().filter((n) => n.type === 'a').length, 0);
  await later(60_000);
  assert.ok(m.text().includes(said));
  delete server.change['POST /v1/me/hire-key'];
  await press(m, 'Ask again');
  assert.ok(m.text().includes(said), 'also when it goes on');
  m.click(m.button('Close'));
  assert.ok(!m.text().includes(said));
});

test('an answer that takes longer than the time between two looks still counts', async () => {
  const m = await page();
  await press(m, 'Get your key');
  const [requestId, request] = [...server.requests].at(-1);
  server.answer(requestId, wallet(await verusLib(), 'the wallet').answer({ ...request, requestId }));
  let arrive;
  server.change['GET /v1/me/hire-key'] = () => new Promise((r) => { arrive = r; });
  const asked = server.asked.length;
  await later(10_000);
  assert.equal(server.asked.length, asked + 1, 'one at a time');
  delete server.change['GET /v1/me/hire-key'];
  arrive();
  await settle();
  assert.equal(m.text(), 'KEY OF 11');
});

test('what was asked before a press doesn\'t count after it', async () => {
  const m = await page();
  const real = globalThis.__ask;
  let arrive;
  globalThis.__ask = (type, ...more) => (type === 'key' ? new Promise((r) => { arrive = r; }) : real(type, ...more));
  for (const look of looks) look();
  await press(m, 'Get your key');
  arrive({ is: 'none', number: 11 });
  await settle();
  assert.match(m.text(), /Scan this with Verus Mobile/);
});

test('what the person is told while they wait, and when it ends', async () => {
  const m = await page();
  await press(m, 'Get your key');
  [...server.requests.values()][0].lastError = 'SIGNER_MISMATCH';
  await later(3000);
  assert.match(m.text(), /An answer came back from another identity\. Scan again, and answer with the wallet profile that holds mia@\./);
  [...server.requests.values()][0].lastError = null;
  await later(60_000);
  assert.match(m.text(), /No usable answer yet/);
  server.change['GET /v1/me/hire-key'] = () => { throw new TypeError('network'); };
  await later(3000);
  assert.match(m.text(), /Junction41 can't be reached\. Your request still stands, and this page goes on asking\./);
  server.change = {};
  server.requests.clear();
  await later(3000);
  assert.match(m.text(), /This request ran out before the key was here\. Ask again\./);
  await press(m, 'Ask again');
  await scan();
  assert.equal(m.text(), 'KEY OF 11');
});

test('the wallet has answered and Junction41 still checks it: the page says so beside the code', async () => {
  const m = await page();
  await press(m, 'Get your key');
  const request = [...server.requests.values()][0];
  const code = () => m.find((n) => n.type === 'a' && n.props.href === request.deeplink);
  assert.ok(code());
  request.phoneAnswered = true;
  await later(3000);
  await later(60_000);
  assert.match(m.text(), /Your phone's answer is here\. Junction41 is still checking it\. Leave this page open: nothing is sent before that\./);
  assert.ok(code(), 'it can be somebody else\'s answer, so the code stays');
  assert.doesNotMatch(m.text(), /No usable answer yet/);
  Object.assign(request, { phoneAnswered: false, lastError: 'SIGNER_MISMATCH' });
  await later(3000);
  assert.doesNotMatch(m.text(), /answer is here/);
  assert.match(m.text(), /An answer came back from another identity/);
  assert.ok(code());
});

test('a browser that can\'t, a server that hasn\'t got it yet, and somebody who was signed out', async () => {
  globalThis.__lacks = 'no-locks';
  assert.match((await page()).text(), /This browser is too old to lock what you write\. Use a newer browser\./);
  assert.deepEqual(server.asked, []);
  globalThis.__lacks = null;
  server.change['POST /v1/me/hire-key'] = () => ({ status: 404, body: { error: { code: 'NOT_FOUND' } } });
  const m = await page();
  await press(m, 'Get your key');
  assert.match(m.text(), /Junction41 is being updated\. Try again in a minute\./);
  server.person = null;
  delete server.change['POST /v1/me/hire-key'];
  await press(m, 'Ask again');
  assert.match(m.text(), /signed out/);
  assert.equal(globalThis.__asked, true, 'the page looks who is signed in');
});
