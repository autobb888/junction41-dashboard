// Task 7 fix round 1 (m-6, audit B5): the Jobs list's own "Confirm Complete" gets the same phone path as the job page:
// "Confirm with Verus Mobile" beside it opens the same panel (CompletePhoneSign.jsx), so a buyer with only Verus Mobile
// can confirm from the list too.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const DEEPLINK = 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc';
const QR_STUB = "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value, title: p.title }); }";
const none = 'export default function Stub() { return null; }';
const STUBS = {
  'context/AuthContext': "export function useAuth() { return { user: { identityName: 'buyer', verusId: 'iBuyer' } }; }",
  'react-router-dom': "export function Link(p) { return null; } export function Navigate() { return null; }",
  'react-qr-code': QR_STUB,
  '../components/ResolvedId': none, '../components/JobStepper': none, '../components/CopyButton': none,
  '../components/SignCopyButtons': none, '../components/DisputeModal': none, '../components/DeliveryPanel': none,
  '../components/Skeleton': 'export function SkeletonList() { return null; } export function EmptyState() { return null; }',
  '../hooks/usePageTitle': 'export default function usePageTitle() {}',
};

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

const listed = (status) => ({
  id: 'job-0001-abcd', jobHash: 'hash-1', status, buyerVerusId: 'iBuyer', sellerVerusId: 'iSeller', description: 'Write a poem',
  amount: 5, currency: 'VRSCTEST', timestamps: { created: '2026-12-01T00:00:00Z' },
  payment: { verified: true, txid: 't', platformFeeTxid: 'f' },
});

async function mountList(status, over = {}) {
  routes.push([/\/v1\/me\/jobs\?/, () => res(200, { data: [{ ...listed(status), ...over }], meta: { asBuyer: { [status]: 1 }, asSeller: {} } })]);
  const mount = await loadForMount('pages/JobsPage.jsx', { stubs: STUBS });
  const m = mount({});
  mounted.push(m);
  await flush();
  // Open the card.
  const header = m.find((n) => n.props && n.props.role === 'button' && n.props['aria-expanded'] === false);
  m.click(header);
  return m;
}

test('a delivered job in the list: "Confirm with Verus Mobile" opens the phone panel, and the code is the phone path', async () => {
  routes.push([/complete-consent\/challenge$/, ok({ challengeId: 'c1', deeplink: DEEPLINK, completionMessage: 'J41-COMPLETE|Job:hash-1|…', reviewMessage: null })]);
  routes.push([/complete-consent\/status\/c1$/, ok({ status: 'pending' })]);
  const m = await mountList('delivered');
  assert.match(m.text(), /Confirm Complete/);
  m.click(m.button('Confirm with Verus Mobile'));
  assert.match(m.text(), /Confirm complete with Verus Mobile 1\.1/);
  assert.doesNotMatch(m.text(), /Sign to complete/, 'not the command-line panel');
  m.click(m.button('Show phone code'));
  await flush();
  const asked = calls.filter((c) => c.url.endsWith('/v1/jobs/complete-consent/challenge'));
  assert.equal(asked.length, 1);
  assert.deepEqual(asked[0].body, { jobId: 'job-0001-abcd' });
  assert.ok(m.find((n) => n.type === 'svg' && n.props['data-qr'] === DEEPLINK));
  m.click(m.button('Cancel'));
  assert.doesNotMatch(m.text(), /Confirm complete with Verus Mobile/);
});

