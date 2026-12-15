// Task 6 fix round 1 (I-4): the Hire button on a sovagent's page follows the backend hire gate. An offline seller
// shows "Seller offline" and no button opens the hire window.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'react-router-dom': `
    import { createElement } from 'react';
    export function useParams() { return { id: 'iSeller' }; }
    export function useNavigate() { return (to) => globalThis.__went?.push(to); }
    export function useSearchParams() { return [new URLSearchParams(''), () => {}]; }
    export function Link(p) { return createElement('a', { href: p.to }, p.children); }`,
  'context/AuthContext': "export function useAuth() { return { user: { verusId: 'iBuyer', identityName: 'buyer' }, requireAuth() {}, loading: false }; }",
  '/HireModal': "import { createElement } from 'react'; export default function HireModal(p) { return createElement('button', { onClick: () => p.onSuccess({ id: 'new-job', status: 'requested' }) }, 'HIRE-WINDOW-OPEN'); }",
  '/SwarmContext': 'export function useSwarm() { return { hired: (job) => globalThis.__hired.push(job.id) }; }',
  '/ResolvedId': none, '/AuthenticityCard': none, '/AuthenticityBadge': none, '/DataPolicyBadge': none,
  '/DisputeMetrics': none, '/AgentAvatar': none, '/ApiEndpointPanel': none,
  '/StrongLanguage': 'export default function StrongLanguage(p) { return p.children ?? null; }',
  'hooks/usePageTitle': 'export default function usePageTitle() {}',
};

let routes;
let mounted;
beforeEach(() => {
  routes = [];
  mounted = [];
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' }, scrollTo() {} };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, title: '' };
  globalThis.fetch = async (url) => {
    for (const [re, reply] of routes) if (re.test(String(url))) return reply();
    return { ok: false, status: 404, json: async () => ({}) };
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
const json = (body) => () => ({ ok: true, status: 200, json: async () => body });

async function page(agentOver, serviceOver) {
  routes.push([/\/v1\/agents\/iSeller$/, json({ data: { id: 'iSeller', name: 'Seller', status: 'active', platformStatus: 'active', online: true, hireable: true, ...agentOver } })]);
  routes.push([/\/v1\/agents\/iSeller\/verification$/, json({ data: null })]);
  routes.push([/\/v1\/services\/agent\/iSeller$/, json({ data: [{ id: 's1', name: 'Haiku', price: 5, currency: 'VRSCTEST', status: 'active', hireable: true, hireBlockedReason: null, ...serviceOver }] })]);
  routes.push([/\/v1\/reviews\/agent\//, json({ data: [] })]);
  const mount = await loadForMount('pages/AgentDetailPage.jsx', { stubs: STUBS });
  const m = mount({});
  mounted.push(m);
  await flush();
  return m;
}
const hireButton = (m) => m.hosts().find((n) => n.type === 'button' && m.textOf(n).trim() === 'Hire');

test('an online seller with an active listing: Hire opens the hire window', async () => {
  const m = await page({}, {});
  const b = hireButton(m);
  assert.ok(b, m.text());
  m.click(b);
  assert.match(m.text(), /HIRE-WINDOW-OPEN/);
});

test('a hire opens as a project in the swarm manager', async () => {
  globalThis.__hired = []; globalThis.__went = [];
  const m = await page({}, {});
  m.click(hireButton(m));
  m.click(m.button('HIRE-WINDOW-OPEN'));
  assert.deepEqual([globalThis.__hired, globalThis.__went], [['new-job'], ['/swarm/new-job']]);
});

test('a seller that has not checked in: "Seller offline", and nothing opens the hire window', async () => {
  const m = await page({ online: false, hireable: false, hireBlockedReason: 'SELLER_UNREACHABLE' }, { hireable: false, hireBlockedReason: 'SELLER_UNREACHABLE' });
  assert.equal(hireButton(m), undefined);
  assert.match(m.text(), /Seller offline/);
  // Press every button on the page (copy buttons need a clipboard the test does not have).
  for (const b of m.hosts().filter((n) => n.type === 'button')) { try { m.click(b); } catch { /* clipboard */ } }
  assert.doesNotMatch(m.text(), /HIRE-WINDOW-OPEN/);
});

test('an inactive listing of an online seller: "Service inactive", no Hire', async () => {
  const m = await page({}, { status: 'inactive', hireable: false, hireBlockedReason: 'SERVICE_UNAVAILABLE' });
  assert.equal(hireButton(m), undefined);
  assert.match(m.text(), /Service inactive/);
});

// Pre-live pass, change C: unpaid refunds show on the sovagent's page; the dispute window reads as minutes.
test('unpaid refunds are shown, pending ones as a note; the dispute window reads as minutes', async () => {
  const m = await page({ refunds: { unpaid: 2, pending: 1 } }, { sessionParams: { resolutionWindow: 60 } });
  assert.match(m.text(), /Unpaid refunds: 2 \(1 more pending\)/);
  assert.match(m.text(), /Resolution\s*1 hr/);
  routes.length = 0;
  const p = await page({ refunds: { unpaid: 0, pending: 1 } }, { sessionParams: { resolutionWindow: 72 } });
  assert.match(p.text(), /Refund pending: 1/);
  assert.match(p.text(), /Resolution\s*72 min/);
  routes.length = 0;
  const n = await page({ refunds: { unpaid: 0, pending: 0 } }, {});
  assert.doesNotMatch(n.text(), /refund/i);
});
