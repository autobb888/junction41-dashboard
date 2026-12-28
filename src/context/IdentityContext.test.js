// The server looks up names only for somebody who is signed in. Signed out nothing is asked, and the shortened address stands there.
import { test } from 'node:test';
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
