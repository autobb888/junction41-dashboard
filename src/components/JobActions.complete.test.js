// Task 6 fix round 1 (I-2): the buyer can confirm completion while the job is in progress, not only once it is
// delivered. The backend accepts both (jobs.ts complete handler: status 'delivered' or 'in_progress'). Same signing
// path as the delivered case: the J41-COMPLETE message, a quoted signmessage command, a pasted signature, POST
// /v1/jobs/:id/complete, then the review hook.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'context/AuthContext': "export function useAuth() { return { user: { identityName: 'buyer', verusId: 'iBuyer' } }; }",
  'react-qr-code': none, './CopyButton': none, './DisputeModal': none, './DeliveryPanel': none, './ExtensionPayGate': none,
  './SignCopyButtons': none,
};
let calls;
let mounted;
beforeEach(() => {
  calls = [];
  mounted = [];
  globalThis.window = { location: { origin: 'http://x' } };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : undefined });
    return { ok: true, status: 200, json: async () => ({ data: { status: 'completed' } }) };
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); };

const job = (over = {}) => ({
  id: 'j1', jobHash: 'hash-1', status: 'in_progress', buyerVerusId: 'iBuyer', sellerVerusId: 'iSeller',
  currency: 'VRSCTEST', amount: 5, payment: { verified: true, txid: 't', platformFeeTxid: 'f' }, ...over,
});

async function mountActions(props) {
  const mount = await loadForMount('components/JobActions.jsx', { stubs: STUBS });
  const m = mount(props);
  mounted.push(m);
  await flush();
  return m;
}

test('buyer, in progress: Confirm Complete signs J41-COMPLETE and posts it to /complete, then asks for the review', async () => {
  let reviewAsked = 0;
  let updated = 0;
  const m = await mountActions({ job: job(), onUpdate() { updated++; }, onReviewRequested() { reviewAsked++; } });
  assert.match(m.text(), /Confirm Complete/);
  assert.doesNotMatch(m.text(), /Reject Delivery/, 'nothing was delivered yet, so there is nothing to reject');
  m.click(m.button('Confirm Complete'));
  const text = m.text();
  assert.match(text, /Sign to complete/);
  const msg = /J41-COMPLETE\|Job:hash-1\|Ts:(\d+)\|I confirm the work has been delivered satisfactorily\./.exec(text);
  assert.ok(msg, text);
  assert.match(text, /signmessage 'buyer@' 'J41-COMPLETE\|Job:hash-1\|Ts:/);
  const input = m.find((n) => n.type === 'input' && n.props.placeholder === 'AW1B...');
  m.change(input, 'AWsig');
  m.click(m.button('Submit'));
  await flush();
  const post = calls.filter((c) => c.url.endsWith('/v1/jobs/j1/complete'));
  assert.equal(post.length, 1, JSON.stringify(calls));
  assert.equal(post[0].method, 'POST');
  assert.equal(post[0].body.signature, 'AWsig');
  assert.equal(post[0].body.timestamp, Number(msg[1]));
  assert.equal(updated, 1);
  assert.equal(reviewAsked, 1);
});

test('buyer, delivered: Confirm Complete and Reject Delivery both stay', async () => {
  const m = await mountActions({ job: job({ status: 'delivered' }), onUpdate() {} });
  assert.match(m.text(), /Confirm Complete/);
  assert.match(m.text(), /Reject Delivery/);
});

const NOT_BACK = /What is rented can't be sent back\. If something is wrong with it, write to the seller in the chat\. If that doesn't help, open a dispute\./;
test('a rented computer and the use of a model can\'t be sent back: no button for it, and what there is instead', async () => {
  for (const serviceType of ['gpu-rental', 'api-endpoint']) {
    const m = await mountActions({ job: job({ status: 'delivered', serviceType }), onUpdate() {} });
    assert.doesNotMatch(m.text(), /Reject/, serviceType);
    assert.match(m.text(), NOT_BACK, serviceType);
    assert.match(m.text(), /Dispute[\s\S]*(End the rental now|Stop using the model)/, serviceType);
    const running = await mountActions({ job: job({ serviceType }), onUpdate() {} });
    assert.doesNotMatch(running.text(), NOT_BACK, 'nothing came yet');
    const seller = await mountActions({ job: job({ status: 'delivered', serviceType, buyerVerusId: 'iOther', sellerVerusId: 'iBuyer' }), onUpdate() {} });
    assert.doesNotMatch(seller.text(), NOT_BACK, 'that is for the buyer');
  }
  assert.doesNotMatch((await mountActions({ job: job({ status: 'delivered' }), onUpdate() {} })).text(), NOT_BACK);
});

test('if Junction41 refuses to send it back all the same, that is said in the words of a page', async () => {
  const m = await mountActions({ job: job({ status: 'delivered' }), onUpdate() {} });
  globalThis.fetch = async () => ({ ok: false, status: 409, json: async () => ({ error: { code: 'SEND_BACK_RENTED', message: "A rented computer can't be sent back, so nothing has changed. Open a dispute with POST /v1/jobs/:id/dispute." } }) });
  m.click(m.button('Reject Delivery'));
  m.change(m.find((n) => n.type === 'textarea'), 'It is slow.');
  m.click(m.hosts().filter((n) => n.type === 'button' && m.textOf(n).trim() === 'Reject Delivery').at(-1));
  await flush();
  assert.match(m.text(), NOT_BACK);
  assert.doesNotMatch(m.text(), /POST/);
});

test('no Confirm Complete for the seller, or before the work starts', async () => {
  const seller = await mountActions({ job: job({ buyerVerusId: 'iOther', sellerVerusId: 'iBuyer' }), onUpdate() {} });
  assert.doesNotMatch(seller.text(), /Confirm Complete/);
  for (const status of ['requested', 'accepted', 'completed', 'disputed', 'cancelled']) {
    const m = await mountActions({ job: job({ status }), onUpdate() {} });
    assert.doesNotMatch(m.text(), /Confirm Complete/, status);
  }
});

test('a dataset hire: the buyer is told to open the rows before confirming, the seller is not', async () => {
  const data = job({ status: 'delivered', serviceType: 'dataset', datasetTerms: { q: 'red' } });
  const buyer = await mountActions({ job: data, datasetAnswer: { kind: 'counted' } });
  assert.match(buyer.text(), /Confirm only once you have opened the rows/);
  assert.match((await mountActions({ job: data })).text(), /Open any rows before you confirm/);
  const none = await mountActions({ job: data, datasetAnswer: { kind: 'none' } });
  assert.doesNotMatch(none.text(), /rows/);
  assert.match(none.text(), /Confirm Complete/);
  const seller = await mountActions({ job: job({ status: 'delivered', serviceType: 'dataset', buyerVerusId: 'iOther', sellerVerusId: 'iBuyer' }) });
  assert.doesNotMatch(seller.text(), /rows/);
});
