// The server looks up names only for somebody who is signed in. Signed out nothing is asked, and the shortened address stands there.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const PROBE = `
  import { createElement as h } from 'react';
  import { IdentityProvider, useDisplayName } from './context/IdentityContext';
  function Name({ of }) { return useDisplayName(of); }
  export default function Page({ user }) { globalThis.__user = user; return h(IdentityProvider, null, h(Name, { of: 'iSellerSellerSeller' })); }`;

test('signed out no name is asked for; once somebody signs in, it is', async () => {
  const calls = [];
  globalThis.fetch = async (url, init) => { calls.push([url, JSON.parse(init.body)]); return Response.json({ data: { iSellerSellerSeller: 'ann.agentplatform@' } }); };
  const wait = () => new Promise((r) => setTimeout(r, 80)); // the names of one screen are asked for together, after 50 ms
  const mount = await loadForMount(null, { source: PROBE, stubs: { './AuthContext': 'export function useAuth() { return { user: globalThis.__user }; }' } });
  const m = mount({ user: null });
  await wait();
  assert.deepEqual([calls, m.text()], [[], 'iSel...ller']);
  m.rerender({ user: { verusId: 'iMe' } });
  await wait();
  assert.deepEqual(calls, [['/v1/resolve-names', { addresses: ['iSellerSellerSeller'] }]]);
  assert.equal(m.text(), 'ann.agentplatform@');
  m.unmount();
});

let mounted;
afterEach(() => { if (mounted?.mounted) mounted.unmount(); }); // or it would go on asking

const PAGE = `
  import { createElement as h } from 'react';
  import { IdentityProvider, useDisplayName } from './context/IdentityContext';
  function Name({ of }) { return h('i', null, useDisplayName(of)); }
  export default function Page({ user, of }) { globalThis.__user = user; return h(IdentityProvider, null, of.map((a) => h(Name, { key: a, of: a }))); }`;
const later = (ms) => new Promise((r) => { setTimeout(r, ms); });
const people = (n) => Array.from({ length: n }, (_, i) => `iPerson${String(i).padStart(12, '0')}`);

test('a page with 120 names, one of them of nobody, that is drawn 20 times: three questions, and each address once', async () => {
  const [asked, all] = [[], [...people(119), 'iNobodyNobodyNobody']];
  globalThis.fetch = async (_, init) => { const { addresses } = JSON.parse(init.body); asked.push(addresses); return Response.json({ data: Object.fromEntries(addresses.filter((a) => !a.startsWith('iNobody')).map((a) => [a, `${a.slice(-3)}.names`])) }); };
  const mount = await loadForMount(null, { source: PAGE, stubs: { './AuthContext': 'export function useAuth() { return { user: globalThis.__user }; }' } });
  const m = mounted = mount({ user: { verusId: 'iMe' }, of: all });
  for (let i = 0; i < 20; i++) { m.rerender({ user: { verusId: 'iMe' }, of: all }); await later(15); }
  await later(100);
  assert.deepEqual(asked.map((one) => one.length), [50, 50, 20]);
  assert.deepEqual(asked.flat().sort(), [...all].sort());
  assert.ok(m.text().includes('117.names@') && m.text().includes('iNob...body'), m.text());
});

test('refused for too many questions, the page waits; somebody else who signs in starts anew', async () => {
  let asked = 0;
  globalThis.fetch = async () => { asked += 1; return new Response('{}', { status: 429, headers: { 'retry-after': '60' } }); };
  const mount = await loadForMount(null, { source: PAGE, stubs: { './AuthContext': 'export function useAuth() { return { user: globalThis.__user }; }' } });
  const of = ['iAnnAnnAnnAnnAnn'];
  const m = mounted = mount({ user: { verusId: 'iMe' }, of });
  for (let i = 0; i < 10; i++) { m.rerender({ user: { verusId: 'iMe' }, of }); await later(20); }
  assert.equal(asked, 1);
  assert.equal(m.text(), 'iAnn...nAnn');
  globalThis.fetch = async () => { asked += 1; return Response.json({ data: { iAnnAnnAnnAnnAnn: 'ann' } }); };
  m.rerender({ user: { verusId: 'iYou' }, of });
  await later(100);
  assert.deepEqual([asked, m.text()], [2, 'ann@']);
});