test('once confirmed from the list, the panel closes and the list reloads', async () => {
  routes.push([/complete-consent\/challenge$/, ok({ challengeId: 'c2', deeplink: DEEPLINK, completionMessage: 'J41-COMPLETE|…', reviewMessage: null })]);
  routes.push([/complete-consent\/status\/c2$/, ok({ status: 'awaiting_confirm' })]);
  routes.push([/complete-consent\/confirm\/c2$/, ok({ job: { id: 'job-0001-abcd', status: 'completed' }, review: null, updated: true })]);
  const m = await mountList('delivered');
  const loads = () => calls.filter((c) => /\/v1\/me\/jobs\?/.test(c.url)).length;
  const before = loads();
  m.click(m.button('Confirm with Verus Mobile'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.equal(calls.filter((c) => c.url.endsWith('/v1/jobs/complete-consent/confirm/c2')).length, 1);
  assert.equal(loads(), before + 1, 'the list reloads');
});

test('other statuses and the seller do not get the phone button', async () => {
  for (const status of ['in_progress', 'completed', 'disputed']) {
    routes.length = 0;
    const m = await mountList(status);
    assert.doesNotMatch(m.text(), /Confirm with Verus Mobile/, status);
  }
});

test('a dataset hire in the list says which rows of which dataset', async () => {
  const m = await mountList('in_progress', { description: 'Paid rows from this listing.', datasetTerms: { v: 2, datasetId: 'orchard-2026', where: [{ field: 'color', op: 'eq', value: 'red' }] } });
  assert.match(m.text(), /Rows of orchard-2026 where color is red/);
  assert.doesNotMatch(m.text(), /Paid rows from this listing/);
});

test('a delivered dataset hire in the list: open the rows before you confirm; the buttons stay', async () => {
  const m = await mountList('delivered', { serviceType: 'dataset', datasetTerms: { v: 1, q: 'red' } });
  assert.match(m.text(), /Open any rows before you confirm: confirming ends this hire and closes them\. Its page says if there are any, and how to open them\./);
  assert.match(m.text(), /Confirm Complete/);
  m.click(m.button('Confirm with Verus Mobile'));
  assert.match(m.text(), /Open any rows before you confirm/);
  routes.length = 0;
  assert.doesNotMatch((await mountList('delivered')).text(), /any rows/);
});

test('something rented that runs, in the list: what the yes does stands there first, its buttons say it, and they don\'t come first', async () => {
  for (const [serviceType, ends, now, phone, scan] of [
    ['gpu-rental', /If you end the rental now, what is left of the time isn't paid back/, 'End the rental now', 'End it with Verus Mobile', /One scan ends the rental\./],
    ['api-endpoint', /If you stop using the model, this hire ends/, 'Stop using the model', 'Stop with Verus Mobile', /One scan ends your use of the model\./],
  ]) {
    routes = [];
    const m = await mountList('delivered', { serviceType });
    assert.match(m.text(), ends);
    assert.match(m.button(now).props.className, /btn-secondary/);
    const names = m.hosts().filter((n) => n.type === 'button').map((n) => m.textOf(n).trim());
    assert.ok(names.indexOf('Dispute') < names.indexOf(now) && !names.includes('Confirm Complete'), names.join());
    m.click(m.button(phone));
    assert.match(m.text(), scan);
    m.unmount();
  }
  routes = [];
  const work = await mountList('delivered');
  assert.doesNotMatch(work.text(), /rental|stop using/);
});

test('the time to complain is over: the list offers the yes and no dispute, and says so', async () => {
  const buttons = (m) => m.hosts().filter((n) => n.type === 'button').map((n) => m.textOf(n).trim());
  for (const serviceType of ['gpu-rental', 'agent']) {
    for (const [left, isOver] of [[-60_000, true], [60_000, false]]) {
      routes = [];
      const m = await mountList('delivered', { serviceType, reviewWindowExpiresAt: new Date(Date.now() + left).toISOString() });
      assert.equal(buttons(m).includes('Dispute'), !isOver, `${serviceType} ${left}`);
      assert.ok(buttons(m).includes(serviceType === 'gpu-rental' && !isOver ? 'End the rental now' : 'Confirm Complete'));
      assert.equal(/The time is over\. If you do nothing, this hire ends by itself\./.test(m.text()), isOver);
      if (isOver) assert.doesNotMatch(m.text(), /If you end the rental/);
      m.unmount();
    }
  }
  routes = [];
  const coming = await mountList('delivered', { serviceType: 'gpu-rental', reviewWindowExpiresAt: new Date(Date.now() - 60_000).toISOString(), extensionsAwaitingConfirmation: [{ extensionId: 'e', status: 'approved', legsRecorded: { agent: true, fee: true } }] });
  assert.match(coming.text(), /Your payment for more time is on its way\. The rental goes on once it is confirmed\./);
  assert.match(coming.text(), /If you end the rental now/);
  assert.doesNotMatch(coming.text(), /time is over\. If you do nothing/);
  assert.ok(!buttons(coming).includes('Dispute'));
});
