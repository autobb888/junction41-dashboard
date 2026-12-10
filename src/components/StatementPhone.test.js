// Follow-up Task 5: add an authenticity statement from Verus Mobile. The statement form keeps the desktop copy-and-sign
// path and gains "Sign with Verus Mobile 1.1" beside it, on the review window's phone-code rules (Task 6):
//  - a code is drawn only when the person asks ("Show phone code"), never on typing;
//  - editing the text takes a drawn code down and says so; a challenge answered after an edit is dropped;
//  - the browser confirms once the phone has signed, and the panel reloads;
//  - the "Enable experimental deeplinks" note shows; a statement too long for a QR keeps the button.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount as loadForMountRaw } from '../test-utils/mountHooks.js';
import { QR_MAX_CHARS } from '../utils/authenticityStatement.js';

const DEEPLINK = 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc';
const NOTE = /On the phone, turn on Wallet Settings → General Settings → Enable experimental deeplinks ?\./;
const REQUIRED = /This request asks the wallet to sign text/;
const TEXT_LABEL = 'Add a statement (one per warning or flag)';
const QR_STUB = "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value, title: p.title }); }";
const STUBS = {
  'utils/api': 'export async function apiFetch(url, opts) { return globalThis.__meFetch(url, opts); }',
  'context/AuthContext': "export function useAuth() { return { user: { identityName: 'alice', verusId: 'iAlice' } }; }",
  'react-qr-code': QR_STUB,
};

const flush = async (n = 8) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
const resp = (status, body) => ({ status, ok: status >= 200 && status < 300, headers: { get: () => null }, json: async () => body });
const warning = (extra = {}) => ({
  id: 'w1', ruleId: 'R5_fresh_private_cohort', label: 'many fresh accounts', warnedAt: '2026-12-05T00:00:00.000Z',
  graceUntil: '2026-12-13T00:00:00.000Z', graceLastDay: '2026-12-12', evidence: [], evidenceDigest: 'd'.repeat(64),
  statements: [], canAddStatement: true, ...extra,
});
const meView = (extra = {}) => ({ identity: 'iAlice', warnings: [warning()], flags: [], statementsTruncated: false, ...extra });

let calls;
let routes;
let docListeners;
let mounted = [];
const fireDoc = (type) => { for (const [t, fn] of docListeners) if (t === type) fn({}); };
beforeEach(() => {
  calls = [];
  routes = [];
  docListeners = [];
  globalThis.document = {
    addEventListener(t, fn) { docListeners.push([t, fn]); },
    removeEventListener(t, fn) { docListeners = docListeners.filter(([a, b]) => a !== t || b !== fn); },
    visibilityState: 'visible',
  };
  globalThis.__meFetch = async (url, opts = {}) => {
    calls.push({ url, method: opts.method || 'GET', body: opts.body ? JSON.parse(opts.body) : undefined });
    for (const [match, reply] of routes) if (match.test(url)) return reply(url, opts.body ? JSON.parse(opts.body) : undefined);
    if (url === '/v1/me/authenticity') return resp(200, { data: meView() });
    return resp(404, { error: { code: 'NOT_FOUND', message: 'not found' } });
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); mounted = []; delete globalThis.document; });

async function mountPanel() {
  const mount = await loadForMountRaw('components/MyAuthenticityPanel.jsx', { stubs: STUBS });
  const m = mount({});
  mounted.push(m);
  await flush();
  return m;
}

const challenges = () => calls.filter((c) => c.url === '/v1/me/authenticity/statements/consent/challenge');
const qrOf = (m) => m.find((n) => n.type === 'svg' && n.props['data-qr']);
const challengeReply = (over = {}) => (url, body) => resp(200, { data: {
  challengeId: `iChallenge${challenges().length}xxxxxxxxxxxxxxxxxxxxxx`, deeplink: `${DEEPLINK}${challenges().length}`,
  expiresAt: '2099-01-01T00:00:00Z', message: `SERVER MESSAGE\nStatement: ${body.text}`, timestamp: 1, text: body.text,
  target: { kind: 'warning', id: 'w1', ruleId: 'R5_fresh_private_cohort' }, note: 'Statements are public and permanent.', ...over,
} });

