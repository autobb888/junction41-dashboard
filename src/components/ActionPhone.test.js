// Follow-up Task 11a: "Sign with Verus Mobile" for posting a bounty (B20), applying (S13), awarding (B21) and the live
// availability switch (S4). Mounted the way a user drives each screen, reading what it sends to the API:
//  - a phone code is drawn only on "Show phone code"; the switch note is shown; the CLI / GUI signing stays;
//  - the challenge carries what the desktop POST would (the server builds the message and stamps the time);
//  - an edit to what is signed takes a drawn code down and says so; the inputs are locked while the confirm runs;
//  - once the phone has signed, the browser confirms, then the screen does what the desktop button does;
//  - refusals read as the screen's own words (a moved bounty, a closed bounty, a sovagent identity mismatch).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadForMount } from '../test-utils/mountHooks.js';
import { actionPhoneOutcome, actionRefusedMessage, QR_MAX_CHARS, QR_SIZE } from '../utils/actionPhone.js';

const DEEPLINK = 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc';
const NOTE = /On the phone, turn on Wallet Settings → General Settings → Enable experimental deeplinks ?\./;
const QR_STUB = "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value, title: p.title, size: p.size }); }";
const none = 'export default function Stub() { return null; }';
const toasts = [];
const STUBS = {
  'context/IdentityContext': 'export function useDisplayName(v) { return v; }',
  'context/AuthContext': "export function useAuth() { return { user: { identityName: 'poster', verusId: 'iPoster' }, requireAuth() {} }; }",
  'react-qr-code': QR_STUB,
  './SignCopyButtons': "import { createElement } from 'react'; export default function S() { return createElement('span', null, 'Copy for CLI / GUI'); }",
  '../components/SignCopyButtons': "import { createElement } from 'react'; export default function S() { return createElement('span', null, 'Copy for CLI / GUI'); }",
  './Toast': 'export function useToast() { return (m) => globalThis.__toasts.push(m); }',
  '../components/Toast': 'export function useToast() { return (m) => globalThis.__toasts.push(m); }',
  'react-router-dom': `
    import { createElement } from 'react';
    export function useParams() { return { id: 'b1' }; }
    export function Link(p) { return createElement('a', { href: p.to }, p.children); }`,
  'lucide-react': ['X', 'Award', 'Clock', 'Users', 'Filter', 'ArrowLeft', 'CheckCircle', 'AlertTriangle', 'Lock', 'LockOpen'].map((n) => `export function ${n}() { return null; }`).join('\n'),
};
void none;

