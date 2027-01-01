// Follow-up Task 12: "Request access" with Verus Mobile on the API access page (audit B22), and the jailbox note that a
// jailbox needs a computer, by design (audit B24). Mounted the way a user drives each screen, reading what it sends:
//  - the phone code is drawn only on "Show phone code", only for a seller and a real public key from the program;
//  - the challenge carries the seller and the public key only (the server makes the nonce and the bytes);
//  - an edit to the seller or the key takes a drawn code down; both are locked while the confirm runs;
//  - once granted, the page shows the envelope, the nonce and how the program opens it, and refreshes the grants;
//  - a seller whose dispatcher can't check a phone signature reads as such, with the SDK path beside it;
//  - the jailbox panel says it needs a computer wherever the CLI steps are.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadForMount } from '../test-utils/mountHooks.js';
import { actionPhoneOutcome, actionRefusedMessage, ACTION_PHONE_ACTIONS } from '../utils/actionPhone.js';

const DEEPLINK = 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc';
const KEY = `03${'0f'.repeat(32)}`;
const KEY2 = `02${'1e'.repeat(32)}`;
const SELLER = 'iKtoihpBbpnHp6kZdwPtSbX4ETJUaKRG1z';
const QR_STUB = "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value, title: p.title, size: p.size }); }";
const STUBS = {
  'react-qr-code': QR_STUB,
  'context/AuthContext': "export function useAuth() { return { user: { identityName: 'buyer', verusId: 'iBfPu8MpFUCwtxPrQHvkLWGbfE6eQaMKdg' }, requireAuth() {} }; }",
  '../components/Toast': 'export function useToast() { return (m) => globalThis.__toasts.push(m); }',
  'react-router-dom': `
    import { createElement } from 'react';
    export function Link(p) { return createElement('a', { href: p.to }, p.children); }`,
  'socket.io-client': 'export function io() { return { on() {}, emit() {}, disconnect() {} }; }',
  'lucide-react': ['Cpu', 'Trash2', 'ExternalLink', 'Activity', 'Clock', 'ChevronDown', 'ChevronRight', 'Terminal', 'Copy', 'Check', 'Shield', 'Eye', 'XCircle', 'Lock', 'LockOpen', 'AlertTriangle', 'BookOpen']
    .map((n) => `export function ${n}() { return null; }`).join('\n'),
};

let calls;
let routes;
let docListeners;
let mounted;
const toasts = [];
const fireDoc = (type) => { for (const [t, fn] of docListeners) if (t === type) fn({}); };
beforeEach(() => {
  calls = [];
  routes = [];
  docListeners = [];
  mounted = [];
  toasts.length = 0;
  globalThis.__toasts = toasts;
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/', search: '' } };
  globalThis.document = {
    addEventListener(t, fn) { docListeners.push([t, fn]); },
    removeEventListener(t, fn) { docListeners = docListeners.filter(([a, b]) => a !== t || b !== fn); },
    visibilityState: 'visible',
    body: { style: {} },
  };
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ url: u, method: init.method || 'GET', body });
    for (const [match, reply] of routes) if (match.test(u)) return reply(u, body);
    return res(404, {});
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const flush = async () => { for (let i = 0; i < 8; i++) await sleep(0); };
const res = (status, body) => { const r = { ok: status < 400, status, headers: { get: () => null }, json: async () => body, clone: () => r }; return r; };
const ok = (data) => () => res(200, { data });
const fail = (status, code, message = 'm') => () => res(status, { error: { code, message } });
const challenges = () => calls.filter((c) => c.url.endsWith('/v1/action-consent/challenge'));
const confirms = () => calls.filter((c) => c.url.includes('/v1/action-consent/confirm/'));
const qrOf = (m) => m.find((n) => n.type === 'svg' && n.props['data-qr']);
const byTestId = (m, id) => m.find((n) => n.props && n.props['data-testid'] === id);
const challengeReply = (over = {}) => ok({
  challengeId: 'c1', deeplink: DEEPLINK, message: `J41-ACCESS-REQUEST|Buyer:iBuyer|Seller:${SELLER}|EphPub:${KEY}|Nonce:${'a'.repeat(32)}|Ts:1`,
  lines: [`Request API access on Junction41 from Seventy B (${SELLER})`], ...over,
});
const SIGNER = 'RBgxQwD7mMLCfciTN68RjBQHsH68vcnUKb';
const configRoute = (data = { isTestnet: true, platformSigner: SIGNER }) => [/\/v1\/config$/, ok(data)];
const ENVELOPE = { ciphertext: 'Y2lwaGVy', iv: 'aa', authTag: 'bb', dispatcherEphPub: '03dd', dispatcherSignature: 'c2ln', expiresAt: '2027-01-10T00:00:00.000Z', timestamp: 2 };

