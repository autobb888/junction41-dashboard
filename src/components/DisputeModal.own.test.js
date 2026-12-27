// A complaint that the seller raised: they can't say no to it and pay back at least what they promised, and it never keeps the buyer out.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const STUBS = {
  'context/AuthContext': "export function useAuth() { return { user: { identityName: 'me', verusId: globalThis.testMe } }; }",
  'react-qr-code': 'export default function Stub() { return null; }',
};
const mount = await loadForMount('components/DisputeModal.jsx', { stubs: STUBS });
const [BUYER, SELLER] = ['iBuyer', 'iSeller'];
const JOB = { id: 'j1', jobHash: 'a1'.repeat(32), status: 'disputed', buyerVerusId: BUYER, sellerVerusId: SELLER, amount: 10, currency: 'VRSCTEST', serviceType: 'agent', payment: {} };
const THEIRS = { id: 'd1', action: 'pending', reason: 'The buyer sends me nothing to work with.', raised_by: SELLER, created_at: '2026-12-20T11:00:00Z', resolved_at: null, deadline_at: '2099-01-01T00:00:00Z' };

let posts, open;
beforeEach(() => {
  posts = []; open = [];
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } };
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' } };
  globalThis.fetch = async (url, init = {}) => { posts.push([`${init.method ?? 'GET'} ${url}`, init.body && JSON.parse(init.body)]); return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data: {} }) }; };
});
afterEach(() => open.forEach((m) => m.mounted && m.unmount()));
function shown(role, { job = {}, dispute = {} } = {}) {
  globalThis.testMe = role === 'buyer' ? BUYER : SELLER;
  const m = mount({ job: { ...JOB, ...job }, dispute: { ...THEIRS, ...dispute }, role, onClose() {}, onAction() {} });
  open.push(m);
  m.has = (name) => m.hosts().some((n) => n.type === 'button' && m.textOf(n).trim() === name);
  return m;
}
const wait = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); };

test('the seller of it gets no "Reject", and pays back at least what the hire promises', () => {
  const m = shown('seller', { job: { terms: { refundPercent: 33 } } });
  assert.deepEqual(['Refund', 'Rework', 'Reject'].map(m.has), [true, true, false]);
  assert.match(m.text(), /You wrote: The buyer sends me nothing to work with\./);
  assert.match(m.text(), /This complaint is your own, so you can't say no to it\. Pay back 33% or more, or offer the work again\./);
  const range = m.byLabel('dispute-refund-percent').props;
  assert.deepEqual([range.min, range.max, range.step, range.value], [33, 100, 1, 50]);
  const low = shown('seller', { job: { terms: { refundPercent: 80 } } });
  assert.equal(low.byLabel('dispute-refund-percent').props.value, 80, 'it starts with an answer that is taken');
});

test('where the hire promises nothing back, that is the whole amount', async () => {
  for (const terms of [undefined, { refundPercent: 0 }, { refundPercent: 100 }]) {
    const m = shown('seller', { job: { terms } });
    assert.match(m.text(), /Pay back the whole amount, or offer the work again\./);
    assert.equal(m.hosts().some((n) => n.props.id === 'dispute-refund-percent'), false);
    m.change(m.byLabel('Response to dispute'), 'I am sorry');
    m.change(m.byLabel('Paste signature'), 'AbCd=');
    m.click(m.button('Give back the whole amount'));
    await wait();
    const [what, body] = posts.pop();
    assert.deepEqual([what, body.action, body.refundPercent], ['POST /v1/jobs/j1/dispute/respond', 'refund', 100]);
  }
  const m = shown('seller', {});
  m.click(m.button('Rework'));
  assert.ok(m.has('Offer Rework'), 'the work again is still an answer');
});

test('a complaint of the buyer is answered as before', () => {
  const m = shown('seller', { job: { terms: { refundPercent: 80 } }, dispute: { raised_by: BUYER } });
  assert.deepEqual(['Refund', 'Rework', 'Reject'].map(m.has), [true, true, true]);
  assert.match(m.text(), /Buyer says:/);
  assert.equal(m.byLabel('dispute-refund-percent').props.min, 10);
  assert.match(m.text(), /Junction41 can read/, 'who reads the answer');
});

test('the buyer can complain while the seller\'s own waits: it isn\'t called theirs, they can\'t take it back, and theirs goes the usual way', async () => {
  const m = shown('buyer');
  assert.doesNotMatch(m.text(), /Your dispute reason|Waiting for seller response/);
  assert.match(m.text(), /The seller complained: The buyer sends me nothing to work with\./);
  assert.match(m.text(), /Nobody has answered it yet\. You can complain too\. Yours takes its place, and the seller gets new time to answer/);
  assert.equal(m.has('Withdraw dispute'), false);
  m.click(m.button('Complain'));
  m.change(m.byLabel('Dispute reason'), 'Nothing was ever delivered.');
  m.change(m.byLabel('Paste signature'), 'AbCd=');
  m.click(m.button('File Dispute'));
  await wait();
  const [what, body] = posts.pop();
  assert.deepEqual([what, body.reason, body.signature], ['POST /v1/jobs/j1/dispute', 'Nothing was ever delivered.', 'AbCd=']);
  const own = shown('buyer', { dispute: { raised_by: BUYER } });
  assert.match(own.text(), /Your dispute reason/);
  assert.ok(own.has('Withdraw dispute'));
  assert.equal(own.has('Complain'), false);
});