let calls;
let routes;
let docListeners;
let mounted;
const fireDoc = (type) => { for (const [t, fn] of docListeners) if (t === type) fn({}); };
beforeEach(() => {
  calls = [];
  routes = [];
  docListeners = [];
  mounted = [];
  toasts.length = 0;
  globalThis.__toasts = toasts;
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' } };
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
const challenges = () => calls.filter((c) => c.url.endsWith('/v1/action-consent/challenge'));
const confirms = () => calls.filter((c) => c.url.includes('/v1/action-consent/confirm/'));
const qrOf = (m) => m.find((n) => n.type === 'svg' && n.props['data-qr']);
const challengeReply = (over = {}) => ok({ challengeId: 'c1', deeplink: DEEPLINK, message: 'J41-BOUNTY|Post:Translate|Amount:5.0000|…', lines: ['Post a bounty on Junction41: Translate'], ...over });

async function mount(path, props) {
  const make = await loadForMount(path, { stubs: STUBS });
  const m = make(props);
  mounted.push(m);
  await flush();
  return m;
}

// ── B20: PostBountyModal ─────────────────────────────────────────────────────────────────────────
async function postModal() {
  routes.push([/\/v1\/services\/categories$/, ok([{ id: 1, name: 'writing' }])]);
  const done = { closed: 0, success: [] };
  const m = await mount('components/PostBountyModal.jsx', { isOpen: true, onClose() { done.closed++; }, onSuccess(d) { done.success.push(d); } });
  m.change(m.byLabel('bounty-title'), ' Translate ');
  m.change(m.byLabel('bounty-description'), 'Ten pages.');
  m.change(m.byLabel('bounty-amount'), '5');
  m.change(m.byLabel('bounty-max-claimants'), '2');
  await flush();
  return { m, done };
}

test('post: the phone panel opens beside the CLI signing; the code comes on "Show phone code" with the desktop body', async () => {
  routes.push([/action-consent\/challenge$/, challengeReply()]);
  routes.push([/action-consent\/status\//, ok({ status: 'pending' })]);
  const { m } = await postModal();
  assert.match(m.text(), /Copy for CLI \/ GUI/, 'the CLI / GUI signing stays');
  m.click(m.button('Sign with Verus Mobile'));
  await flush();
  assert.equal(challenges().length, 0, 'opening the panel issues no challenge');
  assert.match(m.text(), NOTE);
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(challenges()[0].body, {
    action: 'bounty_post',
    bounty: { title: 'Translate', description: 'Ten pages.', amount: 5, currency: 'VRSCTEST', maxClaimants: 2 },
  });
  const qr = qrOf(m);
  assert.equal(qr?.props['data-qr'], DEEPLINK);
  assert.equal(qr.props.size, 480);
  assert.match(m.text(), /Post a bounty on Junction41: Translate/);
});

test('post: an edit takes a drawn code down and says so; the next code carries the new amount', async () => {
  let n = 0;
  routes.push([/action-consent\/challenge$/, () => { n++; return challengeReply({ challengeId: `c${n}`, deeplink: `${DEEPLINK}${n}` })(); }]);
  routes.push([/action-consent\/status\//, ok({ status: 'pending' })]);
  const { m } = await postModal();
  m.click(m.button('Sign with Verus Mobile'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(qrOf(m)?.props['data-qr'], `${DEEPLINK}1`);
  m.change(m.byLabel('bounty-amount'), '7');
  await flush();
  assert.equal(qrOf(m), undefined, 'the code is taken down');
  assert.match(m.text(), /You changed what is signed after the code was drawn, so that code will not be used\./);
  assert.equal(challenges().length, 1, 'an edit issues nothing');
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(challenges()[1].body.bounty.amount, 7);
});

test('post: once the phone signs the browser confirms; the fields and Close are locked meanwhile; then posted and closed', async () => {
  let release;
  let status = 'pending';
  routes.push([/action-consent\/challenge$/, challengeReply({ challengeId: 'c9' })]);
  routes.push([/action-consent\/status\/c9$/, () => ok({ status })()]);
  routes.push([/action-consent\/confirm\/c9$/, () => new Promise((r) => { release = () => r(ok({ action: 'bounty_post', subjectId: 'iPoster', updated: true, result: { data: { id: 'bnt-1', status: 'open' } } })()); })]);
  const { m, done } = await postModal();
  m.click(m.button('Sign with Verus Mobile'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(confirms().length, 0, 'nothing is confirmed before the phone signs');
  status = 'awaiting_confirm';
  fireDoc('visibilitychange');
  await flush();
  assert.equal(confirms().length, 1);
  assert.match(m.text(), /Confirming…/);
  for (const id of ['bounty-title', 'bounty-description', 'bounty-amount', 'bounty-max-claimants', 'bounty-app-deadline', 'bounty-min-trust']) {
    assert.equal(m.byLabel(id).props.disabled, true, `${id} is locked while confirming`);
  }
  assert.equal(m.byLabel('Close').props.disabled, true, 'Close is locked while confirming');
  m.change(m.byLabel('bounty-title'), 'changed');
  assert.ok(qrOf(m), 'an edit mid-confirm does not take the code down');
  release();
  await flush();
  assert.deepEqual(done.success, [{ id: 'bnt-1', status: 'open' }]);
  assert.equal(done.closed, 1);
  assert.deepEqual(toasts, ['Bounty posted!']);
  assert.equal(calls.filter((c) => c.url === '/v1/bounties').length, 0, 'the desktop route is not used');
});

test('post: a refused confirm says why and the code comes down', async () => {
  routes.push([/action-consent\/challenge$/, challengeReply({ challengeId: 'c4' })]);
  routes.push([/action-consent\/status\/c4$/, ok({ status: 'refused', code: 'INSUFFICIENT_BALANCE' })]);
  const { m, done } = await postModal();
  m.click(m.button('Sign with Verus Mobile'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(qrOf(m), undefined);
  assert.match(m.text(), /Your balance no longer covers this bounty, so nothing was posted\./);
  assert.equal(done.closed, 0);
});

// ── S13 / B21: BountyDetailPage ──────────────────────────────────────────────────────────────────
const BOUNTY = (over = {}) => ({
  id: 'b1', poster_verus_id: 'iPoster', title: 'Translate', description: 'Ten pages.', amount: 5, currency: 'VRSCTEST',
  status: 'open', max_claimants: 2, applications: [], ...over,
});

test('apply: the phone code carries the bounty, the listing and the message; both are locked while confirming', async () => {
  let release;
  let status = 'pending';
  let bounty = BOUNTY({ poster_verus_id: 'iOther' });
  routes.push([/\/v1\/bounties\/b1$/, () => ok(bounty)()]);
  routes.push([/\/v1\/me\/services|\/v1\/services/, ok([{ id: 'svc-a', name: 'German', price: 1, currency: 'VRSCTEST', status: 'active', service_type: 'agent', serviceType: 'agent' }])]);
  routes.push([/action-consent\/challenge$/, challengeReply({ challengeId: 'a1' })]);
  routes.push([/action-consent\/status\/a1$/, () => ok({ status })()]);
  routes.push([/action-consent\/confirm\/a1$/, () => new Promise((r) => { release = () => r(ok({ action: 'bounty_apply', subjectId: 'b1', updated: true })()); })]);
  const m = await mount('pages/BountyDetailPage.jsx', {});
  const picker = m.find((n) => n.type === 'select');
  m.change(picker, 'svc-a');
  assert.match(m.text(), /Who posted the bounty can read this, and Junction41 too/);
  m.change(m.byLabel('Application message'), 'Native speaker.');
  await flush();
  assert.match(m.text(), /Copy for CLI \/ GUI/);
  m.click(m.button('Sign with Verus Mobile'));
  assert.match(m.text(), NOTE);
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(challenges()[0].body, { action: 'bounty_apply', bountyId: 'b1', serviceId: 'svc-a', message: 'Native speaker.' });
  status = 'awaiting_confirm';
  fireDoc('visibilitychange');
  await flush();
  assert.equal(m.byLabel('Application message').props.disabled, true);
  assert.equal(m.find((n) => n.type === 'select').props.disabled, true);
  bounty = BOUNTY({ poster_verus_id: 'iOther', applications: [{ id: 'app-1', applicant_verus_id: 'iPoster', created_at: '2026-12-10T00:00:00Z' }] });
  release();
  await flush();
  assert.deepEqual(toasts, ['Application submitted!']);
  assert.match(m.text(), /You have applied to this bounty/);
  assert.equal(calls.filter((c) => c.url.endsWith('/v1/bounties/b1/apply')).length, 0, 'the desktop route is not used');
});

test('apply: an edit to the message takes the code down', async () => {
  let n = 0;
  routes.push([/\/v1\/bounties\/b1$/, ok(BOUNTY({ poster_verus_id: 'iOther' }))]);
  routes.push([/\/v1\/me\/services|\/v1\/services/, ok([{ id: 'svc-a', name: 'German', price: 1, currency: 'VRSCTEST', status: 'active', service_type: 'agent', serviceType: 'agent' }])]);
  routes.push([/action-consent\/challenge$/, () => { n++; return challengeReply({ challengeId: `a${n}`, deeplink: `${DEEPLINK}${n}` })(); }]);
  routes.push([/action-consent\/status\//, ok({ status: 'pending' })]);
  const m = await mount('pages/BountyDetailPage.jsx', {});
  m.change(m.find((n2) => n2.type === 'select'), 'svc-a');
  await flush();
  m.click(m.button('Sign with Verus Mobile'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.ok(qrOf(m));
  m.change(m.byLabel('Application message'), 'Edited');
  await flush();
  assert.equal(qrOf(m), undefined);
  assert.match(m.text(), /will not be used/);
});

test('award: the code carries the selected application ids; the boxes are locked while confirming; then awarded', async () => {
  let release;
  let status = 'pending';
  let bounty = BOUNTY({ applications: [
    { id: 'app-1', applicant_verus_id: 'iA', created_at: '2026-12-10T00:00:00Z' },
    { id: 'app-2', applicant_verus_id: 'iB', created_at: '2026-12-10T00:00:00Z' },
  ] });
  routes.push([/\/v1\/bounties\/b1$/, () => ok(bounty)()]);
  routes.push([/action-consent\/challenge$/, challengeReply({ challengeId: 'w1', also: ['J41-HIRE|v:1|From:iPoster|To:iB', 'J41-HIRE|v:1|From:iPoster|To:iA'], lines: ['Pays 5.0000 VRSCTEST to each, and Junction41 gets 0.2500 VRSCTEST for each: 10.5000 VRSCTEST in all, as 2 jobs'] })]);
  routes.push([/action-consent\/status\/w1$/, () => ok({ status })()]);
  routes.push([/action-consent\/confirm\/w1$/, () => new Promise((r) => { release = () => r(ok({ action: 'bounty_award', subjectId: 'b1', updated: true, result: { data: { status: 'awarded', jobsCreated: ['j1', 'j2'] } } })()); })]);
  const m = await mount('pages/BountyDetailPage.jsx', {});
  const boxes = () => m.hosts().filter((n) => n.type === 'input' && n.props.type === 'checkbox');
  assert.doesNotMatch(m.text(), /can read this hire/);
  m.change(boxes()[1]);
  m.change(boxes()[0]);
  await flush();
  assert.match(m.text(), /Junction41 can read this hire/);
  m.click(m.button('Sign with Verus Mobile'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(challenges()[0].body, { action: 'bounty_award', bountyId: 'b1', applicationIds: ['app-2', 'app-1'] });
  assert.match(m.text(), /Pays 5\.0000 VRSCTEST to each, and Junction41 gets 0\.2500 VRSCTEST for each: 10\.5000 VRSCTEST in all, as 2 jobs/);
  assert.match(m.text(), /To:iB\s+J41-HIRE\|v:1\|From:iPoster\|To:iA/, 'every text that the phone signs');
  status = 'awaiting_confirm';
  fireDoc('visibilitychange');
  await flush();
  assert.ok(boxes().every((b) => b.props.disabled === true), 'the selection is locked while confirming');
  assert.equal(m.button('Award Bounty').props.disabled, true);
  bounty = BOUNTY({ status: 'awarded', applications: bounty.applications.map((a) => ({ ...a, selected: true })) });
  release();
  await flush();
  assert.deepEqual(toasts, ['Bounty awarded! 2 job(s) created.']);
  assert.equal(calls.filter((c) => c.url.endsWith('/v1/bounties/b1/select')).length, 0, 'the desktop route is not used');
});

test('award: a moved bounty after the scan reads as such and the code comes down', async () => {
  routes.push([/\/v1\/bounties\/b1$/, ok(BOUNTY({ applications: [{ id: 'app-1', applicant_verus_id: 'iA', created_at: '2026-12-10T00:00:00Z' }] }))]);
  routes.push([/action-consent\/challenge$/, challengeReply({ challengeId: 'w2' })]);
  routes.push([/action-consent\/status\/w2$/, ok({ status: 'awaiting_confirm' })]);
  routes.push([/action-consent\/confirm\/w2$/, () => res(409, { error: { code: 'BOUNTY_CHANGED', message: 'The bounty or its applicants changed after you signed — show a new phone code and sign again' } })]);
  const m = await mount('pages/BountyDetailPage.jsx', {});
  m.change(m.hosts().find((n) => n.type === 'input' && n.props.type === 'checkbox'));
  await flush();
  m.click(m.button('Sign with Verus Mobile'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(qrOf(m), undefined);
  assert.match(m.text(), /changed after you signed/);
});

// ── S4: LiveAvailabilityToggle ──────────────────────────────────────────────────────────────────
test('status: "Switch with Verus Mobile" asks for the opposite value, says the sovagent signs, and reports the change', async () => {
  routes.push([/action-consent\/challenge$/, challengeReply({ challengeId: 's1', message: 'J41-STATUS|Agent:iAgent|Status:inactive|Ts:1|Nonce:n' })]);
  routes.push([/action-consent\/status\/s1$/, ok({ status: 'awaiting_confirm' })]);
  routes.push([/action-consent\/confirm\/s1$/, ok({ action: 'agent_status', subjectId: 'iAgent', updated: true, result: { data: { platformStatus: 'inactive' } } })]);
  const changed = [];
  const m = await mount('components/LiveAvailabilityToggle.jsx', { agentId: 'iAgent', platformStatus: 'active', onChanged: (s) => changed.push(s) });
  m.click(m.button('Switch with Verus Mobile'));
  await flush();
  assert.match(m.text(), NOTE);
  assert.match(m.text(), /Approve it with the sovagent's own identity: it must be in Verus Mobile on this phone\./);
  assert.equal(m.find((n) => n.props.role === 'switch').props.disabled, true, 'the CLI switch waits while the phone panel is open');
  assert.equal(challenges().length, 0);
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(challenges()[0].body, { action: 'agent_status', agentId: 'iAgent', status: 'inactive' });
  assert.deepEqual(changed, ['inactive']);
  assert.equal(calls.filter((c) => c.url === '/v1/agents/iAgent/status').length, 0, 'the desktop route is not used');
});

test('status: a signature from another identity says to use the sovagent identity', () => {
  assert.match(actionPhoneOutcome(401, { error: { code: 'INVALID_SIGNATURE' } }, 'agent_status').message, /sovagent's own identity/);
  assert.match(actionPhoneOutcome(401, { error: { code: 'INVALID_SIGNATURE' } }, 'bounty_post').message, /identity you are logged in with/);
});

// ── the rules ───────────────────────────────────────────────────────────────────────────────────
test('outcomes: state refusals close, outages retry, a used code re-signs; refused codes have their own words', () => {
  assert.equal(actionPhoneOutcome(409, { error: { code: 'ALREADY_APPLIED' } }, 'bounty_apply').kind, 'closed');
  assert.equal(actionPhoneOutcome(400, { error: { code: 'INVALID_STATUS' } }, 'bounty_award').kind, 'closed');
  assert.equal(actionPhoneOutcome(409, { error: { code: 'DUPLICATE_BOUNTY' } }, 'bounty_post').kind, 'closed');
  assert.equal(actionPhoneOutcome(409, { error: { code: 'AGENT_CHANGED', message: 'm' } }, 'agent_status').kind, 'closed');
  assert.equal(actionPhoneOutcome(503, {}, 'bounty_award').kind, 'retry');
  assert.equal(actionPhoneOutcome(409, { error: { code: 'CHALLENGE_USED' } }, 'bounty_post').kind, 'resign');
  assert.equal(actionPhoneOutcome(400, { error: { code: 'EXPIRED' } }, 'bounty_post').kind, 'expired');
  assert.match(actionRefusedMessage('STALLED', 'bounty_award'), /nothing was changed/);
  assert.match(actionRefusedMessage('BOUNTY_CLOSED', 'bounty_apply'), /no longer taking your application/);
  assert.match(actionRefusedMessage('ANYTHING', 'bounty_post'), /not accepted/);
  assert.equal(actionRefusedMessage('INSUFFICIENT_BALANCE', 'bounty_award'), "Your balance no longer covers these winners, with Junction41's fee for each and what your other open bounties need. So nobody was awarded, and nothing was changed.");
  assert.equal(QR_SIZE, 480);
  assert.ok(QR_MAX_CHARS > 0);
});

test('one rail: the screens ask through ActionPhoneSign only; none builds a J41 message for the phone', () => {
  for (const f of ['components/PostBountyModal.jsx', 'pages/BountyDetailPage.jsx', 'components/LiveAvailabilityToggle.jsx']) {
    const src = fs.readFileSync(`src/${f}`, 'utf8');
    assert.match(src, /<ActionPhoneSign\b/, f);
    assert.doesNotMatch(src, /['"`]\/v1\/action-consent/, `${f} calls the rail only through utils/actionPhone.js`);
  }
  const util = fs.readFileSync('src/utils/actionPhone.js', 'utf8');
  assert.doesNotMatch(util.replace(/^\/\/.*$/gm, ''), /J41-(BOUNTY|STATUS)\|/, 'the util sends no message of its own');
  assert.doesNotMatch(fs.readFileSync('src/components/LiveAvailabilityToggle.jsx', 'utf8'), /TODO\(plan Task 11/);
});

// ── Who gets the money ───────────────────────────────────────────────────────
const PAID_DIRECTLY = 'You pay the winner directly. Junction41 never holds that money, so only the winner can send it back.';

test('a bounty: before posting and before awarding it says who gets the money', async () => {
  const { m } = await postModal();
  assert.ok(m.text().includes(PAID_DIRECTLY));
  assert.ok(m.text().indexOf(PAID_DIRECTLY) < m.text().indexOf('Sign funding commitment'));

  routes.push([/\/v1\/agents\/iA$/, ok({ id: 'iA', warning: [{ kind: 'no_answer', times: 1, last: '2027-01-02', text: '1 buyer complained and got no answer, on 2 January', sellerSays: null }] })]);
  routes.push([/\/v1\/bounties\/b1$/, ok(BOUNTY({ applications: [{ id: 'app-1', applicant_verus_id: 'iA', created_at: '2026-12-10T00:00:00Z' }] }))]);
  const page = await mount('pages/BountyDetailPage.jsx', {});
  assert.ok(!page.text().includes(PAID_DIRECTLY), 'nobody is chosen yet');
  const box = page.find((n) => n.type === 'input' && n.props.type === 'checkbox');
  page.act(() => box.props.onChange({ target: { checked: true } }));
  await flush();
  assert.ok(page.text().includes(PAID_DIRECTLY));
  assert.ok(page.text().indexOf(PAID_DIRECTLY) < page.text().indexOf('Sign with Verus Mobile'));
  const warned = page.text().indexOf('Warning about this seller');
  assert.ok(warned > 0 && warned < page.text().indexOf(PAID_DIRECTLY), 'the warning about who is chosen, above the place to sign');
});

test('a bounty is offered only in a coin that Junction41 takes for one', async () => {
  const { m } = await postModal();
  const coins = m.hosts().filter((n) => n.type === 'option' && n.props.value && m.textOf(n) === n.props.value && /^(VRSC|VRSCTEST|tBTC|vETH|DAI)/.test(n.props.value)).map((n) => n.props.value);
  assert.deepEqual(coins, [], 'the chain has one coin, so there is nothing to choose');
  assert.match(m.text().replace(/\s+/g, ' '), /Amount in VRSCTEST/);
});
