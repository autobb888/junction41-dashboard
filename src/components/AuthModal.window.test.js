// The sign-in window: never larger than the screen, it takes the focus and gives it back, and it says why it opened.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { WHY_SIGN_IN } from '../utils/whySignIn.js';

const PAGE = `
  import { createElement, useState } from 'react';
  import { AuthProvider, useAuth } from './context/AuthContext';
  import AuthModal from './components/AuthModal';
  function Page() {
    const { requireAuth, showAuthModal, setShowAuthModal, signInWhy } = useAuth();
    const [n, setN] = useState(0);
    return createElement('div', null,
      createElement('button', { onClick: () => requireAuth(${JSON.stringify(WHY_SIGN_IN.hire)}) }, 'Hire'),
      createElement('button', { onClick: requireAuth }, 'Top bar'),
      createElement('button', { onClick: () => setShowAuthModal(true) }, 'A page of your own'),
      createElement('button', { onClick: () => setN(n + 1) }, 'draw again'),
      createElement(AuthModal, { isOpen: showAuthModal, why: signInWhy, onClose: () => setShowAuthModal(false), onSuccess() {} }));
  }
  export default function Site() { return createElement(AuthProvider, null, createElement(Page)); }`;
const STUBS = { 'react-router-dom': 'export function useNavigate() { return (to) => { globalThis.__went = to; }; }' };

let m, keys;
beforeEach(async () => {
  keys = [];
  globalThis.__went = null;
  globalThis.localStorage = globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/', host: 'x' }, addEventListener() {}, removeEventListener() {} };
  globalThis.document = {
    addEventListener: (type, fn) => { if (type === 'keydown') keys.push(fn); }, removeEventListener: (type, fn) => { keys = keys.filter((k) => k !== fn); },
    visibilityState: 'visible', body: { style: {} },
  };
  globalThis.fetch = async (url) => new Response(JSON.stringify(/challenge\?/.test(url)
    ? { data: { challengeId: 'c', protocol: 'genreq', challengeHash: 'a'.repeat(64), deeplink: 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/genreq', qrDataUrl: 'data:image/png;base64,AAAA', expiresAt: '2099-01-01T00:00:00Z' } }
    : { data: { authenticated: false } }));
  m = (await loadForMount(null, { source: PAGE, stubs: STUBS }))({}, { focus: true });
  await flush();
});
afterEach(() => { if (m.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };
const dialog = () => m.find((n) => n.props.role === 'dialog');
const inDialog = () => m.textOf(dialog()).replace(/\s+/g, ' ');
async function open(by) { m.focusOn(m.button(by)); m.click(m.button(by)); await flush(); }

test('it takes the focus, holds the page behind it still, and gives the focus back when Escape closes it', async () => {
  await open('Hire');
  assert.equal(m.focused(), dialog());
  assert.equal(globalThis.document.body.style.overflow, 'hidden');
  m.click(m.button('draw again'));
  assert.equal(m.focused(), dialog(), 'and keeps it while it is drawn again');
  m.act(() => keys.at(-1)({ key: 'Escape' }));
  assert.equal(dialog(), undefined);
  assert.equal(m.textOf(m.focused()), 'Hire');
  assert.equal(globalThis.document.body.style.overflow, '');
});

test('after a session that ran out with something unsent it says how much waits here, and it can be deleted', async () => {
  const page = PAGE.replace("import { AuthProvider, useAuth } from './context/AuthContext';", 'const AuthProvider = ({ children }) => children; const useAuth = () => globalThis.__auth;');
  const says = async (leftHere) => {
    let gone = 0;
    globalThis.__auth = { login() {}, requireAuth() {}, setShowAuthModal() {}, showAuthModal: true, signInWhy: '', leftHere, forgetHere: () => { gone += 1; } };
    m.unmount();
    m = (await loadForMount(null, { source: page, stubs: { ...STUBS, 'context/AuthContext': 'export const useAuth = () => globalThis.__auth;' } }))({}, { focus: true });
    await flush();
    const button = m.hosts().find((n) => n.type === 'button' && /Delete/.test(m.textOf(n)));
    if (button) m.click(button);
    return [inDialog(), gone];
  };
  const [one, gone] = await says({ unsent: 1 });
  assert.match(one, /1 message in this browser isn't sent yet\. Whoever wrote it can sign in and send it\. .*Delete it and the key of these hires/);
  assert.equal(gone, 1);
  assert.match((await says({ unsent: 3 }))[0], /3 messages in this browser aren't sent yet\. Whoever wrote them can sign in and send them\. .*Delete them and the key of these hires/);
  assert.match((await says({ unsent: 0, isOrder: true }))[0], /An order in this browser isn't sent yet\. Whoever wrote it can sign in and go on\. .*Delete it and the key of these hires/);
  assert.match((await says({ unsent: 1, isOrder: true }))[0], /1 message and an order in this browser aren't sent yet\. Whoever wrote them can sign in and go on\. .*Delete them and the key of these hires/);
  assert.match((await says({ isStuck: true }))[0], /This browser couldn't delete the key of your hires\. Delete the data of this website in its settings\./);
  assert.doesNotMatch((await says(null))[0], /isn't sent|couldn't delete|Delete/);
});

test('it is no higher than the screen and scrolls by itself, with Close in reach', async () => {
  await open('Top bar');
  assert.match(dialog().props.className, /\bmax-h-full\b.*\boverflow-y-auto\b/);
  assert.match(m.hosts().find((n) => m.hosts(n).includes(dialog()) && /\bfixed inset-0\b/.test(n.props.className ?? '')).props.className, /\bp-2\b/);
  const top = m.hosts(dialog()).find((n) => /\bsticky top-0\b/.test(n.props.className ?? ''));
  assert.ok(m.hosts(top).includes(m.byLabel('Close')));
});

test('opened by Hire it says why first; opened by the top bar or by a page of your own it says nothing of the kind', async () => {
  await open('Hire');
  assert.match(inDialog(), /^⚡ Sign In .{0,40}To hire, sign in with your VerusID\. Your order is signed with it\./);
  m.act(() => keys.at(-1)({ key: 'Escape' }));
  for (const other of ['A page of your own', 'Top bar']) {
    await open(other);
    assert.doesNotMatch(inDialog(), /To hire/, other);
    m.act(() => keys.at(-1)({ key: 'Escape' }));
  }
});

test('"Get a free VerusID" is a button, stands above the ways to sign in, and leads there', async () => {
  await open('Hire');
  assert.match(inDialog(), /Get a free VerusID.*Verus Wallet/);
  const button = m.button('Get a free VerusID');
  assert.match(button.props.className, /\bbtn-secondary\b/);
  m.click(button);
  assert.equal(globalThis.__went, '/get-id');
  assert.equal(dialog(), undefined);
});

test('the switch in the wallet that only a hire needs is folded away here', async () => {
  await open('Top bar');
  const fold = m.find((n) => n.type === 'details');
  assert.ok(!fold.props.open);
  assert.match(m.textOf(m.hosts(fold).find((n) => n.type === 'summary')), /^One setting in the wallet, for later$/);
  assert.match(m.textOf(fold), /Enable experimental deeplinks/);
});
