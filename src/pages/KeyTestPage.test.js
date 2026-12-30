// /key-test with the real worker, a made-up server and a made-up phone.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { hireServer, tinyLocks } from '../test-utils/hireServer.js';
import { hireTab, verusLib } from '../test-utils/hireTab.js';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';
import { idOf, wallet } from '../test-utils/phone.js';
import { tinyIdb } from '../test-utils/tinyIdb.js';

const PERSON = idOf('a buyer');
const SOURCE = `
  import { createElement } from 'react';
  import AlarmProvider from './components/Alarms';
  import KeyTestPage from './pages/KeyTestPage';
  export default function Page() { return createElement(AlarmProvider, null, createElement(KeyTestPage)); }`;
const STUBS = {
  'context/AuthContext': 'export const useAuth = () => globalThis.__auth;',
  'hires/hireWorker.js': 'export const askHires = (...a) => globalThis.__ask(...a); export const hireProblem = () => null;',
  '/SaleKeyTest': "export default () => 'THE KEY OF A SALE';",
};
let server, clock, m, marks;
const realFetch = globalThis.fetch;
const settle = async () => { for (let i = 0; i < 60; i++) await new Promise((r) => { setTimeout(r, 0); }); };
beforeEach(async () => {
  clock = installFakeTimers(Date.parse('2026-12-28T12:00:00Z'));
  server = hireServer({ person: PERSON, now: () => Date.now() });
  globalThis.fetch = (...a) => server.fetch(...a);
  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  marks = [];
  globalThis.localStorage = { getItem: () => null, setItem: (name) => marks.push(name), removeItem() {} };
  globalThis.__auth = { user: { verusId: PERSON, identityName: 'mia' }, refreshUser() {} };
  globalThis.__ask = (await hireTab({ idb: tinyIdb(), locks: tinyLocks(), now: () => Date.now() })).ask;
  m = (await loadForMount(null, { source: SOURCE, stubs: STUBS }))({});
  await settle();
});
afterEach(() => {
  m.unmount();
  clock.restore();
  globalThis.fetch = realFetch;
  for (const name of ['document', 'localStorage', '__auth', '__ask']) delete globalThis[name];
});
const text = () => m.text().replace(/\s+/g, ' ');
const press = async (name) => { m.click(m.button(name)); await settle(); };
async function scan(name = 'the wallet') {
  const [requestId, request] = [...server.requests].at(-1);
  server.answer(requestId, wallet(await verusLib(), name).answer({ ...request, requestId }));
  clock.advance(3000);
  await settle();
}

test('two scans, and one line that says whether the phone gave the same key both times', async () => {
  assert.match(text(), /You are signed in as mia@/);
  assert.doesNotMatch(text(), /browser keeps it/, 'this key is only tried');
  await press('Get your key');
  await scan();
  const [, mark] = text().match(/Your phone made the key for December 2026\. Its mark: ([0-9a-f ]+)/);
  assert.doesNotMatch(text(), /Your phone gave|made-up order/);
  await press('Scan again');
  assert.match(text(), /Scan this with Verus Mobile/);
  await scan();
  assert.equal(text().split(mark.trim()).length, 3);
  assert.match(text(), /Your phone gave the same key both times\. A made-up order that was sealed with the first key opened with the last one\./);
  assert.match(text(), /There is no key in the report/);
  assert.doesNotMatch(text(), /KEY OF A SALE/);
  await press('Scan once more');
  await scan();
  assert.match(text(), /the same key all 3 times\./);
  assert.deepEqual(marks, [], 'nor does it say that this browser had one');
});

test('another key the second time', async () => {
  await press('Get your key');
  await scan();
  await press('Scan again');
  await scan('another wallet');
  assert.match(text(), /Your phone didn't give the same key each time\. .*Don't order anything yet, and tell us\. A made-up order that was sealed with the first key didn't open with the last one\./);
  assert.doesNotMatch(text(), /gave the same key/);
});

test('the page is linked from nowhere, and asks for a sign-in', () => {
  const src = path.dirname(import.meta.dirname);
  const naming = fs.readdirSync(src, { recursive: true }).filter((f) => /\.jsx?$/.test(f) && !f.endsWith('.test.js') && fs.readFileSync(path.join(src, f), 'utf8').match(/["'`/]key-test/));
  assert.deepEqual(naming.sort(), ['App.jsx', path.join('pages', 'KeyTestPage.jsx')]);
  assert.match(fs.readFileSync(path.join(src, 'App.jsx'), 'utf8'), /path="key-test" element=\{<ProtectedRoute><KeyTestPage \/><\/ProtectedRoute>\}/);
});
