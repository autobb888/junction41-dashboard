// Verus Desktop 1.3.0-3 reads only the older sign-in request, so its button asks for that one (backend: GET
// /auth/consent/challenge?protocol=legacy, until 15 Jan 2027). And the code says at which address it may be approved.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { LEGACY_SUNSET_MS } from '../utils/walletProtocol.js';

const link = (form) => `i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/${form}`;
const STUBS = {
  'context/AuthContext': 'export function useAuth() { return { login: async () => ({}), user: null }; }',
  'react-router-dom': 'export function useNavigate() { return () => {}; }',
};
const realNow = Date.now;
let asked, mounted, answer;
beforeEach(() => {
  asked = []; mounted = [];
  Date.now = () => LEGACY_SUNSET_MS - 86_400_000;
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/', host: 'x' } };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } };
  answer = (form) => [200, { data: { challengeId: `c-${form}`, protocol: form, challengeHash: 'a'.repeat(64), deeplink: link(form), qrDataUrl: 'data:image/png;base64,AAAA', expiresAt: '2099-01-01T00:00:00Z' } }];
  globalThis.fetch = async (url) => {
    const form = /challenge\?protocol=(\w+)/.exec(url)?.[1];
    if (!form) return new Response(JSON.stringify({ data: { status: 'pending' } }));
    asked.push(form);
    const [status, body] = answer(form);
    return new Response(JSON.stringify(body), { status });
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); Date.now = realNow; });
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };
async function modal() {
  const m = (await loadForMount('components/AuthModal.jsx', { stubs: STUBS }))({ isOpen: true, onClose() {}, onSuccess() {} });
  mounted.push(m);
  await flush();
  return m;
}
const links = (m) => { const found = []; m.find((n) => { if (n.type === 'a') found.push([m.textOf(n), n.props.href]); return false; }); return found; };

test('the button of Verus Desktop asks for the older request and opens that one', async () => {
  const m = await modal();
  assert.deepEqual(asked, ['genreq']);
  assert.equal(links(m).some(([text]) => /Desktop/.test(text)), false, 'the request for the phone is not offered to Desktop');
  m.click(m.button('Open in Verus Desktop'));
  await flush();
  assert.deepEqual(asked, ['genreq', 'legacy']);
  assert.equal(globalThis.window.location.href, link('legacy'));
  assert.deepEqual(links(m).find(([text]) => /Desktop/.test(text)), ['Open in Verus Desktop', link('legacy')], 'and it stays, to press again');
  assert.equal(m.byLabel('Wallet app').props.value, 'legacy', 'the page waits for the answer to this one');
});

test('if the older request is not given out, nothing is opened, and the command is what is left', async () => {
  answer = (form) => (form === 'legacy' ? [410, { error: { code: 'LEGACY_CONSENT_SUNSET' } }] : [200, { data: { challengeId: 'c', protocol: 'genreq', challengeHash: 'a'.repeat(64), deeplink: link('genreq'), expiresAt: '2099-01-01T00:00:00Z' } }]);
  const m = await modal();
  m.click(m.button('Open in Verus Desktop'));
  await flush();
  assert.equal(globalThis.window.location.href, 'http://x/');

  Date.now = () => LEGACY_SUNSET_MS;
  const later = await modal();
  assert.doesNotMatch(later.text(), /Open in Verus Desktop/);
  assert.match(later.text(), /With Verus Desktop, sign in with the command under/);
});

test('beside the code stands the address of the site as it was built, not the one in the address bar', async () => {
  const m = await modal();
  assert.match(m.text(), /Approve only if this page's address is junction41\.io ?\./);
});

test('a hire has no older request: the window offers no button for Verus Desktop, and points to the command', async () => {
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  // This server has no new order: the command is the older one.
  globalThis.fetch = async (url) => String(url).includes('/order') ? new Response('{}', { status: 404 }) : new Response(JSON.stringify({ data: { id: 's1', challengeId: 'h', deeplink: link('genreq'), isTestnet: true, status: 'pending', expiresAt: '2099-01-01T00:00:00Z' } }));
  const m = (await loadForMount('components/HireModal.jsx', { stubs: {
    'context/AuthContext': "export function useAuth() { return { user: { identityName: 'me', verusId: 'iMe' } }; }", './Toast': 'export function useToast() { return () => {}; }',
    'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }",
    './AuthenticityCard': 'export default function A() { return null; }', './AuthenticityRulesLine': 'export default function A() { return null; }',
  } }))({ service: { id: 's1', name: 'Svc', price: 5, currency: 'VRSCTEST', verusId: 'iSeller' }, agent: { name: 'a' }, onClose() {}, onSuccess() {} });
  mounted.push(m);
  await flush();
  assert.match(m.text(), /With Verus Desktop, use the command under Advanced \(CLI\)/);
  m.change(m.byLabel('hire-description'), 'Write a haiku');
  m.click(m.button('Continue with Verus Wallet'));
  await flush();
  assert.ok(m.find((n) => n.props?.['data-qr'] === link('genreq')), 'the code is there');
  assert.doesNotMatch(m.text(), /Open in Verus Desktop/);
  m.click(m.button(/^the command$/));
  await flush();
  assert.match(m.text(), /signmessage/);
});
