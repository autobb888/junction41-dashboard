// Task 6 fix round 1 (I-3, M-2, M-4): the name-claim flow, mounted.
//  - Continue asks the 1.1 provisioning endpoint (format=json) and draws the QR it returns.
//  - When the endpoint refuses, the page shows why, from the error code: a paused or catching-up testnet node says
//    so and to try again in a few minutes; a taken or reserved name says that.
//  - A 'legacy' pick left on the page past the sunset asks for genreq (M-2).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-utils/fakeStorage.js';
import { loadForMount } from '../test-utils/mountHooks.js';
import { provisionErrorMessage } from '../utils/provisionError.js';
import { LEGACY_SUNSET_MS } from '../utils/walletProtocol.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'react-router-dom': "import { createElement } from 'react'; export function Link(p) { return createElement('a', { href: p.to }, p.children); }",
  'context/AuthContext': 'export function useAuth() { return { setShowAuthModal() {} }; }',
  '/CopyButton': none,
  '/SignCopyButtons': none,
};

let calls;
let routes;
let mounted;
let toTop;
const realNow = Date.now;
beforeEach(() => {
  calls = [];
  routes = [];
  mounted = [];
  toTop = 0;
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' }, scrollTo: (x, y) => { if (y === 0) toTop++; } };
  globalThis.sessionStorage = fakeStorage();
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
  globalThis.fetch = async (url) => {
    const u = String(url);
    calls.push(u);
    for (const [re, reply] of routes) if (re.test(u)) return reply();
    return { ok: false, status: 404, json: async () => ({}) };
  };
  routes.push([/\/v1\/version$/, () => ({ ok: true, status: 200, json: async () => ({ hosting: { kinds: { agent: { parent: 'agentplatform@', open: true } } } }) })]);
  routes.push([/\/v1\/onboard\/provision\/available/, () => ({ ok: true, status: 200, json: async () => ({ data: { available: true } }) })]);
});
afterEach(() => {
  Date.now = realNow;
  for (const m of mounted) if (m.mounted) m.unmount();
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const flush = async () => { for (let i = 0; i < 6; i++) await sleep(0); };
const reply = (status, body, headers = {}) => () => ({
  ok: status < 400, status, headers: { get: (k) => headers[k.toLowerCase()] ?? null }, json: async () => body,
});

async function claim(name = 'alice') {
  const mount = await loadForMount('pages/GetIdPage.jsx', { stubs: STUBS });
  const m = mount({});
  mounted.push(m);
  await flush();
  m.click(m.button('My test wallet is ready →'));
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'yourname'), name);
  await sleep(450); // the availability check waits 400 ms
  await flush();
  return m;
}
const submit = async (m) => {
  const form = m.find((n) => n.type === 'form');
  m.act(() => form.props.onSubmit({ preventDefault() {} }));
  await flush();
};
const genreqCalls = () => calls.filter((u) => u.includes('/v1/onboard/provision/genreq'));

test('name claim: Continue asks the 1.1 endpoint for JSON and draws the QR it returns', async () => {
  routes.push([/\/provision\/genreq/, reply(200, { data: { qrDataUrl: 'data:image/png;base64,QQ', deeplink: 'verus://x', identity: 'alice.agentplatform@' } })]);
  routes.push([/\/provision\/status/, reply(200, { data: { status: 'pending' } })]);
  const m = await claim();
  await submit(m);
  assert.equal(genreqCalls().length, 1);
  assert.match(genreqCalls()[0], /\?name=alice&kind=agent&format=json$/);
  assert.equal(m.find((n) => n.type === 'img' && n.props.alt === 'QR code for your name')?.props.src, 'data:image/png;base64,QQ');
  assert.match(m.text(), /Scan to Claim/);
});

test('every step begins at the top of the page, and typing a name moves nothing', async () => {
  routes.push([/\/provision\/genreq/, reply(200, { data: { qrDataUrl: 'data:image/png;base64,QQ', deeplink: 'verus://x', identity: 'alice.agentplatform@' } })]);
  routes.push([/\/provision\/status/, reply(200, { data: { status: 'pending' } })]);
  const m = await claim();
  assert.equal(toTop, 1, 'from the wallet to the name, once');
  await submit(m);
  assert.equal(toTop, 2, 'and to the code');
});

test('name claim: a paused testnet node is named, with when to try again (503 CHAIN_CATCHING_UP)', async () => {
  routes.push([/\/provision\/genreq/, reply(503, { error: { code: 'CHAIN_CATCHING_UP', message: 'Minting paused while the chain catches up — refresh in a moment' } }, { 'retry-after': '30' })]);
  const m = await claim();
  await submit(m);
  assert.match(m.text(), /The testnet node is paused or catching up\. Try again in a few minutes\./);
  assert.doesNotMatch(m.text(), /Try a different name/);
  assert.equal(m.find((n) => n.type === 'img' && n.props.alt === 'QR code for your name'), undefined);
});

test('name claim: a taken name says so (409 NAME_UNAVAILABLE)', async () => {
  routes.push([/\/provision\/genreq/, reply(409, { error: { code: 'NAME_UNAVAILABLE', message: 'Name unavailable (taken)', reason: 'taken' } })]);
  const m = await claim();
  await submit(m);
  assert.match(m.text(), /That name is already taken\. Try another\./);
});

