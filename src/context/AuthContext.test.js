// Who is signed in. Everything open in the swam manager hangs on this, so only an answer from the server signs you out.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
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

let session, clock, mounted;
beforeEach(() => {
  session = SIGNED_IN; mounted = null;
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.document = { visibilityState: 'visible' };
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
