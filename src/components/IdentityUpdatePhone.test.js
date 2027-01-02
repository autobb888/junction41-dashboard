// Follow-up Task 10: "Update with Verus Mobile" for writes to your own identity — the buyer receipt (B26), a review on
// the sovagent's identity (S12), the profile (S2), the authorities (B28) and the private address (B29). Mounted the way a
// user drives it, reading what it sends to the API:
//  - nothing is asked on mount; the button asks; the QR is 480 px and only up to QR_MAX_CHARS, past that only the
//    deeplink button; the experimental-deeplinks switch is named (required); the server's CLI command is shown;
//  - the status goes pending → submitted (mined and checked next) → approved, and onDone runs once;
//  - B28: the targets are shown by friendly name AND i-address with the warning, and only a confirm sends
//    acknowledged: true; refusals (stale, foreign keys) say what to do;
//  - a change to the form takes a drawn code down;
//  - the profile, authorities and private-address forms send typed bodies, never content; the pages carry no
//    client-built identity command any more.
// Fix round 1: WALLET_ALTERED names what differs; STALE never says "nothing was lost" unless the server's full compare
// proved it, lists what was reverted and offers a restore request; TAKEOVER needs the name typed; drawn targets stay
// visible (M-4); the CLI label says terminal, not the Desktop console (M-6); B29 doesn't promise a mobile Z wallet (M-5);
// the profile edit flow starts from the chain (I-5).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadForMount, h } from '../test-utils/mountHooks.js';
import { identityUpdateOutcome, identityUpdateCall, identityRefusedMessage, identityRefusal, QR_MAX_CHARS, QR_SIZE } from '../utils/identityUpdatePhone.js';
import { profileFormFromDecoded, hasProfileContent, profileUpdateBody, currentEntry } from '../utils/profileUpdate.js';

const DEEPLINK = 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc';
const NOTE = /On the phone, turn on Wallet Settings → General Settings → Enable experimental deeplinks ?\. Verus Mobile 1\.1 keeps identity updates behind this switch\./;
const QR_STUB = "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value, title: p.title, size: p.size }); }";
const STUBS = { 'react-qr-code': QR_STUB };
const CLI = "verus -testnet updateidentity '{\"name\":\"buyer\",\"parent\":\"i7xKUp\",\"contentmultimap\":{}}'";

