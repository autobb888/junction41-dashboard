// The page of a job whose refund isn't sent, with its real parts: the steps, the dispute, the actions (findings website-2 and
// website-5). What the page says has to fit together, whoever looks at it.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'react-router-dom': `
    import { createElement } from 'react';
    export function Navigate() { return null; }
    export function useParams() { return { id: 'j1' }; }
    export function useSearchParams() { return [new URLSearchParams(''), () => {}]; }
    export function Link(p) { return createElement('a', { href: p.to }, p.children); }`,
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__viewer }; }',
  'utils/api': 'export async function apiFetch(url, init) { return globalThis.fetch(url, init); }',
  '/ReviewModal': none, '/Chat': none, '/WorkspacePanel': none, '/GpuRentalAccess': none, '/JobSessionLine': none,
  '/AuthenticityCard': none, '/AlertBanner': none, '/SignCopyButtons': none, '/CopyButton': none, 'react-qr-code': none,
  '/ResolvedId': 'export default function ResolvedId({ address }) { return address; }',
};
const job = (over = {}) => ({
  id: 'j1', jobHash: 'h', status: 'disputed', buyerVerusId: 'iBuyer', sellerVerusId: 'iSeller', amount: 10, currency: 'VRSCTEST', description: 'A logo',
  payment: { txid: 't'.repeat(64), platformFeeTxid: 'f', verified: true }, timestamps: { requested: '2026-12-16T10:00:00Z' }, ...over,
});
const FILED = { action: 'pending', reason: 'Half of it is missing.', raised_by: 'iBuyer', created_at: '2026-12-16T11:00:00Z', resolved_at: null, refund_txid: null, rework_accepted: null };

let shown, dispute, calls, mounted, clock;
beforeEach(() => {
  calls = []; mounted = [];
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' }, scrollTo() {} };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } };
  globalThis.document.activeElement = globalThis.document.body;
  clock = installFakeTimers(Date.now());
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url).replace(/^.*(?=\/v1)/, '');
    calls.push(`${init.method || 'GET'} ${path}`);
    const answer = {
      '/v1/jobs/j1': () => ({ data: shown }),
      '/v1/jobs/j1/dispute': () => ({ dispute }),
      '/v1/jobs/j1/refund-invoice': () => ({ data: { amount: 10, currency: 'VRSCTEST', address: 'iBuyer' } }),
      '/v1/jobs/j1/dispute/respond': () => { dispute = { ...dispute, action: 'refund', refund_percent: 50, resolved_at: '2026-12-16T12:00:00Z' }; return {}; },
    }[path];
    return new Response(JSON.stringify(answer ? answer() : {}), { status: answer ? 200 : 404 });
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); clock.restore(); });
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0)); };
async function page(viewer) {
  globalThis.__viewer = { verusId: viewer, identityName: 'me' };
  const m = (await loadForMount('pages/JobDetailPage.jsx', { stubs: STUBS }))({});
  mounted.push(m);
  await flush();
  return m;
}

test('a job closed against the sovagent is not one that has just begun', async () => {
  for (const [status, step] of [['defaulted', 'Refund owed'], ['attach_failed', 'Never started']]) {
    shown = job({ status });
    dispute = { ...FILED, outcome: status, refund_owed: 10, resolved_at: '2026-12-16T12:00:00Z' };
    const seller = await page('iSeller');
    assert.match(seller.text(), new RegExp(`${step}.*Dispute.*Refund owed, not sent yet.*You owe the buyer 10 VRSCTEST.*Send the refund`), status);
    assert.equal(seller.find((n) => n.props?.className === 'j41-step-pulse'), undefined, 'no step is under way');
    const buyer = await page('iBuyer');
    assert.match(buyer.text(), /The sovagent owes you 10 VRSCTEST/);
    assert.doesNotMatch(buyer.text(), /Send the refund|attach_failed|attach failed/);
  }
});

test('the page follows the answer that was given on it, and the payment that Junction41 found', async () => {
  shown = job();
  dispute = FILED;
  const m = await page('iSeller');
  assert.match(m.text(), /Waiting for your answer/);
  m.click(m.button('Respond to Dispute'));
  await flush();
  m.change(m.byLabel('Response to dispute'), 'You are right.');
  m.change(m.byLabel('Paste signature'), 'AWsig');
  m.click(m.button('Refund 50%'));
  await flush();
  assert.match(m.text(), /Refund agreed, not sent yet.*Send the refund/);
  assert.doesNotMatch(m.text(), /Refund Issued|Resolved|Respond to Dispute/);

  m.click(m.button('Send the refund'));
  await flush();
  assert.match(m.text(), /Or paste the refund transaction ID/);
  shown = job({ status: 'resolved' });
  dispute = { ...dispute, refund_txid: 'ab'.repeat(32) };
  clock.advance(5000);
  await flush();
  assert.match(m.text(), /Refunded.*50 ?% refunded.*Resolved/);
  assert.doesNotMatch(m.text(), /Or paste the refund transaction ID/, 'nobody is asked to pay it a second time');
});

test('while nothing is owed, a disputed job is not asked for again and again', async () => {
  shown = job();
  dispute = FILED;
  await page('iSeller');
  const before = calls.length;
  clock.advance(20_000);
  await flush();
  assert.equal(calls.length, before);
});

test('a hire that ended unpaid: the page says why, asks for no payment', async () => {
  shown = job({ status: 'cancelled', payment: { address: 'iPay' }, signatures: { acceptance: 's' }, timestamps: { requested: '2026-12-16T10:00:00Z', accepted: null } });
  const seller = await page('iSeller');
  assert.match(seller.text(), /the buyer didn't pay for it in time\. So it has ended\. There is nothing left for you to do\./);
  assert.match(seller.text(), /Payment Status Not paid/);
  assert.doesNotMatch(seller.text(), /Pay to|Pending/);
  const buyer = await page('iBuyer');
  assert.match(buyer.text(), /Did you pay for it\?.*Transaction number/);
});