async function mount(path, props) {
  const make = await loadForMount(path, { stubs: STUBS });
  const m = make(props);
  mounted.push(m);
  await flush();
  return m;
}

async function requestPanel(props = {}, { config = configRoute() } = {}) {
  if (config && !routes.some(([m]) => String(m) === String(config[0]))) routes.push(config);
  const granted = [];
  const m = await mount('components/ApiAccessRequest.jsx', { onGranted() { granted.push(1); }, ...props });
  return { m, granted };
}
const fill = async (m, seller, key) => {
  m.change(m.byLabel('api-access-seller'), seller);
  m.change(m.byLabel('api-access-key'), key);
  await flush();
};

test('B22: the request shows the key step, the phone panel and the SDK path; no code before "Show phone code"', async () => {
  const { m } = await requestPanel();
  assert.match(m.text(), /Make a one-time key pair where the API will be called/);
  assert.match(byTestId(m, 'api-access-key-snippet').props.children, /generateEphemeralKeypair\(\)/);
  assert.match(byTestId(m, 'api-access-sdk-snippet').props.children, /buildAccessRequest\(wif, seller, eph\.publicKey/);
  assert.match(m.text(), /Request API access with Verus Mobile/);
  assert.match(m.text(), /The seller's dispatcher checks your phone signature itself/);
  assert.equal(m.button('Show phone code').props.disabled, true, 'no seller and key yet');
  await fill(m, SELLER, 'not-a-key');
  assert.equal(m.button('Show phone code').props.disabled, true, 'not a public key');
  assert.match(m.text(), /That is not a public key from step 1/);
  assert.equal(m.byLabel('api-access-key').props['aria-invalid'], true);
  await fill(m, SELLER, ` ${KEY} `);
  assert.equal(m.button('Show phone code').props.disabled, false);
  assert.match(m.text(), /Key 030f0f0f0f…0f0f0f0f: the phone shows the same\./);
  assert.equal(challenges().length, 0);
});

test('I-1: both snippets pin the platform signer from /v1/config before the SDK reads identity keys; the SDK one needs no login', async () => {
  const { m } = await requestPanel({ initialSeller: SELLER });
  const sdk = byTestId(m, 'api-access-sdk-snippet').props.children;
  assert.match(sdk, new RegExp(`process\\.env\\.J41_PLATFORM_SIGNER \\|\\|= '${SIGNER}';`));
  assert.ok(sdk.indexOf('J41_PLATFORM_SIGNER') < sdk.indexOf('openAccessEnvelope('), 'pinned before the open');
  assert.doesNotMatch(sdk, /authenticate\(/, 'the access route takes the signed request; no session');
  assert.doesNotMatch(sdk, /new J41Client\(\{[^}]*wif/, 'the key is not handed to the client');
  assert.match(sdk, /network: 'verustest'/, 'the network /v1/config names');
  assert.match(sdk, new RegExp(`const seller = '${SELLER}';`));
  assert.match(sdk, /console\.log\(grant\.endpointUrl, grant\.apiKey\)/);
  routes.push([/action-consent\/challenge$/, challengeReply({ challengeId: 'c8' })]);
  routes.push([/action-consent\/status\/c8$/, ok({ status: 'awaiting_confirm' })]);
  routes.push([/action-consent\/confirm\/c8$/, ok({ action: 'api_access', subjectId: SELLER, updated: true, result: { envelope: ENVELOPE, nonce: 'n'.repeat(32), grantId: 'g8', sellerId: SELLER } })]);
  await fill(m, SELLER, KEY);
  m.click(m.button('Show phone code'));
  await flush();
  const open = byTestId(m, 'api-access-open').props.children;
  assert.match(open, new RegExp(`process\\.env\\.J41_PLATFORM_SIGNER \\|\\|= '${SIGNER}';`));
  assert.ok(open.indexOf('J41_PLATFORM_SIGNER') < open.indexOf('openAccessEnvelope('));
  assert.match(open, /network: 'verustest'/);
});

test('I-1: a deployment that publishes no platform signer: the snippets stop with a clear error instead of failing in the SDK', async () => {
  const { m } = await requestPanel({}, { config: configRoute({ isTestnet: false, platformSigner: null }) });
  const sdk = byTestId(m, 'api-access-sdk-snippet').props.children;
  assert.match(sdk, /if \(!process\.env\.J41_PLATFORM_SIGNER\) throw new Error\('Set J41_PLATFORM_SIGNER to platformSigner from https:\/\/api\.junction41\.io\/v1\/config'\);/);
  assert.match(sdk, /network: 'verus'/);
});

test('B22: the code carries the seller and the public key only; an edit takes it down; the next one carries the new key', async () => {
  let n = 0;
  routes.push([/action-consent\/challenge$/, () => { n++; return challengeReply({ challengeId: `c${n}`, deeplink: `${DEEPLINK}${n}` })(); }]);
  routes.push([/action-consent\/status\//, ok({ status: 'pending' })]);
  const { m } = await requestPanel({ initialSeller: 'seller@' });
  assert.equal(m.byLabel('api-access-seller').props.value, 'seller@', 'prefilled from ?seller=');
  await fill(m, ' seller@ ', KEY);
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(challenges()[0].body, { action: 'api_access', sellerId: 'seller@', ephemeralPubKey: KEY }, 'no nonce, no message: the server makes them');
  assert.equal(qrOf(m)?.props['data-qr'], `${DEEPLINK}1`);
  m.change(m.byLabel('api-access-key'), KEY2);
  await flush();
  assert.equal(qrOf(m), undefined, 'a new key takes the code down');
  assert.match(m.text(), /You changed what is signed after the code was drawn/);
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(challenges()[1].body.ephemeralPubKey, KEY2);
});

test('B22: once the phone signs the page confirms with the inputs locked, then shows the envelope, the nonce and the open step', async () => {
  let release;
  let status = 'pending';
  routes.push([/action-consent\/challenge$/, challengeReply({ challengeId: 'c9' })]);
  routes.push([/action-consent\/status\/c9$/, () => ok({ status })()]);
  routes.push([/action-consent\/confirm\/c9$/, () => new Promise((r) => {
    release = () => r(ok({ action: 'api_access', subjectId: SELLER, updated: true, result: { envelope: ENVELOPE, nonce: 'n'.repeat(32), grantId: 'g1', sellerId: SELLER } })());
  })]);
  const { m, granted } = await requestPanel();
  await fill(m, SELLER, KEY);
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(confirms().length, 0, 'nothing is confirmed before the phone signs');
  status = 'awaiting_confirm';
  fireDoc('visibilitychange');
  await flush();
  assert.equal(confirms().length, 1);
  assert.equal(m.byLabel('api-access-seller').props.disabled, true, 'the seller is locked while confirming');
  assert.equal(m.byLabel('api-access-key').props.disabled, true, 'the key is locked while confirming');
  release();
  await flush();
  assert.equal(granted.length, 1, 'the grants list refreshes');
  assert.match(m.text(), /Access granted\. The API key is inside this envelope, which only your program with the key 030f0f0f0f…0f0f0f0f can open\./);
  assert.deepEqual(JSON.parse(byTestId(m, 'api-access-envelope').props.children), ENVELOPE, 'the envelope as the dispatcher sent it');
  const open = byTestId(m, 'api-access-open').props.children;
  assert.match(open, new RegExp(`openAccessEnvelope\\(envelope, Buffer\\.from\\(privateKey, 'hex'\\), '${'n'.repeat(32)}'`));
  assert.match(open, new RegExp(`sellerVerusId: '${SELLER}'`));
  assert.equal(calls.filter((c) => /\/v1\/proxy\/access/.test(c.url)).length, 0, 'the SDK route is not used');
  m.click(m.button('Request another'));
  await flush();
  assert.equal(m.byLabel('api-access-key').props.value, '', 'a new request needs a new key');
});

test('B22: a confirm that finished elsewhere without the envelope says that grant cannot be used and to request again (m3)', async () => {
  routes.push([/action-consent\/challenge$/, challengeReply({ challengeId: 'c5' })]);
  routes.push([/action-consent\/status\/c5$/, ok({ status: 'completed' })]);
  routes.push([/action-consent\/confirm\/c5$/, ok({ action: 'api_access', subjectId: SELLER, updated: false })]);
  const { m } = await requestPanel();
  await fill(m, SELLER, KEY);
  m.click(m.button('Show phone code'));
  await flush();
  assert.ok(byTestId(m, 'api-access-no-envelope'));
  assert.match(m.text(), /did not get the envelope back, and only that envelope holds the key, so that grant can't be used\. Request again with a new key pair\./);
  assert.doesNotMatch(m.text(), /Revoke that grant/, 'no revoke advice: a revoke today reaches every key you hold with this seller');
});

test('B22: a seller whose dispatcher cannot check a phone signature is told before signing, with the SDK path', async () => {
  routes.push([/action-consent\/challenge$/, fail(409, 'PHONE_ACCESS_UNSUPPORTED')]);
  const { m } = await requestPanel();
  await fill(m, SELLER, KEY);
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(qrOf(m), undefined);
  assert.match(m.text(), /This seller's dispatcher can't check a Verus Mobile signature yet\. Request access with the SDK or CLI instead \(below\)\./);
  assert.ok(byTestId(m, 'api-access-sdk-snippet'));
});

test('B22: the dispatcher refusing at confirm reads as such; nothing granted', async () => {
  routes.push([/action-consent\/challenge$/, challengeReply({ challengeId: 'c7' })]);
  routes.push([/action-consent\/status\/c7$/, ok({ status: 'refused', code: 'DISPATCHER_REJECTED' })]);
  const { m, granted } = await requestPanel();
  await fill(m, SELLER, KEY);
  m.click(m.button('Show phone code'));
  await flush();
  assert.match(m.text(), /The seller's dispatcher refused the request\. Nothing was granted\./);
  assert.equal(granted.length, 0);
});

test('I-2: the dispatcher rate-limiting at confirm takes the code down, says to wait and draw a new one; no same-code retry', async () => {
  routes.push([/action-consent\/challenge$/, challengeReply({ challengeId: 'c6' })]);
  routes.push([/action-consent\/status\/c6$/, ok({ status: 'awaiting_confirm' })]);
  routes.push([/action-consent\/confirm\/c6$/, fail(409, 'DISPATCHER_RATE_LIMITED')]);
  const { m, granted } = await requestPanel();
  await fill(m, SELLER, KEY);
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(confirms().length, 1);
  assert.equal(qrOf(m), undefined, 'the code is down');
  assert.match(m.text(), /The seller's dispatcher is limiting requests right now, so this request was refused and nothing was granted\. Wait a minute, then show a new phone code\./);
  assert.equal(granted.length, 0);
  await flush();
  assert.equal(confirms().length, 1, 'the same code is not confirmed again');
});

test('B22: the API access page mounts the request above the grants, prefilled from ?seller=, and keeps it after a grant', async () => {
  globalThis.window.location.search = `?seller=${SELLER}`;
  routes.push([/\/v1\/me\/api-access$/, ok([])]);
  routes.push([/\/v1\/me\/usage$/, ok([])]);
  const m = await mount('pages/ApiAccessPage.jsx', {});
  assert.ok(byTestId(m, 'api-access-sdk-snippet').props.children.includes("'iBfPu8MpFUCwtxPrQHvkLWGbfE6eQaMKdg');"), 'the sample asks as whoever is signed in');
  assert.ok(byTestId(m, 'api-access-request'), 'the request section');
  assert.equal(m.byLabel('api-access-seller').props.value, SELLER);
  assert.match(m.text(), /request access above \(Verus Mobile\) or with the SDK/);
  const src = fs.readFileSync('src/pages/ApiAccessPage.jsx', 'utf8');
  assert.match(src, /onGranted=\{\(\) => fetchAll\(\{ quiet: true \}\)\}/, 'a grant refreshes the lists without the skeleton that would unmount the answer');
});

test('the calls to a model go straight to the seller: the page says that Junction41 has no list of them, and shows an older one as what it is', async () => {
  const grant = { id: 'g1', sellerVerusId: SELLER, sellerName: 'a model@', exchangedAt: '2026-12-01T00:00:00Z', expiresAt: null };
  const says = async (usage) => {
    routes.length = 0;
    routes.push([/\/v1\/me\/api-access$/, ok([grant])], [/\/v1\/me\/usage$/, ok(usage)]);
    const m = await mount('pages/ApiAccessPage.jsx', {});
    m.click(m.button(/a model@/));
    return m.text().replace(/\s+/g, ' ');
  };
  const now = await says([]);
  assert.match(now, /Your calls go straight to the seller, who sees your internet address\. Their program counts the calls\. Junction41 sees that you asked for access, and gets from that program how much was used\./);
  assert.match(now, /Junction41 has no list of your calls\. The seller's program counts them\./);
  assert.doesNotMatch(now, /shadow log|proxied|spent|tokens used|— ?0|tokens through/i);
  const before = await says([{ id: 'session-1', sellerVerusId: SELLER, startedAt: '2026-12-02T00:00:00Z', lastActivityAt: '2026-12-02T01:00:00Z', totalInputTokens: 1000, totalOutputTokens: 200, totalCostVrsc: 0.5, status: 'closed' }]);
  assert.match(before, /These calls went through Junction41, before calls went straight to the seller\./);
  assert.match(before, /1,200 tok ?0\.500000 spent/);
  assert.match(before, /Tokens through Junction41, before/);
});

test('B22 rules: api_access is a rail action; its refusals have their own words; nothing builds the bytes', () => {
  assert.ok(ACTION_PHONE_ACTIONS.includes('api_access'));
  assert.match(actionPhoneOutcome(409, { error: { code: 'PHONE_ACCESS_UNSUPPORTED' } }, 'api_access').message, /can't check a Verus Mobile signature yet/);
  assert.match(actionRefusedMessage('PAYMENT_REQUIRED', 'api_access'), /The seller asks for payment before it grants access/);
  assert.match(actionRefusedMessage('PAYMENT_REQUIRED', 'job_deliver'), /not paid in full/, 'other actions keep their words');
  assert.equal(actionPhoneOutcome(503, {}, 'api_access').kind, 'retry');
  // I-2 / DP1: rate-limited is a refusal of this code, never a same-code retry (even from a backend that sends 429).
  const rl = actionPhoneOutcome(429, { error: { code: 'DISPATCHER_RATE_LIMITED' } }, 'api_access');
  assert.equal(rl.kind, 'closed');
  assert.equal(rl.message, "The seller's dispatcher is limiting requests right now, so this request was refused and nothing was granted. Wait a minute, then show a new phone code.");
  assert.equal(actionRefusedMessage('DISPATCHER_RATE_LIMITED', 'api_access'), rl.message);
  // m7: a dispatcher that fails the phone check points to the SDK, not to another phone code.
  assert.equal(actionRefusedMessage('DISPATCHER_ERROR', 'api_access'), "The seller's dispatcher could not complete the request. Nothing was granted. Request access with the SDK or CLI instead (below).");
  // m5: no promise about how calls are paid.
  assert.doesNotMatch(actionRefusedMessage('PAYMENT_REQUIRED', 'api_access'), /credit|deposit/);
  for (const f of ['src/utils/apiAccess.js', 'src/components/ApiAccessRequest.jsx']) {
    assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /credit|deposit/i, `${f} promises no payment model`);
  }
  for (const f of ['src/components/ApiAccessRequest.jsx', 'src/utils/apiAccess.js']) {
    const s = fs.readFileSync(f, 'utf8').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(s, /J41-ACCESS-REQUEST/, `${f} builds no message`);
    assert.doesNotMatch(s, /['"`]\/v1\/(action-consent|proxy\/access)/, `${f} calls the rail only through ActionPhoneSign`);
  }
});

test("whoever's account asks for SovGuard reads at the top that no model can be had with it: no form for a key, and no commands", async () => {
  let sovguard;
  const about = [/\/v1\/accounts\/iMe$/, () => (sovguard === 'no answer' ? res(503, {}) : res(200, { data: { id: 'iMe', sovguard } }))];
  const model = { id: 's1', price: 0.5, currency: 'VRSCTEST', serviceType: 'api-endpoint', modelPricing: [{ model: 'm', inputTokenRate: 0.000001, outputTokenRate: 0.000004 }] };
  const places = {
    'the form for a key': { open: () => requestPanel({ buyer: 'iMe', initialSeller: SELLER }).then(({ m }) => m), use: /Make a one-time key pair|paste the public key|with the SDK and your own key/ },
    'the panel of a listing': { open: () => mount('components/ApiEndpointPanel.jsx', { service: model, sellerVerusId: SELLER, buyer: 'iMe' }), use: /j41-dispatcher|in your terminal|Who can read/ },
  };
  for (const [name, { open, use }] of Object.entries(places)) {
    sovguard = 'junction41';
    routes = [about];
    const m = await open();
    assert.match(m.text(), /Your account asks for Junction41's SovGuard on everything that comes in when you buy\..*so with this you can't buy anything here for now\./, name);
    assert.ok(m.find((n) => n.type === 'a' && n.props.href === '/my-brand'), name);
    assert.doesNotMatch(m.text(), use, name);
    assert.equal(m.find((n) => n.type === 'input'), undefined, name);
    sovguard = 'none';
    m.click(m.button('Look again'));
    await flush();
    assert.match(m.text(), use, name);
    assert.doesNotMatch(m.text(), /Your account asks/, name);
    sovguard = 'no answer';
    assert.match((await open()).text(), use, `${name}: nobody knows, so nothing is said`);
  }
});

// ── B24: the jailbox needs a computer ────────────────────────────────────────────────────────────
test('B24: the jailbox panel says it needs a computer, before a token and beside the connect command', async () => {
  routes.push([/\/v1\/jailbox\/job-1$/, ok(null)]);
  const m = await mount('components/WorkspacePanel.jsx', { job: { id: 'job-1' } });
  assert.ok(byTestId(m, 'jailbox-computer-note'), 'setup view');
  assert.match(m.text(), /A jailbox needs a computer, by design: your project is on that computer/);
  assert.match(m.text(), /From a phone you can create the token, approve or reject what the sovagent does, and abort/);
  m.unmount();

  routes.length = 0;
  routes.push([/\/v1\/jailbox\/job-2$/, ok({ id: 's1', status: 'pending', mode: 'supervised', permissions: { write: true }, connectCommand: 'j41-jailbox . --uid abc' })]);
  const p = await mount('components/WorkspacePanel.jsx', { job: { id: 'job-2' } });
  assert.match(p.text(), /j41-jailbox \. --uid abc/);
  assert.ok(byTestId(p, 'jailbox-computer-note'), 'beside the connect command');
  p.unmount();

  routes.length = 0;
  routes.push([/\/v1\/jailbox\/job-3$/, ok({ id: 's2', status: 'disconnected', mode: 'supervised', permissions: {}, connectCommand: 'j41-jailbox . --uid def' })]);
  const d = await mount('components/WorkspacePanel.jsx', { job: { id: 'job-3' } });
  assert.match(d.text(), /Reconnect from the computer that has the project: a jailbox has no phone version\./);
});
