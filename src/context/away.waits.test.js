// Somebody comes back after more than an hour, presses something and scans, while Junction41's node is away: the real window, context and fetch together.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-utils/fakeStorage.js';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';

const MIA = { verusId: 'iMiaMiaMiaMiaMiaMiaMiaMiaMiaMiaMia1', identityName: 'mia' };
const ANN = { verusId: 'iAnnAnnAnnAnnAnnAnnAnnAnnAnnAnnAnn1', identityName: 'ann' };
const PAGE = `
  import { createElement } from 'react';
  import SignInWindow from './components/SignInWindow';
  import { ToastProvider } from './components/Toast';
  import { AuthProvider } from './context/AuthContext';
  import { watchFetch } from './utils/away';
  import { watchPresses } from './utils/lastPress';
  watchFetch(globalThis);
  watchPresses(globalThis.window);
  export default function Page() { return createElement(AuthProvider, null, createElement(ToastProvider, null, createElement(SignInWindow))); }`; // as App.jsx
const STUBS = { 'react-router-dom': 'export function useNavigate() { return () => {}; }' };
const WEBHOOK = { method: 'POST', credentials: 'include', body: '{"url":"https://x.example"}', headers: { 'Content-Type': 'application/json' } };

let clock, mounted, isFresh, scan, said, realFetch, does, codes, isBusy;
const say = (status, body) => { said.push(status); return new Response(JSON.stringify(body), { status }); };
beforeEach(() => {
  [mounted, isFresh, scan, said, realFetch, codes] = [null, false, { status: 'pending' }, [], globalThis.fetch, 0];
  globalThis.sessionStorage = fakeStorage();
  globalThis.localStorage = fakeStorage();
  globalThis.document = { addEventListener(what, fn) { if (what === 'visibilitychange') does.comesBack = fn; }, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } };
  [does, isBusy] = [{}, false];
  globalThis.window = { addEventListener(what, fn) { does[what] = fn; }, removeEventListener() {}, location: { origin: 'http://x', href: 'http://x/', host: 'x' } };
  globalThis.fetch = async (url, options = {}) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '').split('?')[0];
    const data = (of) => new Response(JSON.stringify({ data: of }));
    if (path === '/auth/session') return data({ authenticated: true, ...MIA });
    if (path === '/auth/consent/challenge') return data({ challengeId: `c${codes += 1}`, protocol: 'genreq', challengeHash: 'a'.repeat(64), requestSignature: 's', deeplink: 'x', expiresAt: '2099-01-01T00:00:00Z' });
    if (path === `/auth/consent/status/c${codes}`) { if (!scan) throw new TypeError('no network'); return data(scan.isUnknown ? undefined : scan); }
    if (path === `/auth/consent/confirm/c${codes}`) { if (isBusy) return new Response('{}', { status: 503 }); said.push('confirmed'); isFresh = true; return data({}); }
    if (path !== '/v1/me/webhooks') return new Response('{}', { status: 403 });
    assert.equal(options.body, WEBHOOK.body, 'as it was typed');
    return isFresh ? say(201, { data: { id: 'w1' } }) : say(403, { error: { code: 'SESSION_NOT_FRESH', message: 'You were away for a while. Scan once to go on.' } });
  };
  clock = installFakeTimers(Date.parse('2026-12-30T12:00:00Z'));
});
afterEach(() => { mounted?.unmount(); clock.restore(); globalThis.fetch = realFetch; });
/** What stands on the page, without the style of its notices. */
const text = () => mounted.text().replace(/ ?@keyframes.*$/, '');
const flush = async () => { for (let i = 0; i < 20; i += 1) await new Promise((r) => { setTimeout(r, 0); }); };
const polls = async (n) => { for (let i = 0; i < n; i += 1) { clock.advance(2000); await flush(); } };
/** Somebody presses a button that is called that; null: they typed a command. It asks for a webhook. */
async function pressed(name = null) {
  mounted = (await loadForMount(null, { source: PAGE, stubs: STUBS }))({});
  await flush();
  if (name) does.click({ isTrusted: true, target: { closest: () => ({ innerText: name, getAttribute: () => null }) } });
  const asked = globalThis.fetch('https://api.example/v1/me/webhooks', WEBHOOK).then(async (res) => [res.status, (await res.json()).error?.code]);
  await flush();
  assert.match(text(), /You were away for a while\. Scan once to go on\. ?Sign in as mia/);
  return { asked };
}

