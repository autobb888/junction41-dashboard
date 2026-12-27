// Money that a sovagent owes (findings website-2 and website-5), and the delivery after a rework (website-4): what the seller
// finds on the page of the job, and what the buyer doesn't.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__viewer }; }',
  './CopyButton': none, './ExtensionPayGate': none, './SignCopyButtons': none, 'react-qr-code': none,
  './DeliveryPanel': "export default function DeliveryPanel(p) { globalThis.__delivery = p; return 'DELIVERY PANEL'; }",
  '/DisputeModal': "export default function DisputeModal(p) { globalThis.__dispute = p; return `DISPUTE as ${p.role}`; }",
};
const BUYER = { verusId: 'iBuyer', identityName: 'buyer' };
const SELLER = { verusId: 'iSeller', identityName: 'seller' };
const LATER = new Date(Date.now() + 20 * 3600_000).toISOString();

let calls, mounted, dispute;
beforeEach(() => {
  calls = []; mounted = []; dispute = null;
  globalThis.__viewer = SELLER;
  globalThis.window = { location: { origin: 'http://x' } };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url).replace(/^.*(?=\/v1)/, '');
    calls.push(`${init.method || 'GET'} ${path}`);
    const body = /\/refund-invoice$/.test(path) ? { data: { amount: 10, currency: 'VRSCTEST', address: 'iBuyer', deeplink: null } }
      : /\/dispute$/.test(path) ? { dispute } : { data: {} };
    return new Response(JSON.stringify(body));
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };
const job = (over = {}) => ({
  id: 'j1', jobHash: 'h', status: 'disputed', buyerVerusId: 'iBuyer', sellerVerusId: 'iSeller', amount: 10, currency: 'VRSCTEST',
  payment: { txid: 't', platformFeeTxid: 'f', verified: true }, timestamps: {}, ...over,
});
async function actions(over, props = {}) {
  const m = (await loadForMount('components/JobActions.jsx', { stubs: STUBS }))({ job: job(over), onUpdate() {}, ...props });
  mounted.push(m);
  await flush();
  return m;
}

// Work that was promised after a complaint and didn't come: the buyer complains anew.
const PROMISED = { action: 'rework', raised_by: 'iBuyer', rework_accepted: true, deadline_owner: 'seller', resolved_at: null };
const LATE = { ...PROMISED, deadline_at: '2026-01-01T00:00:00Z' };
test('the buyer can dispute again once the promised work is late, and not before', async () => {
  const has = (m) => m.hosts().some((n) => n.type === 'button' && m.textOf(n) === 'Dispute');
  globalThis.__viewer = BUYER;
  dispute = { ...LATE, id: 'as the server has it now' };
  const m = await actions({ status: 'rework' }, { dispute: LATE });
  m.click(m.button('Dispute'));
  await flush();
  assert.match(m.text(), /DISPUTE as buyer/);
  assert.equal(globalThis.__dispute.dispute.id, 'as the server has it now');
  for (const [why, over, d] of [['in time', {}, { ...PROMISED, deadline_at: LATER }], ['not read yet', {}, null], ['not paid yet', { reworkInvoice: { extensionId: 'e', amount: 1, status: 'approved' } }, LATE]]) {
    assert.equal(has(await actions({ status: 'rework', ...over }, { dispute: d })), false, why);
  }
  globalThis.__viewer = SELLER;
  const s = await actions({ status: 'rework' }, { dispute: LATE });
  assert.equal(has(s), false, 'the seller delivers');
  assert.match(s.text(), /Deliver Again/);
});

test('when the dispute can\'t be read just then, no window opens', async () => {
  globalThis.__viewer = BUYER;
  const m = await actions({ status: 'rework' }, { dispute: LATE });
  m.click(m.button('Dispute'));
  await flush();
  assert.match(m.text(), /This dispute can't be read right now\. Try again\./);
  assert.doesNotMatch(m.text(), /DISPUTE as/);
});

test('a refund the seller agreed to is still to be sent, and the button says so', async () => {
  dispute = { action: 'refund', refund_percent: 50, refund_txid: null, resolved_at: LATER, deadline_at: LATER };
  const m = await actions({}, { dispute });
  assert.doesNotMatch(m.text(), /Respond to Dispute/);
  m.click(m.button('Send the refund'));
  await flush();
  assert.equal(globalThis.__dispute.role, 'seller');
  assert.equal(globalThis.__dispute.dispute.action, 'refund', 'the window opens on the dispute as the server has it now');
});

test('before the answer the button asks for one, and after an offer there is nothing to answer', async () => {
  assert.match((await actions({}, { dispute: { action: 'pending' } })).text(), /Respond to Dispute/);
  assert.match((await actions({})).text(), /Respond to Dispute/, 'also while the dispute is not read yet');
  const offered = await actions({}, { dispute: { action: 'rework', rework_accepted: null } });
  assert.match(offered.text(), /View Dispute/);
  assert.doesNotMatch(offered.text(), /Respond to Dispute|Send the refund/);
});

test('a job closed against the seller has the payment of the refund on the page; the buyer is asked for nothing', async () => {
  for (const status of ['defaulted', 'attach_failed']) {
    dispute = { action: 'pending', outcome: status, refund_owed: 10, refund_txid: null };
    globalThis.__viewer = SELLER;
    const m = await actions({ status });
    assert.match(m.text(), /Send the refund.*10 VRSCTEST to the buyer/, status);
    globalThis.__viewer = BUYER;
    calls = [];
    const b = await actions({ status });
    assert.doesNotMatch(b.text(), /refund|Dispute/i, status);
    assert.equal(calls.some((c) => /refund-invoice/.test(c)), false);
  }
});

test('after an accepted rework the seller can deliver again, once the buyer has paid for it', async () => {
  const free = await actions({ status: 'rework', reworkInvoice: null });
  free.click(free.button('Deliver Again'));
  assert.match(free.text(), /DELIVERY PANEL/);
  const unpaid = await actions({ status: 'rework', reworkInvoice: { extensionId: 'e', amount: 2, status: 'approved' } });
  assert.doesNotMatch(unpaid.text(), /Deliver Again|Mark Delivered/);
  assert.match(unpaid.text(), /Waiting for the buyer to pay for the rework/);
  globalThis.__viewer = BUYER;
  assert.doesNotMatch((await actions({ status: 'rework', reworkInvoice: null })).text(), /Deliver|Waiting for the buyer/);
});