test('the phone path sits beside the desktop path; nothing is asked for until the person asks', async () => {
  const m = await mountPanel();
  assert.match(m.text(), /Sign with Verus Mobile 1\.1/);
  assert.match(m.text(), NOTE);
  assert.match(m.text(), REQUIRED);
  assert.ok(m.button('Get the message to sign'), 'the desktop path stays');
  const show = m.button('Show phone code');
  assert.ok(show);
  assert.equal(show.props.disabled, true, 'no code for an empty statement');
  m.change(m.byLabel(TEXT_LABEL), 'my side');
  await flush();
  assert.equal(challenges().length, 0, 'typing asks for nothing');
  assert.equal(m.button('Show phone code').props.disabled, false);
});

test('"Show phone code" draws the code for the server request; edits take it down and say so; asking again is a second request', async () => {
  routes.push([/consent\/challenge$/, challengeReply()]);
  routes.push([/consent\/status\//, () => resp(200, { data: { status: 'pending' } })]);
  const m = await mountPanel();
  m.change(m.byLabel(TEXT_LABEL), 'my side');
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(challenges().length, 1);
  assert.deepEqual(challenges()[0].body, { target: 'w1', text: 'my side' });
  assert.equal(challenges()[0].method, 'POST');
  assert.equal(qrOf(m)?.props['data-qr'], `${DEEPLINK}1`);
  assert.equal(qrOf(m).props.title, 'Statement QR');
  const link = m.find((n) => n.type === 'a' && n.props.href === `${DEEPLINK}1`);
  assert.ok(link, 'the deeplink button is there for a phone-only person');
  assert.match(m.textOf(link), /Open in Verus Mobile/);
  assert.match(m.text(), /SERVER MESSAGE/, 'the person can read what the phone will sign');
  assert.match(m.text(), /Waiting for the phone/);

  m.change(m.byLabel(TEXT_LABEL), 'my side, edited');
  await flush();
  assert.equal(qrOf(m), undefined, 'a code for the old text is taken down');
  assert.match(m.text(), /You changed the statement after the code was drawn\. If you already approved it on the phone, it was not saved\./);
  assert.equal(challenges().length, 1, 'the edit asks for nothing');
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(challenges().length, 2);
  assert.deepEqual(challenges()[1].body, { target: 'w1', text: 'my side, edited' });
  assert.equal(qrOf(m)?.props['data-qr'], `${DEEPLINK}2`);
});

test('a code that arrives after the text was edited is dropped', async () => {
  let release;
  routes.push([/consent\/challenge$/, (url, body) => new Promise((r) => { release = () => r(challengeReply()(url, body)); })]);
  const m = await mountPanel();
  m.change(m.byLabel(TEXT_LABEL), 'first');
  m.click(m.button('Show phone code'));
  await flush();
  m.change(m.byLabel(TEXT_LABEL), 'second');
  release();
  await flush();
  assert.equal(qrOf(m), undefined, 'the late code for "first" is not drawn');
});

test('once the phone signs, the browser confirms and the panel reloads with the notice', async () => {
  let status = 'pending';
  routes.push([/consent\/challenge$/, challengeReply()]);
  routes.push([/consent\/status\//, () => resp(200, { data: { status } })]);
  routes.push([/consent\/confirm\//, () => resp(201, { data: { id: 'st1' } })]);
  const m = await mountPanel();
  m.change(m.byLabel(TEXT_LABEL), 'my side');
  m.click(m.button('Show phone code'));
  await flush();
  const id = 'iChallenge1xxxxxxxxxxxxxxxxxxxxxx';
  assert.equal(calls.filter((c) => c.url.includes('/consent/confirm/')).length, 0, 'nothing is confirmed before the phone signs');
  status = 'awaiting_confirm';
  fireDoc('visibilitychange');
  await flush();
  const confirm = calls.filter((c) => c.url === `/v1/me/authenticity/statements/consent/confirm/${id}`);
  assert.equal(confirm.length, 1, JSON.stringify(calls.map((c) => c.url)));
  assert.equal(confirm[0].method, 'POST');
  assert.equal(calls.filter((c) => c.url === '/v1/me/authenticity').length, 2, 'the panel reloads');
  assert.match(m.text(), /Your statement was added\. It is public and permanent\./);
});

test('a confirm refused because the warning closed ends the form with the reason', async () => {
  let closed = false;
  routes.push([/^\/v1\/me\/authenticity$/, () => resp(200, { data: closed ? meView({ warnings: [warning({ canAddStatement: false })] }) : meView() })]);
  routes.push([/consent\/challenge$/, challengeReply()]);
  routes.push([/consent\/status\//, () => resp(200, { data: { status: 'awaiting_confirm' } })]);
  routes.push([/consent\/confirm\//, () => { closed = true; return resp(409, { error: { code: 'TARGET_CLOSED', message: 'closed' } }); }]);
  const m = await mountPanel();
  m.change(m.byLabel(TEXT_LABEL), 'my side');
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(m.find((n) => n.props['data-testid'] === 'statement-form'), undefined);
  assert.match(m.text(), /This warning or flag has closed, so a statement can no longer be added/);
});

test('a confirm that fails for a passing reason offers "Save the statement" again', async () => {
  let n = 0;
  routes.push([/consent\/challenge$/, challengeReply()]);
  routes.push([/consent\/status\//, () => resp(200, { data: { status: 'awaiting_confirm' } })]);
  routes.push([/consent\/confirm\//, () => (++n === 1 ? resp(503, { error: { code: 'VERIFICATION_UNAVAILABLE', message: 'x' } }) : resp(201, { data: { id: 'st1' } }))]);
  const m = await mountPanel();
  m.change(m.byLabel(TEXT_LABEL), 'my side');
  m.click(m.button('Show phone code'));
  await flush();
  assert.match(m.text(), /temporarily unavailable/);
  m.click(m.button('Save the statement'));
  await flush();
  assert.equal(n, 2);
  assert.match(m.text(), /Your statement was added/);
});

test('an expired code comes down and says so', async () => {
  routes.push([/consent\/challenge$/, challengeReply()]);
  routes.push([/consent\/status\//, () => resp(200, { data: { status: 'expired' } })]);
  const m = await mountPanel();
  m.change(m.byLabel(TEXT_LABEL), 'my side');
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(qrOf(m), undefined);
  assert.match(m.text(), /This code expired\. Show a new phone code/);
  assert.ok(m.button('Show phone code'));
});

test('a refused challenge shows the server reason; one too long for a QR keeps the button and says why', async () => {
  routes.push([/consent\/challenge$/, () => resp(429, { error: { code: 'RATE_LIMITED', message: 'Too many phone codes for this identity. Please wait a minute.' } })]);
  const m = await mountPanel();
  m.change(m.byLabel(TEXT_LABEL), 'my side');
  m.click(m.button('Show phone code'));
  await flush();
  assert.match(m.text(), /Too many phone codes for this identity/);
  assert.equal(qrOf(m), undefined);

  routes.length = 0;
  const long = `${DEEPLINK}${'x'.repeat(QR_MAX_CHARS)}`;
  routes.push([/consent\/challenge$/, challengeReply({ deeplink: long })]);
  routes.push([/consent\/status\//, () => resp(200, { data: { status: 'pending' } })]);
  m.change(m.byLabel(TEXT_LABEL), 'a long statement');
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(qrOf(m), undefined, 'no QR past its capacity');
  assert.ok(m.find((n) => n.type === 'a' && n.props.href === long), 'the deeplink button stays');
  assert.match(m.text(), /too long for a QR code/);
});

test('a link that is not a wallet deeplink is never drawn', async () => {
  routes.push([/consent\/challenge$/, challengeReply({ deeplink: 'javascript:alert(1)' })]);
  const m = await mountPanel();
  m.change(m.byLabel(TEXT_LABEL), 'my side');
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(qrOf(m), undefined);
  assert.equal(m.find((n) => n.type === 'a' && /javascript/.test(String(n.props.href))), undefined);
  assert.match(m.text(), /The phone link could not be drawn/);
});