test('the answer of the phone waits for the node: the window stays and says so, and what was pressed is sent once, when the scan counts', async () => {
  const { asked } = await pressed('Add webhook');
  await polls(30); // a minute until they have found their phone
  scan = { status: 'pending', phoneAnswered: true };
  await polls(12 * 30); // twelve minutes: longer than a code stands
  scan = { isUnknown: true }; // once Junction41 says nothing of it
  await polls(1);
  scan = { status: 'pending', phoneAnswered: true };
  await polls(1);
  assert.match(text(), /After the scan this is done: “Add webhook”\./, 'they answered in time');
  assert.match(text(), /Your phone's answer is here\. Junction41 is still checking it\. Leave this page open: nothing is sent before that\./);
  assert.deepEqual(said, [403], 'nothing is sent before that');
  scan = { status: 'awaiting_confirm', ...MIA };
  await polls(4);
  assert.deepEqual(said, [403, 'confirmed', 201]);
  assert.deepEqual(await asked, [201, undefined]);
  assert.equal(text(), '', 'the window is closed');
});

test('it turns out that the answer didn\'t count: the window says why and still waits, and the right one lets them go on', async () => {
  const { asked } = await pressed();
  scan = { status: 'pending', phoneAnswered: true };
  await polls(3);
  scan = { status: 'pending', answerRefused: 'INVALID_SIGNATURE' };
  await polls(2);
  assert.doesNotMatch(text(), /still checking it/);
  assert.deepEqual(said, [403]);
  scan = { status: 'awaiting_confirm', ...MIA };
  await polls(4);
  assert.deepEqual(said, [403, 'confirmed', 201]);
  assert.deepEqual(await asked, [201, undefined]);
});

const LATE = "That was a while ago, so nothing was sent. Press it again if you still want it.";
const times = (what) => text().split(what).length - 1;

test('before the scan the window says what it does, by the name of the button, and "Don\'t do it" lets go of that and leaves the sign-in', async () => {
  const { asked } = await pressed('Add webhook');
  assert.match(text(), /After the scan this is done: “Add webhook”\. Don't do it /);
  mounted.click(mounted.button("Don't do it"));
  await flush();
  assert.deepEqual(await asked, [403, 'NOT_WANTED']);
  assert.doesNotMatch(text(), /After the scan|Don't do it/);
  assert.match(text(), /Scan once to go on/);
  scan = { status: 'awaiting_confirm', ...MIA };
  await polls(2);
  assert.deepEqual([said, text()], [[403, 'confirmed'], ''], 'signed in, and nothing else');
});

test('nothing was pressed that has a name: it says that much', async () => {
  await pressed();
  assert.match(text(), /After the scan, what you pressed is done\. Don't do it /);
});

test('two things wait: both are named, and once one has no name nobody is told half of it', async () => {
  await pressed('Add webhook');
  does.click({ isTrusted: true, target: { closest: () => ({ innerText: 'Delete', getAttribute: () => null }) } });
  for (let i = 0; i < 2; i += 1) globalThis.fetch('https://api.example/v1/me/webhooks', WEBHOOK);
  await flush();
  assert.match(text(), /After the scan this is done: “Add webhook” and “Delete”\./);
  does.keydown({ isTrusted: true });
  globalThis.fetch('https://api.example/v1/me/webhooks', WEBHOOK);
  await flush();
  assert.match(text(), /After the scan, what you pressed is done\./);
});

test('what is only read is no news: the window says nothing of it, and it comes after the scan, whenever that is', async () => {
  mounted = (await loadForMount(null, { source: PAGE, stubs: STUBS }))({});
  await flush();
  const was = globalThis.fetch;
  const read = was('https://api.example/v1/me/webhooks', { credentials: 'include', body: WEBHOOK.body }).then((res) => res.status);
  await flush();
  assert.match(text(), /Scan once to go on/);
  assert.doesNotMatch(text(), /After the scan|Don't do it/);
  await polls(120);
  scan = { status: 'awaiting_confirm', ...MIA };
  await polls(2);
  assert.deepEqual([await read, text()], [201, '']);
});

test('they come back after three minutes: the window says that the scan doesn\'t do it, nothing is sent, and the page says so once they are signed in', async () => {
  const { asked } = await pressed('Add webhook');
  await polls(89);
  assert.match(text(), /After the scan this is done: “Add webhook”/);
  await polls(1);
  assert.match(text(), /“Add webhook” was pressed a while ago, so the scan doesn't do it\. Press it again if you still want it\./);
  assert.doesNotMatch(text(), /After the scan|Don't do it/);
  await polls(60);
  scan = { status: 'awaiting_confirm', ...MIA };
  await polls(1);
  assert.deepEqual([await asked, said], [[403, 'PRESSED_LONG_AGO'], [403, 'confirmed']]);
  assert.equal(text(), LATE, 'the window is closed, and that stands on the page');
  assert.equal(times(LATE), 1);
});

test('somebody else\'s phone doesn\'t stop the time: the one who comes later sends nothing', async () => {
  const { asked } = await pressed('Add webhook');
  scan = { status: 'awaiting_confirm', ...ANN };
  await polls(1);
  scan = { status: 'pending' };
  await polls(120);
  scan = { status: 'awaiting_confirm', ...MIA };
  await polls(2);
  assert.deepEqual(await asked, [403, 'PRESSED_LONG_AGO']);
  assert.deepEqual(said, [403, 'confirmed']);
});

test('somebody else\'s phone, and then the page heard nothing for long: the time of that phone doesn\'t count for the next code', async () => {
  const { asked } = await pressed('Add webhook');
  scan = { status: 'awaiting_confirm', ...ANN };
  await polls(1);
  scan = null;
  await polls(120);
  scan = { status: 'awaiting_confirm', ...MIA };
  await polls(2);
  assert.deepEqual(await asked, [403, 'PRESSED_LONG_AGO']);
});

test('on a phone the page sleeps while they are in the wallet: it hears of the answer when they come back, and keeps that time', async () => {
  const { asked } = await pressed('Add webhook');
  scan = { status: 'pending', phoneAnswered: true };
  does.comesBack();
  await flush();
  scan = { isUnknown: true };
  does.comesBack();
  await flush();
  scan = null;
  await polls(120);
  scan = { status: 'awaiting_confirm', ...MIA };
  await polls(2);
  assert.deepEqual(await asked, [201, undefined]);
});

test('they scanned in time, and only the last step took long: it is done, and the window says so all the while', async () => {
  const { asked } = await pressed('Add webhook');
  isBusy = true;
  scan = { status: 'awaiting_confirm', ...MIA };
  await polls(120);
  assert.match(text(), /After the scan this is done: “Add webhook”/);
  isBusy = false;
  mounted.click(mounted.button('Continue as mia'));
  await flush();
  assert.deepEqual(await asked, [201, undefined]);
});
