// The list of jobs: the states in words, and what a seller has to do about a refund or a rework (findings website-2, -4, -5).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'context/AuthContext': "export function useAuth() { return { user: { identityName: 'me', verusId: 'iMe' } }; }",
  'react-router-dom': "import { createElement } from 'react'; export function Link(p) { return createElement('a', { href: p.to }, p.children); } export function Navigate() { return null; }",
  '../components/ResolvedId': none, '../components/JobStepper': none, '../components/CopyButton': none,
  '../components/SignCopyButtons': none, '../components/DisputeModal': none,
  '../components/DeliveryPanel': "export default function DeliveryPanel() { return 'DELIVERY PANEL'; }",
  '../components/Skeleton': "export function SkeletonList() { return 'LOADING'; } export function EmptyState(p) { return p.title; }",
  '../hooks/usePageTitle': 'export default function usePageTitle() {}',
};

let calls, mounted, answer;
beforeEach(() => {
  calls = []; mounted = [];
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' } };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
  answer = () => [404, {}];
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url).replace(/^.*(?=\/v1)/, '');
    calls.push({ path, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : undefined });
    const [status, body] = await answer(path);
    return new Response(JSON.stringify(body), { status });
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };

const row = (over = {}) => ({
  id: 'job-0001-abcd', jobHash: 'h', status: 'in_progress', buyerVerusId: 'iBuyer', sellerVerusId: 'iMe', description: 'Write a poem',
  amount: 5, currency: 'VRSCTEST', timestamps: { created: '2026-12-01T00:00:00Z', requested: '2026-12-01T00:00:00Z' },
  payment: { verified: true, txid: 't', platformFeeTxid: 'f' }, ...over,
});
const listOf = (rows, meta) => (path) => (/\/v1\/me\/jobs\?/.test(path) ? [200, { data: rows, meta: meta ?? { asBuyer: {}, asSeller: { [rows[0]?.status]: rows.length } } }] : [404, {}]);
async function list() {
  const m = (await loadForMount('pages/JobsPage.jsx', { stubs: STUBS }))({});
  mounted.push(m);
  await flush();
  return m;
}
const open = (m) => m.click(m.find((n) => n.props?.role === 'button' && n.props['aria-expanded'] === false));

test('a refund that is owed has its words, its filter, and for the seller the way to pay it', async () => {
  for (const [status, words] of [['defaulted', 'refund owed'], ['attach_failed', 'never started, refund owed']]) {
    answer = listOf([row({ status })]);
    const m = await list();
    assert.match(m.text(), new RegExp(`${words}.*Write a poem`), status);
    assert.doesNotMatch(m.text(), /attach.failed |defaulted/);
    open(m);
    assert.match(m.text(), /Pay the refund/, status);
    assert.ok(m.find((n) => n.type === 'option' && n.props.value === status), 'one state for each choice: the server filters a list of them after its limit');
    answer = listOf([row({ status, buyerVerusId: 'iMe', sellerVerusId: 'iSeller' })]);
    const b = await list();
    open(b);
    assert.doesNotMatch(b.text(), /Pay the refund/, 'the buyer pays none');
  }
});

test('an accepted rework can be delivered from the list too, once it is paid', async () => {
  answer = listOf([row({ status: 'rework', reworkInvoice: null })]);
  const m = await list();
  open(m);
  m.click(m.button('Deliver Again'));
  assert.match(m.text(), /DELIVERY PANEL/);
  answer = listOf([row({ status: 'rework', reworkInvoice: { extensionId: 'e', amount: 1, status: 'approved' } })]);
  const unpaid = await list();
  open(unpaid);
  assert.doesNotMatch(unpaid.text(), /Deliver Again/);
  assert.match(unpaid.text(), /Waiting for the buyer to pay for the rework/);
});
