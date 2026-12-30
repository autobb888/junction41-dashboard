// Somebody comes back after more than an hour, presses something and scans, while Junction41's node is away: the real window, context and fetch together.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-utils/fakeStorage.js';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';

const MIA = { verusId: 'iMiaMiaMiaMiaMiaMiaMiaMiaMiaMiaMia1', identityName: 'mia' };
const PAGE = `
  import { createElement } from 'react';
  import AuthModal from './components/AuthModal';
  import { AuthProvider, useAuth } from './context/AuthContext';
  import { watchFetch } from './utils/away';
  watchFetch(globalThis);
  function Site() {
    const { showAuthModal, setShowAuthModal, signInWhy, only, signedInAgain, refreshUser } = useAuth();
    const close = () => setShowAuthModal(false);
    return createElement(AuthModal, { isOpen: showAuthModal, why: signInWhy, only, onClose: close, onSuccess: () => { signedInAgain(); close(); refreshUser(); } }); // as App.jsx
  }
  export default function Page() { return createElement(AuthProvider, null, createElement(Site)); }`;
const STUBS = { 'react-router-dom': 'export function useNavigate() { return () => {}; }' };
const WEBHOOK = { method: 'POST', credentials: 'include', body: '{"url":"https://x.example"}', headers: { 'Content-Type': 'application/json' } };

let clock, mounted, isFresh, scan, said, realFetch;
const say = (status, body) => { said.push(status); return new Response(JSON.stringify(body), { status }); };
beforeEach(() => {
  [mounted, isFresh, scan, said, realFetch] = [null, false, { status: 'pending' }, [], globalThis.fetch];
  globalThis.sessionStorage = fakeStorage();
  globalThis.localStorage = fakeStorage();
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } };
  globalThis.window = { addEventListener() {}, removeEventListener() {}, location: { origin: 'http://x', href: 'http://x/', host: 'x' } };
  globalThis.fetch = async (url, options = {}) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '').split('?')[0];
    const data = (of) => new Response(JSON.stringify({ data: of }));
    if (path === '/auth/session') return data({ authenticated: true, ...MIA });
    if (path === '/auth/consent/challenge') return data({ challengeId: 'c1', protocol: 'genreq', challengeHash: 'a'.repeat(64), requestSignature: 's', deeplink: 'x', expiresAt: '2099-01-01T00:00:00Z' });
    if (path === '/auth/consent/status/c1') return data(scan);
    if (path === '/auth/consent/confirm/c1') { said.push('confirmed'); isFresh = true; return data({}); }
    if (path !== '/v1/me/webhooks') return new Response('{}', { status: 403 });
    assert.equal(options.body, WEBHOOK.body, 'as it was typed');
    return isFresh ? say(201, { data: { id: 'w1' } }) : say(403, { error: { code: 'SESSION_NOT_FRESH', message: 'You were away for a while. Scan once to go on.' } });
  };
  clock = installFakeTimers(Date.parse('2026-12-30T12:00:00Z'));
});
afterEach(() => { mounted?.unmount(); clock.restore(); globalThis.fetch = realFetch; });
const flush = async () => { for (let i = 0; i < 20; i += 1) await new Promise((r) => { setTimeout(r, 0); }); };
const polls = async (n) => { for (let i = 0; i < n; i += 1) { clock.advance(2000); await flush(); } };
async function pressed() {
  mounted = (await loadForMount(null, { source: PAGE, stubs: STUBS }))({});
  await flush();
  const asked = globalThis.fetch('https://api.example/v1/me/webhooks', WEBHOOK);
  await flush();
  assert.match(mounted.text(), /You were away for a while\. Scan once to go on\. ?Sign in as mia/);
  return asked;
}

test('the answer of the phone waits for the node: the window stays and says so, and what was pressed is sent once, when the scan counts', async () => {
  const asked = pressed();
  await flush();
  const what = await Promise.race([asked.then(() => 'answered'), polls(1).then(() => 'waits')]);
  assert.equal(what, 'waits');
  scan = { status: 'pending', phoneAnswered: true };
  await polls(12 * 30); // twelve minutes: longer than a code stands
  assert.match(mounted.text(), /Your phone's answer is here\. Junction41 is still checking it\. Leave this page open: nothing is sent before that\./);
  assert.deepEqual(said, [403], 'nothing is sent before that');
  scan = { status: 'awaiting_confirm', ...MIA };
  await polls(4);
  assert.deepEqual(said, [403, 'confirmed', 201]);
  const res = await asked;
  assert.deepEqual([res.status, (await res.json()).data.id], [201, 'w1']);
  assert.equal(mounted.text(), '', 'the window is closed');
});

test('it turns out that the answer didn\'t count: the window says why and still waits, and the right one lets them go on', async () => {
  const asked = pressed();
  await flush();
  scan = { status: 'pending', phoneAnswered: true };
  await polls(3);
  scan = { status: 'pending', answerRefused: 'INVALID_SIGNATURE' };
  await polls(2);
  assert.doesNotMatch(mounted.text(), /still checking it/);
  assert.deepEqual(said, [403]);
  scan = { status: 'awaiting_confirm', ...MIA };
  await polls(4);
  assert.deepEqual(said, [403, 'confirmed', 201]);
  assert.equal((await asked).status, 201);
});