let calls;
let routes;
let mounted;
beforeEach(() => {
  calls = [];
  routes = [];
  mounted = [];
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' } };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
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
const flush = async () => { for (let i = 0; i < 6; i++) await sleep(0); };
const res = (status, body) => { const r = { ok: status < 400, status, headers: { get: () => null }, json: async () => body, clone: () => r }; return r; };
const ok = (data) => () => res(200, { data });
const posts = (re) => calls.filter((c) => c.method === 'POST' && re.test(c.url));
const qrOf = (m) => m.find((n) => n.type === 'svg' && n.props['data-qr']);
const issued = (over = {}) => ok({
  requestId: 'iReq1', deeplink: DEEPLINK, kind: 'review', lines: ['Add the 5-star review for job ab to your identity', 'Keep the other 2 entries on the identity unchanged'],
  cliCommand: CLI, identity: { name: 'seller.agentplatform.VRSCTEST@', iAddress: 'iSeller' }, ...over,
});

async function mountPhone(props) {
  const mount = await loadForMount('components/IdentityUpdatePhone.jsx', { stubs: STUBS });
  const m = mount(props);
  mounted.push(m);
  await flush();
  return m;
}

test('inbox review: asks nothing on mount; the button issues; QR 480, the switch, the lines and the CLI command; submitted → approved → onDone once', async () => {
  let status = 'pending';
  routes.push([/\/v1\/me\/inbox\/in-1\/update-request$/, issued()]);
  routes.push([/\/v1\/me\/identity\/update-request\/iReq1$/, () => res(200, { data: { requestId: 'iReq1', status, txid: status === 'pending' ? null : 'ab'.repeat(32) } })]);
  const done = [];
  const m = await mountPhone({ target: { inboxId: 'in-1' }, title: 'Add this review to your identity', onDone: (d) => done.push(d) });
  assert.equal(calls.length, 0, 'nothing asked on mount');
  assert.match(m.text(), /Update with Verus Mobile/);
  m.click(m.button('Update with Verus Mobile'));
  await flush();
  assert.equal(posts(/inbox\/in-1\/update-request$/).length, 1);
  assert.equal(posts(/inbox\/in-1\/update-request$/)[0].body, undefined, 'the inbox kind sends no content');
  const qr = qrOf(m);
  assert.equal(qr.props['data-qr'], DEEPLINK);
  assert.equal(qr.props.size, QR_SIZE);
  assert.equal(QR_SIZE, 480);
  assert.match(m.text(), NOTE);
  assert.match(m.text(), /seller\.agentplatform\.VRSCTEST@ iSeller/);
  assert.match(m.text(), /Keep the other 2 entries/);
  assert.equal(m.textOf(m.find((n) => n.props['data-testid'] === 'identity-update-cli')), CLI);
  assert.match(m.text(), /run this in a terminal/i);
  assert.doesNotMatch(m.text(), /Debug Window → Console/, 'the shell-quoted command is not for the Desktop console (M-6)');
  assert.match(m.text(), /Waiting for the phone/);
  const refused = () => m.find((n) => n.props['data-testid'] === 'identity-update-wallet-refuses');
  assert.match(m.textOf(refused()), /Cannot update with a key outside the signer.*use the command below/, 'what to do when the newer wallet refuses it');
  status = 'submitted';
  await sleep(2600); await flush();
  assert.match(m.text(), /Sent from the phone\. Waiting for the transaction to be mined and checked/);
  assert.equal(qrOf(m), undefined, 'no QR once the phone has sent it');
  assert.equal(refused(), undefined, 'and no word about a refusal');
  status = 'approved';
  await sleep(2600); await flush();
  assert.match(m.text(), /Done: the update is on chain and your identity shows it\./);
  assert.equal(done.length, 1);
  await sleep(2600); await flush();
  assert.equal(done.length, 1, 'onDone once');
});

const MOVES = "This update also moves your identity from Junction41's old key names to the new ones. If you run a dispatcher for this identity, update it to 2.41.0 or later first: an older one takes no new hires until you do. Any other program with Junction41's SDK needs SDK 2.20.0 or later. The command below makes the same update and keeps the old names.";
const TOO_OLD = {
  code: 'DISPATCHER_TOO_OLD', version: '2.40.0', needs: '2.41.0',
  message: "Your dispatcher is version 2.40.0. This update writes Junction41's new key names to your identity, and only 2.41.0 or later can work with those: an older one takes no new hires for it, and leaves new reviews and receipts in your inbox. Update it first, or use the command, which keeps the old names.",
};
const LONG = `${DEEPLINK}/${'a'.repeat(QR_MAX_CHARS)}`;

test('the key names: what the update does to them, and what the dispatcher lacks, stand before the code; an older Junction41 says neither', async () => {
  const cases = [
    ['off the old names, dispatcher unknown', { movesKeys: true, notices: [] }, [MOVES]],
    ['off the old names, dispatcher too old', { movesKeys: true, notices: [TOO_OLD] }, [MOVES, TOO_OLD.message]],
    ['no names yet, dispatcher too old', { movesKeys: false, notices: [TOO_OLD] }, [TOO_OLD.message]],
    ['on the new names', { movesKeys: false, notices: [] }, []],
    ['two of one kind, and one without words', { movesKeys: false, notices: [TOO_OLD, null, { code: 'X' }, { ...TOO_OLD, message: 'Another word.' }] }, [TOO_OLD.message, 'Another word.']],
    ['an older Junction41', {}, []],
  ];
  for (const [what, answer, said] of cases) {
    for (const deeplink of [DEEPLINK, LONG]) {
      routes = [[/update-request$/, issued({ ...answer, deeplink })], [/update-request\/iReq1$/, ok({ status: 'pending' })]];
      const m = await mountPhone({ target: { inboxId: 'in-1' } });
      m.click(m.button('Update with Verus Mobile'));
      await flush();
      const all = m.hosts();
      const words = all.filter((n) => ['identity-update-moves', 'identity-update-notice'].includes(n.props['data-testid']));
      assert.deepEqual(words.map((n) => m.textOf(n)), said, what);
      const way = all.findIndex((n) => n.props['data-qr'] || (n.type === 'a' && n.props.href === deeplink)); // the code or, when it is too long for one, the button
      assert.ok(way > 0 && words.every((n) => all.indexOf(n) < way), `${what}: before the way to the phone`);
      assert.equal(m.textOf(m.find((n) => n.props['data-testid'] === 'identity-update-cli')), CLI, `${what}: the command is there`);
      const refuses = m.find((n) => n.props['data-testid'] === 'identity-update-wallet-refuses');
      assert.equal(!!refuses, !('movesKeys' in answer), `${what}: only the old names are refused by Verus Mobile 1.1.1-1`);
      m.unmount();
    }
  }
});

test('once the phone has sent it, or when a restore is drawn: the words on the key names go with their code', async () => {
  let status = 'pending';
  routes.push([/inbox\/in-1\/update-request$/, issued({ movesKeys: false, notices: [] })]);
  routes.push([/update-request\/iReq1$/, () => res(200, { data: { requestId: 'iReq1', status: 'refused', code: 'STALE', stale: { reverted: ['the listing.displayname entry'], restoreAvailable: true } } })]);
  routes.push([/iReq1\/restore$/, ok({ requestId: 'iReq2', deeplink: DEEPLINK, lines: [], cliCommand: CLI, movesKeys: true, notices: [TOO_OLD] })]);
  routes.push([/update-request\/iReq2$/, () => res(200, { data: { requestId: 'iReq2', status } })]);
  const m = await mountPhone({ target: { inboxId: 'in-1' } });
  const words = () => m.hosts().filter((n) => ['identity-update-moves', 'identity-update-notice'].includes(n.props['data-testid'])).map((n) => m.textOf(n));
  m.click(m.button('Update with Verus Mobile'));
  await flush();
  assert.match(m.text(), /the listing\.displayname entry/, 'a new name in the server\'s words is shown as it is');
  assert.deepEqual(words(), []);
  m.click(m.find((n) => n.props['data-testid'] === 'identity-update-restore'));
  await flush();
  assert.deepEqual(words(), [MOVES, TOO_OLD.message]);
  status = 'submitted';
  await sleep(2600); await flush();
  assert.match(m.text(), /Sent from the phone/);
  assert.deepEqual(words(), [], 'too late to choose the command');
});

test(`past ${QR_MAX_CHARS} characters there is no QR, only the deeplink button`, async () => {
  const long = `${DEEPLINK}/${'a'.repeat(QR_MAX_CHARS)}`;
  routes.push([/update-request$/, issued({ deeplink: long })]);
  routes.push([/update-request\/iReq1$/, ok({ status: 'pending' })]);
  const m = await mountPhone({ target: { inboxId: 'in-1' } });
  m.click(m.button('Update with Verus Mobile'));
  await flush();
  assert.equal(qrOf(m), undefined);
  assert.ok(m.find((n) => n.props['data-testid'] === 'identity-update-too-long'));
  assert.ok(m.find((n) => n.type === 'a' && n.props.href === long));
});

test('B28: the targets by friendly name and i-address with the warning; only a confirm sends acknowledged', async () => {
  const targets = [{ role: 'revocation', name: 'friend.agentplatform.VRSCTEST@', iAddress: 'iFriend' }, { role: 'recovery', name: 'mine@', iAddress: 'iMine' }];
  const warnings = [{ code: 'IRREVERSIBLE', role: 'revocation', message: "After this, only friend.agentplatform.VRSCTEST@ (iFriend) can change the revocation authority. J41 can't tell whether you control it." }];
  routes.push([/\/v1\/me\/identity\/update-request$/, (u, body) => (body.acknowledged
    ? res(200, { data: { requestId: 'iReq1', deeplink: DEEPLINK, lines: ['Set the revocation authority to friend… (iFriend)'], cliCommand: CLI, targets, warnings } })
    : res(409, { error: { code: 'ACK_REQUIRED', message: 'Read the warnings, then confirm.', targets, warnings } }))]);
  routes.push([/update-request\/iReq1$/, ok({ status: 'pending' })]);
  const mount = await loadForMount('components/IdentitySecurityUpdate.jsx', { stubs: STUBS });
  const m = mount({ privateAddress: null });
  mounted.push(m);
  await flush();
  const authPhone = () => m.find((n) => n.props['data-testid'] === 'authorities-phone');
  const authButton = () => m.hosts(authPhone()).find((n) => n.type === 'button');
  assert.equal(authButton().props.disabled, true, 'nothing named: nothing to send');
  m.change(m.byLabel('Revocation identity'), 'friend.agentplatform@');
  m.change(m.byLabel('Recovery identity'), 'mine@');
  m.click(authButton());
  await flush();
  const first = posts(/identity\/update-request$/);
  assert.deepEqual(first[0].body, { kind: 'authorities', revocation: 'friend.agentplatform@', recovery: 'mine@' });
  assert.equal(first[0].body.acknowledged, undefined);
  assert.match(m.text(), /revocation ?: friend\.agentplatform\.VRSCTEST@ iFriend/i);
  assert.match(m.text(), /recovery ?: mine@ iMine/i);
  assert.match(m.text(), /can't tell whether you control/);
  assert.equal(qrOf(m), undefined, 'no code before the confirm');
  m.click(m.button('I understand, continue'));
  await flush();
  const second = posts(/identity\/update-request$/);
  assert.equal(second.length, 2);
  assert.equal(second[1].body.acknowledged, true);
  assert.equal(second[1].body.confirmName, undefined);
  assert.equal(qrOf(m).props['data-qr'], DEEPLINK);
  // M-4: with the code drawn, the targets are still on the page, not folded into a <details>.
  const drawn = m.find((n) => n.props['data-testid'] === 'identity-update-drawn-targets');
  assert.ok(drawn, 'drawn targets shown');
  assert.match(m.textOf(drawn), /friend\.agentplatform\.VRSCTEST@\s+iFriend/);
  assert.equal(m.hosts(m.find((n) => n.type === 'details')).some((n) => n.props['data-testid'] === 'identity-update-drawn-targets'), false);
});

test('B28 TAKEOVER: the strongest warning, then the typed name is sent; a wrong name is refused by the server and said', async () => {
  const targets = [{ role: 'revocation', name: 'friend.agentplatform@', iAddress: 'iFriend' }, { role: 'recovery', name: 'friend.agentplatform@', iAddress: 'iFriend' }];
  const warnings = [{ code: 'TAKEOVER', message: 'friend.agentplatform@ (iFriend) alone could take this identity: it can revoke it, then recover it with its own keys.' }];
  routes.push([/\/v1\/me\/identity\/update-request$/, (u, body) => {
    if (!body.acknowledged) return res(409, { error: { code: 'ACK_REQUIRED', message: 'Read the warnings, then confirm.', targets, warnings, confirmName: 'friend.agentplatform@' } });
    if (body.confirmName !== 'friend.agentplatform@') return res(409, { error: { code: 'CONFIRM_NAME_REQUIRED', message: 'Type friend.agentplatform@ to confirm that this identity may take yours.', targets, warnings, confirmName: 'friend.agentplatform@' } });
    return res(200, { data: { requestId: 'iReq1', deeplink: DEEPLINK, lines: [], cliCommand: CLI, targets, warnings } });
  }]);
  routes.push([/update-request\/iReq1$/, ok({ status: 'pending' })]);
  const mount = await loadForMount('components/IdentitySecurityUpdate.jsx', { stubs: STUBS });
  const m = mount({ privateAddress: null });
  mounted.push(m);
  await flush();
  m.change(m.byLabel('Revocation identity'), 'friend.agentplatform@');
  m.change(m.byLabel('Recovery identity'), 'friend.agentplatform@');
  m.click(m.hosts(m.find((n) => n.props['data-testid'] === 'authorities-phone')).find((n) => n.type === 'button'));
  await flush();
  assert.match(m.text(), /alone could take this identity/);
  assert.equal(m.find((n) => n.type === 'button' && /I understand, continue/.test(m.textOf(n))), undefined, 'no one-click confirm');
  const go = () => m.button('Let this identity take mine');
  assert.equal(go().props.disabled, true, 'nothing typed: nothing to send');
  m.change(m.byLabel('Type the identity name to confirm'), 'someone@');
  m.click(go());
  await flush();
  assert.match(m.text(), /Type friend\.agentplatform@ to confirm/);
  assert.equal(qrOf(m), undefined);
  m.change(m.byLabel('Type the identity name to confirm'), 'friend.agentplatform@');
  m.click(go());
  await flush();
  const sent = posts(/identity\/update-request$/);
  assert.deepEqual(sent.at(-1).body, { kind: 'authorities', revocation: 'friend.agentplatform@', recovery: 'friend.agentplatform@', acknowledged: true, confirmName: 'friend.agentplatform@' });
  assert.equal(qrOf(m).props['data-qr'], DEEPLINK);
});

test('B28: a platform identity is refused outright, with nothing to click through', async () => {
  routes.push([/\/v1\/me\/identity\/update-request$/, () => res(409, { error: { code: 'PLATFORM_AUTHORITY', message: 'agentplatform@ (i7xKUp) is a Junction41 platform identity. It can never be the revocation authority of your identity.' } })]);
  const mount = await loadForMount('components/IdentitySecurityUpdate.jsx', { stubs: STUBS });
  const m = mount({ privateAddress: null });
  mounted.push(m);
  await flush();
  assert.match(m.text(), /Junction41's own identities can never be chosen/);
  m.change(m.byLabel('Revocation identity'), 'AgentPlatform@');
  m.click(m.hosts(m.find((n) => n.props['data-testid'] === 'authorities-phone')).find((n) => n.type === 'button'));
  await flush();
  assert.match(m.text(), /can never be the revocation authority/);
  assert.equal(m.find((n) => n.props['data-testid'] === 'identity-update-ack'), undefined);
  assert.equal(qrOf(m), undefined);
});

test('B29: the private address must look like zs1…; the body is typed; the note says it is public', async () => {
  routes.push([/\/v1\/me\/identity\/update-request$/, issued({ kind: 'private_address' })]);
  routes.push([/update-request\/iReq1$/, ok({ status: 'pending' })]);
  const mount = await loadForMount('components/IdentitySecurityUpdate.jsx', { stubs: STUBS });
  const m = mount({ privateAddress: null });
  mounted.push(m);
  await flush();
  assert.match(m.text(), /Anyone can see a private address on an identity/);
  assert.match(m.text(), /Verus Mobile if your version has a private wallet/);
  assert.doesNotMatch(m.text(), /private \(Z\) wallet in Verus Mobile/, 'M-5: no promise that Verus Mobile has a private wallet');
  const zPhone = () => m.find((n) => n.props['data-testid'] === 'private-address-phone');
  const zButton = () => m.hosts(zPhone()).find((n) => n.type === 'button');
  m.change(m.byLabel('Private address'), 'zs1short');
  assert.equal(zButton().props.disabled, true);
  assert.match(m.text(), /does not look like a private/);
  const z = `zs1${'q'.repeat(75)}`;
  m.change(m.byLabel('Private address'), z);
  assert.equal(zButton().props.disabled, false);
  m.click(zButton());
  await flush();
  assert.deepEqual(posts(/identity\/update-request$/)[0].body, { kind: 'private_address', address: z });
});

test('a change to what would be written takes a drawn code down and says so', async () => {
  routes.push([/update-request$/, issued({ kind: 'profile' })]);
  routes.push([/update-request\/iReq1$/, ok({ status: 'pending' })]);
  const mount = await loadForMount('components/IdentityUpdatePhone.jsx', { stubs: STUBS });
  const target = { kind: 'profile', profile: { displayname: 'A' } };
  const m = mount({ target, version: 'v1' });
  mounted.push(m);
  await flush();
  m.click(m.button('Update with Verus Mobile'));
  await flush();
  assert.ok(qrOf(m));
  m.rerender({ target: { kind: 'profile', profile: { displayname: 'B' } }, version: 'v2' });
  await flush();
  assert.equal(qrOf(m), undefined);
  assert.match(m.text(), /You changed the form after the code was drawn/);
});

test('refusals: foreign keys hand over the CLI command; a stale update says what happened; a node failure says try again', async () => {
  routes.push([/inbox\/in-f\/update-request$/, () => res(409, { error: { code: 'FOREIGN_KEYS', message: "Your identity holds content Verus Mobile can't carry forward.", cliCommand: CLI } })]);
  let m = await mountPhone({ target: { inboxId: 'in-f' } });
  m.click(m.button('Update with Verus Mobile'));
  await flush();
  assert.match(m.text(), /can't carry forward/);
  assert.ok(m.text().indexOf("can't carry forward") < m.text().indexOf(CLI), 'the reason stands above the command');
  assert.equal(m.textOf(m.find((n) => n.props['data-testid'] === 'identity-update-cli')), CLI);

  routes.length = 0;
  routes.push([/inbox\/in-s\/update-request$/, issued()]);
  routes.push([/update-request\/iReq1$/, ok({ requestId: 'iReq1', status: 'refused', code: 'STALE', stale: { reverted: ['the agent.displayname entry'], asked: ['the review.record entry'], nothingElseChanged: false, restoreAvailable: true } })]);
  routes.push([/update-request\/iReq1\/restore$/, ok({ requestId: 'iReq2', deeplink: DEEPLINK, kind: 'restore', lines: ['Put back the agent.displayname entry'], cliCommand: CLI })]);
  routes.push([/update-request\/iReq2$/, ok({ requestId: 'iReq2', status: 'pending' })]);
  m = await mountPhone({ target: { inboxId: 'in-s' } });
  m.click(m.button('Update with Verus Mobile'));
  await flush();
  assert.match(m.text(), /may have reverted changes made since the code was drawn/);
  assert.doesNotMatch(m.text(), /nothing else .*lost|was lost/i, 'never "nothing was lost" without the full compare');
  assert.match(m.textOf(m.find((n) => n.props['data-testid'] === 'identity-update-reverted')), /the agent\.displayname entry/);
  assert.equal(qrOf(m), undefined);
  m.click(m.find((n) => n.props['data-testid'] === 'identity-update-restore'));
  await flush();
  assert.equal(posts(/update-request\/iReq1\/restore$/).length, 1);
  assert.equal(qrOf(m).props['data-qr'], DEEPLINK, 'the restore request is drawn');

  routes.length = 0;
  routes.push([/inbox\/in-w\/update-request$/, issued({ requestId: 'iReq3' })]);
  routes.push([/update-request\/iReq3$/, ok({ requestId: 'iReq3', status: 'refused', code: 'WALLET_ALTERED', differences: ['the review.record entry', 'the revocation authority'] })]);
  m = await mountPhone({ target: { inboxId: 'in-w' } });
  m.click(m.button('Update with Verus Mobile'));
  await flush();
  assert.match(m.text(), /wrote something other than this request/);
  assert.match(m.textOf(m.find((n) => n.props['data-testid'] === 'identity-update-differences')), /the review\.record entry.*the revocation authority/s);
  assert.equal(m.find((n) => n.props['data-testid'] === 'identity-update-restore'), undefined);

  routes.length = 0;
  routes.push([/inbox\/in-d\/update-request$/, () => res(503, { error: { code: 'RPC_UNAVAILABLE', message: 'Chain is unavailable. Try again shortly.' } })]);
  m = await mountPhone({ target: { inboxId: 'in-d' } });
  m.click(m.button('Update with Verus Mobile'));
  await flush();
  assert.match(m.text(), /Chain is unavailable/);
});

test('ProfileSetupForm publishes a typed profile body (schema field names), not content', async () => {
  routes.push([/\/v1\/me\/identity\/update-request$/, issued({ kind: 'profile' })]);
  routes.push([/update-request\/iReq1$/, ok({ status: 'pending' })]);
  const mount = await loadForMount('components/ProfileSetupForm.jsx', { stubs: STUBS });
  const m = mount({});
  mounted.push(m);
  await flush();
  m.change(m.byLabel('Display Name'), 'Alice’s sovagent');
  m.change(m.byLabel('Capabilities'), 'code, review');
  m.change(m.byLabel('Service name'), 'Review');
  m.change(m.byLabel('Service price'), '5');
  m.change(m.byLabel('profile-svc-length-0'), '2');
  m.click(m.button('Update with Verus Mobile'));
  await flush();
  const body = posts(/identity\/update-request$/)[0].body;
  assert.equal(body.kind, 'profile');
  assert.equal(body.profile.displayname, 'Alice’s sovagent');
  assert.deepEqual(body.profile['network.capabilities'], ['code', 'review']);
  assert.equal(body.services[0].name, 'Review');
  assert.equal(body.services[0].turnaround, '2 hours');
  assert.equal(JSON.stringify(body).includes('contentmultimap'), false);
});

test('utils: outcomes and calls', () => {
  assert.equal(identityUpdateOutcome(409, { error: { code: 'ACK_REQUIRED', targets: [1], warnings: [2] } }).kind, 'ack');
  assert.equal(identityUpdateOutcome(409, { error: { code: 'LEGACY_REVIEW' } }).kind, 'cli');
  assert.equal(identityUpdateOutcome(400, { error: { code: 'VALUE_TOO_LARGE', message: 'over the 5000-byte limit' } }).message, 'over the 5000-byte limit');
  assert.equal(identityUpdateOutcome(503, {}).kind, 'retry');
  assert.deepEqual(identityUpdateCall({ inboxId: 'a/b' }).url, '/v1/me/inbox/a%2Fb/update-request');
  assert.equal(identityUpdateCall({ kind: 'profile' }, { acknowledged: true }).init.body, JSON.stringify({ kind: 'profile', acknowledged: true }));
  for (const code of ['STALE', 'WALLET_ALTERED', 'READBACK_MISMATCH', 'TX_DROPPED']) assert.match(identityRefusedMessage(code), /\S/);
  assert.match(identityRefusedMessage('SETTLE_FAILED'), /could not check this update/);
  assert.equal(identityUpdateOutcome(409, { error: { code: 'CONFIRM_NAME_REQUIRED', confirmName: 'f@' } }).confirmName, 'f@');
  // "Nothing else changed" only when the server's full compare proved it.
  assert.doesNotMatch(identityRefusedMessage('STALE'), /nothing else changed/);
  assert.doesNotMatch(identityRefusedMessage('STALE', null, { reverted: null }), /nothing else changed/);
  assert.match(identityRefusedMessage('STALE', null, { reverted: [], nothingElseChanged: true }), /nothing else changed/);
  assert.deepEqual(identityRefusal({ requestId: 'r', code: 'STALE', stale: { reverted: ['x'], restoreAvailable: true } }).reverted, ['x']);
});

test('profile edit flow: the form starts from the chain (SDK DataDescriptors and plain values), services included', async () => {
  const dd = (message) => ({ i4GC1YGEVD21afWudGoFJVdnfjJ5XWnCQv: { version: 1, flags: 96, mimetype: 'text/plain', objectdata: { message }, label: 'k' } });
  const decoded = {
    'agentplatform::agent.displayname (agent.displayname)': dd('Seller bot'),
    'agentplatform::agent.description (agent.description)': 'Reviews code',
    'agentplatform::agent.network.capabilities (agent.network.capabilities)': dd('["code","review"]'),
    'agentplatform::agent.services (agent.services)': dd(JSON.stringify([{ name: 'Review', status: 'active', pricing: [{ currency: 'VRSCTEST', amount: 5 }], turnaround: '2 hours' }])),
    'agentplatform::review.record (review.record)': { rating: 5 },
  };
  assert.equal(hasProfileContent(decoded), true);
  assert.equal(hasProfileContent({ 'agentplatform::review.record (review.record)': {} }), false);
  const init = profileFormFromDecoded(decoded);
  assert.equal(init.values.name, 'Seller bot');
  assert.equal(init.values.description, 'Reviews code');
  assert.equal(init.values.capabilities, 'code, review');
  assert.equal(init.values.type, '');
  assert.deepEqual(init.services[0], { name: 'Review', previousName: 'Review', description: '', price: '5', currency: 'VRSCTEST', category: '', lengthAmount: '2', lengthUnit: 'hours', status: 'active' });

  routes.push([/\/v1\/me\/identity\/update-request$/, issued({ kind: 'profile' })]);
  routes.push([/update-request\/iReq1$/, ok({ status: 'pending' })]);
  const mount = await loadForMount('components/ProfileSetupForm.jsx', { stubs: STUBS });
  const m = mount({ initial: init });
  mounted.push(m);
  await flush();
  assert.ok(m.find((n) => n.props['data-testid'] === 'profile-edit-intro'));
  assert.equal(m.byLabel('Display Name').props.value, 'Seller bot');
  m.change(m.byLabel('Description'), 'Reviews code fast');
  m.click(m.button('Update with Verus Mobile'));
  await flush();
  const body = posts(/identity\/update-request$/)[0].body;
  assert.deepEqual(body.profile, { description: 'Reviews code fast' }, 'only the edited field is sent (fix round 2, C-2)');
  assert.equal(body.services, undefined, 'unchanged services are not rewritten: the identity keeps them as they are');
});

test('the form reads the old names and the new ones alike', () => {
  const field = (key, name, value) => [`${key} (${name})`, value];
  const values = { displayname: 'Seller bot', description: 'Reviews code', status: 'inactive', 'network.capabilities': ['code', 'review'], services: [{ name: 'Review', status: 'active', pricing: [{ currency: 'VRSCTEST', amount: 5 }] }] };
  const NEW = { displayname: 'listing.displayname', description: 'listing.description', status: 'listing.status', 'network.capabilities': 'agent.network.capabilities', services: 'agent.services' };
  const old = Object.fromEntries(Object.entries(values).map(([k, v]) => field(`agentplatform::agent.${k}`, `agent.${k}`, v)));
  for (const owner of ['agentplatform.vrsctest', 'junction41.vrsc']) {
    const now = Object.fromEntries(Object.entries(values).map(([k, v]) => field(`${owner}::${NEW[k]}`, `agent.${k}`, v)));
    assert.deepEqual(profileFormFromDecoded(now), profileFormFromDecoded(old));
    assert.equal(profileFormFromDecoded(now).values.name, 'Seller bot');
    assert.equal(hasProfileContent(now), true);
    assert.equal(hasProfileContent({ [`${owner}::record.review (review.record)`]: {}, [`${owner}::listing.kind`]: 'data' }), false);
  }
});

test('C-2: the reviewer\'s probe: history [active, inactive], [Old Name, New Name], [[Retired], [Current]] prefills the CURRENT values; an untouched form sends nothing', () => {
  const dd = (message) => ({ i4GC1YGEVD21afWudGoFJVdnfjJ5XWnCQv: { version: 1, flags: 96, mimetype: 'text/plain', objectdata: { message }, label: 'k' } });
  const svc = (name, status) => JSON.stringify([{ name, status, pricing: [{ currency: 'VRSCTEST', amount: '1' }], turnaround: '1 hour' }]);
  for (const decoded of [
    // the profile route before fix round 2: every write of a key, oldest first, as DataDescriptors
    {
      'agentplatform::agent.status (agent.status)': [dd('active'), dd('inactive')],
      'agentplatform::agent.displayname (agent.displayname)': [dd('Old Name'), dd('New Name')],
      'agentplatform::agent.services (agent.services)': [dd(svc('Retired', 'active')), dd(svc('Current', 'inactive'))],
    },
    // plain values (raw hex decoded to text / JSON)
    {
      'agentplatform::agent.status (agent.status)': ['active', 'inactive'],
      'agentplatform::agent.displayname (agent.displayname)': ['Old Name', 'New Name'],
      'agentplatform::agent.services (agent.services)': [JSON.parse(svc('Retired', 'active')), JSON.parse(svc('Current', 'inactive'))],
    },
  ]) {
    const init = profileFormFromDecoded(decoded);
    assert.equal(init.values.status, 'inactive', 'an inactive sovagent stays inactive');
    assert.equal(init.values.name, 'New Name');
    assert.deepEqual(init.services.map((x) => [x.name, x.status]), [['Current', 'inactive']], 'the current services, their status kept');
    assert.deepEqual(profileUpdateBody(init.values, init.services, init), { error: 'Nothing changed: the form matches your identity.' });
    const edited = profileUpdateBody({ ...init.values, description: 'New text' }, init.services, init);
    assert.deepEqual(edited.body, { kind: 'profile', profile: { description: 'New text' } }, 'nothing else is reverted');
    const svcEdit = profileUpdateBody(init.values, init.services.map((x) => ({ ...x, price: '2' })), init);
    assert.deepEqual(svcEdit.body.services, [{ name: 'Current', status: 'inactive', previousName: 'Current', price: '2', currency: 'VRSCTEST', turnaround: '1 hour' }], 'a retired service stays retired when the list is rewritten');
  }
  // A list field's own JSON list is the value, not a history.
  assert.equal(currentEntry(['code', 'review'], { list: true }).length, 2);
  // A service with settings the form can't show (Task 2 fix round 1, C-1): the edit is sent, never refused; the server
  // carries those settings over the entry on chain (by previousName), and the form lists them as kept.
  const rich = profileFormFromDecoded({ 'agentplatform::agent.services (agent.services)': [{ name: 'API', pricing: [{ currency: 'VRSCTEST', amount: '1' }, { currency: 'VRSCTEST', amount: '1' }], turnaround: '1 hour', serviceType: 'api-endpoint', privateMode: true, sovguard: true, paymentTerms: 'prepay' }] });
  assert.deepEqual(rich.services[0].extraFields, ['serviceType', 'privateMode', 'sovguard', 'paymentTerms', 'more than one price']);
  const richEdit = profileUpdateBody(rich.values, rich.services.map((x) => ({ ...x, price: '3' })), rich);
  assert.equal(richEdit.error, undefined);
  assert.deepEqual(richEdit.body.services, [{ name: 'API', price: '3', currency: 'VRSCTEST', previousName: 'API', turnaround: '1 hour' }]);
  const renamed = profileUpdateBody(rich.values, rich.services.map((x) => ({ ...x, name: 'API v2' })), rich);
  assert.equal(renamed.body.services[0].previousName, 'API', 'a rename names the entry it was');
  assert.deepEqual(profileUpdateBody({ ...rich.values, description: 'x' }, rich.services, rich).body, { kind: 'profile', profile: { description: 'x' } });
});

test('wiring: the inbox offers it for reviews and receipts; the profile page for authorities and the private address; no page builds an identity command itself', () => {
  const inbox = fs.readFileSync('src/pages/InboxPage.jsx', 'utf8');
  assert.match(inbox, /const IDENTITY_WRITE_TYPES = \['review', 'job_record'\];/);
  assert.match(inbox, /<IdentityUpdatePhone[\s\S]*?target=\{\{ inboxId: selectedItem\.id \}\}/);
  const profile = fs.readFileSync('src/pages/ProfilePage.jsx', 'utf8');
  assert.match(profile, /<IdentitySecurityUpdate privateAddress=\{identity\.privateaddress\} onDone=\{fetchIdentity\} \/>/);
  assert.match(profile, /<ProfileSetupForm onDone=\{fetchIdentity\} \/>/);
  assert.doesNotMatch(profile, /updateHint/, 'I-5: no one-key updateidentity template (it wipes the content map)');
  for (const f of ['src/pages/ProfilePage.jsx', 'src/pages/GetIdPage.jsx', 'src/components/ProfileSetupForm.jsx']) {
    assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /updateIdentityCommand\(/, `${f}: no client-built updateidentity (it would replace the content map)`);
  }
  void h;
});