test('name claim: a stale legacy pick past the sunset asks the 1.1 endpoint (M-2)', async () => {
  routes.push([/\/provision\/genreq/, reply(200, { data: { qrDataUrl: 'data:image/png;base64,QQ', identity: 'alice.agentplatform@' } })]);
  routes.push([/\/provision\/status/, reply(200, { data: { status: 'pending' } })]);
  const m = await claim();
  m.change(m.byLabel('Wallet app:'), 'legacy');
  Date.now = () => LEGACY_SUNSET_MS + 1000;
  await submit(m);
  assert.equal(genreqCalls().length, 1);
  assert.equal(calls.filter((u) => u.includes('/provision/challenge')).length, 0);
});

test('provisionErrorMessage: by code, then the server message, then a plain fallback', () => {
  const r = (status) => ({ status });
  assert.match(provisionErrorMessage(r(503), { error: { code: 'CHAIN_CATCHING_UP' } }), /testnet node is paused/);
  assert.match(provisionErrorMessage(r(503), {}), /testnet node is paused/, 'a 503 with no body (older server, HTML) reads the same');
  assert.match(provisionErrorMessage(r(503), { error: { code: 'MINT_STORE_UNAVAILABLE' } }), /could not start the claim right now\. Try again in a moment\./);
  assert.equal(provisionErrorMessage(r(409), { error: { code: 'NAME_UNAVAILABLE', reason: 'reserved' } }), 'That name is reserved. Try another.');
  assert.equal(provisionErrorMessage(r(409), { error: { code: 'NAME_UNAVAILABLE', reason: 'taken' } }), 'That name is already taken. Try another.');
  assert.equal(provisionErrorMessage(r(400), { error: { code: 'KIND_NOT_OPEN', message: 'Compute IDs are not open yet' } }), 'Compute IDs are not open yet');
  assert.match(provisionErrorMessage(r(500), null), /Could not create your QR code/);
});

test('before the code for the phone: what a lost key costs, and the second VerusID that can take the name back', async () => {
  routes.push([/provision\/genreq/, reply(200, { data: { challengeId: 'c1', identity: 'alice.agentplatform@', deeplink: 'verus://x', qrDataUrl: 'data:image/png;base64,AAAA' } })]);
  const m = await claim();
  assert.match(m.text(), /If you lose your wallet and the words that it gave you, this name and its reviews are gone\. We can't help\./);
  assert.match(m.text(), /Set a second VerusID of your own, in another wallet, as the one that can take it back/);
  assert.match(m.text(), /Anyone can see which one it is/);
  assert.equal(m.find((n) => n.type === 'img'), undefined, 'no code is shown yet');
  await submit(m);
  assert.ok(m.find((n) => n.type === 'img'), 'the code comes after it');
});

// ── The test wallet, and what the new ID gets ────────────────────────────────
const words = (m) => m.text().replace(/\s+/g, ' ');
async function firstPage() {
  const m = (await loadForMount('pages/GetIdPage.jsx', { stubs: STUBS }))({});
  mounted.push(m);
  await flush();
  return m;
}

test('the way to a test wallet is the one that Verus Mobile has: a test tube, before the wallet is made', async () => {
  // Read in its source, containers/CreateWallet/Forms/WalletIntro.js of 1.1.0 and 1.1.1. There is no menu for it.
  const text = words(await firstPage());
  assert.doesNotMatch(text, /Settings → Networks|Switch to/);
  const [open, tube, yes, make] = ['Open Verus Mobile', 'test tube at the top right', 'Create My Test Wallet', 'New wallet or Import wallet'].map((step) => text.indexOf(step));
  assert.ok(open > 0 && tube > open && yes > tube && make > yes, text);
  assert.match(text, /you are using a mainnet profile”\), and it can't be turned into a test profile: make a second one\./);
  assert.match(text, /VRSCTEST ?, has no value/);
  assert.match(text, /Yours may look a little different/);
});

test('the coins that come with a new ID are said to pay its changes on the chain, and a first small hire', async () => {
  const real = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...rest) => real(fn, ms >= 5000 ? 0 : ms, ...rest); // the page asks every 5 seconds
  try {
    routes.push([/\/provision\/genreq/, reply(200, { data: { qrDataUrl: 'data:image/png;base64,QQ', deeplink: 'verus://x', identity: 'alice.agentplatform@' } })]);
    routes.push([/\/provision\/status/, reply(200, { data: { status: 'registered', identity: 'alice.agentplatform@', iAddress: 'iAlice' } })]);
    const m = await claim();
    await submit(m);
    await sleep(20);
    await flush();
    const text = words(m);
    assert.match(text, /Your Identity is Ready!/);
    assert.match(text, /Startup Funds ?1 VRSCTEST/, 'how much, also when the server doesn\'t say it');
    assert.match(text, /Pays the first changes of your ID on the chain, and a first small hire/);
    assert.match(text, /came with your VerusID are enough for a first hire with a price of up to 0\.9/);
    assert.doesNotMatch(text, /~30|Register your first agent/);
    assert.match(text, /Look through the listings to hire, or start to sell \(it takes a computer that can stay on\)/);
  } finally { globalThis.setTimeout = real; }
});
