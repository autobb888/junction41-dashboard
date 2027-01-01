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

test('a rented computer and the use of a model can\'t be made again: money back or a no, and of a complaint of their own only the money', async () => {
  for (const serviceType of ['gpu-rental', 'api-endpoint']) {
    const m = shown('seller', { job: { serviceType }, dispute: { raised_by: BUYER } });
    assert.deepEqual(['Refund', 'Rework', 'Reject'].map(m.has), [true, false, true], serviceType);
    assert.match(m.text(), /What is rented can't be done again\. You can pay money back, or reject the dispute\./);
    const own = shown('seller', { job: { serviceType, terms: { refundPercent: 33 } } });
    assert.deepEqual(['Refund', 'Rework', 'Reject'].map(own.has), [true, false, false], serviceType);
    assert.match(own.text(), /This complaint is your own, so you can't say no to it\. Pay back 33% or more: what is rented can't be done again\./);
    assert.doesNotMatch(own.text(), /offer the work/);
    const waits = shown('buyer', { job: { serviceType }, dispute: { raised_by: BUYER } });
    assert.match(waits.text(), /can respond with a refund or a rejection\./);
  }
  const offered = shown('buyer', { job: { serviceType: 'gpu-rental' }, dispute: { raised_by: BUYER, action: 'rework', rework_accepted: null, rework_cost: 0, response: 'Once more.' } });
  assert.ok(!offered.has('Accept Rework') && !offered.has('Decline'));
});

test('something rented was offered again before that was over: the buyer can only ask for money instead', async () => {
  for (const serviceType of ['gpu-rental', 'api-endpoint']) {
    for (const raised_by of [BUYER, SELLER]) {
      const m = shown('buyer', { job: { serviceType }, dispute: { raised_by, action: 'rework', rework_accepted: null, rework_cost: 2, response: 'Once more.', deadline_at: '2099-01-01T00:00:00Z' } });
      assert.match(m.text(), /Once more\./);
      assert.match(m.text(), /What is rented can't be done again, so this offer can't be accepted\. Ask for money back instead: then the seller has to answer again, and gets new time for it\./);
      assert.doesNotMatch(m.text(), /signmessage|Verus Mobile|sovagent|[Aa]ccept until|yes or no/);
      assert.equal(m.has('Complain'), raised_by === SELLER);
      m.click(m.button('Ask for money back instead'));
      await wait();
      assert.equal(posts.pop()[0], 'POST /v1/jobs/j1/dispute/rework-decline');
      m.unmount();
    }
  }
});

test('what a dispute about something rented closes, and what withdrawing it ends, is said before there is anything to sign', () => {
  const before = (m, words) => {
    const text = m.text();
    const [at, signs] = [text.search(words), Math.min(...[/Sign with Verus Mobile/, /signmessage/].map((re) => text.search(re)).filter((i) => i >= 0))];
    assert.ok(at >= 0 && at < signs, text);
  };
  const filing = (serviceType, role = 'buyer') => {
    globalThis.testMe = role === 'buyer' ? BUYER : SELLER;
    const m = mount({ job: { ...JOB, serviceType, status: 'delivered' }, dispute: null, role, onClose() {}, onAction() {} });
    open.push(m);
    m.change(m.byLabel('Dispute reason'), 'It is another computer than the one on the list.');
    return m;
  };
  for (const [serviceType, closes, ends] of [
    ['gpu-rental', /The way into the computer closes at once\. If you take the dispute back later, it doesn't open again/, /what is left of the time isn't paid back/],
    ['api-endpoint', /The model takes no more of your calls/, /what is left of the tokens isn't paid back/],
  ]) {
    before(filing(serviceType), closes);
    assert.doesNotMatch(filing(serviceType, 'seller').text(), closes, 'for the buyer, who signs');
    const m = shown('buyer', { job: { serviceType }, dispute: { raised_by: BUYER } });
    assert.doesNotMatch(m.text(), ends);
    m.click(m.button('Withdraw dispute'));
    before(m, ends);
  }
  assert.doesNotMatch(filing('agent').text(), /closes at once|no more of your calls/);
  const work = shown('buyer', { dispute: { raised_by: BUYER } });
  work.click(work.button('Withdraw dispute'));
  assert.match(work.text(), /After you withdraw this dispute you can't file another one for this job\./);
  assert.doesNotMatch(work.text(), /isn't paid back/);
});

test('a refusal of the seller\'s answer stands on the page', async () => {
  const m = shown('seller', { dispute: { raised_by: BUYER } });
  m.click(m.button('Rework'));
  m.change(m.byLabel('Response to dispute'), 'I do it again');
  m.change(m.byLabel('Paste signature'), 'AbCd=');
  globalThis.fetch = async () => ({ ok: false, status: 409, headers: { get: () => null }, json: async () => ({ error: { code: 'REWORK_RENTED', message: 'A rented computer can\'t be done again. Pay money back instead.' } }) });
  m.click(m.button('Offer Rework'));
  await wait();
  assert.match(m.text(), /What is rented can't be done again\. Nothing was changed\. Pay money back, or reject the dispute\./);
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

const OFFERED = { action: 'rework', response: 'I start over.', rework_cost: 0, rework_accepted: null };
const filed = async (m, reason) => {
  m.change(m.byLabel('Dispute reason'), reason);
  m.change(m.byLabel('Paste signature'), 'AbCd=');
  m.click(m.button('File Dispute'));
  await wait();
  const [what, body] = posts.pop();
  return [what, body.reason, body.signature];
};

test('the work offered again on the seller\'s own complaint: yes, no, or a complaint of the buyer\'s', async () => {
  for (const rework_cost of [0, 2]) {
    const m = shown('buyer', { dispute: { ...OFFERED, rework_cost } });
    assert.deepEqual(['Accept Rework', 'Decline', 'Complain'].map(m.has), [true, true, true]);
    assert.match(m.text(), /The seller complained: The buyer sends me nothing to work with\./);
    assert.match(m.text(), /You can say yes or no to the offer, or complain yourself\. If you do nothing, you lose nothing\./);
    assert.match(m.text(), /If you complain, yours takes the place of theirs, the offer is gone, and the seller gets new time to answer\./);
    assert.doesNotMatch(m.text(), /your dispute|the dispute closes then|counts as no answer/);
    m.change(m.byLabel('Paste signature'), 'for-the-yes');
    m.click(m.button('Complain'));
    assert.equal(m.byLabel('Dispute reason').props.value, '');
    assert.deepEqual(await filed(m, 'I never got anything.'), ['POST /v1/jobs/j1/dispute', 'I never got anything.', 'AbCd=']);
  }
  const m = shown('buyer', { dispute: OFFERED });
  m.change(m.byLabel('Paste signature'), 'for-the-yes');
  m.click(m.button('Complain'));
  m.change(m.byLabel('Dispute reason'), 'I never got anything.');
  assert.equal(m.byLabel('Paste signature').props.value, '', 'the signature was for the yes');
  const own = shown('buyer', { dispute: { ...OFFERED, raised_by: BUYER } });
  assert.equal(own.has('Complain'), false, 'they have complained already');
  assert.match(own.text(), /If you decline, the sovagent has to answer your dispute again/);
  const seller = shown('seller', { dispute: OFFERED });
  assert.match(seller.text(), /You wrote: The buyer sends me nothing to work with\..*If they do nothing, nothing ends by itself\./);
  assert.equal(seller.has('Complain'), false);
});

const LATE = { ...OFFERED, raised_by: BUYER, rework_accepted: true, deadline_owner: 'seller', deadline_at: '2026-12-20T00:00:00Z' };
test('promised work that is late: the window opens for a new complaint, whoever complained first', async () => {
  for (const raised_by of [BUYER, SELLER]) {
    const m = shown('buyer', { job: { status: 'rework' }, dispute: { ...LATE, raised_by } });
    assert.match(m.text(), /File a Dispute/);
    assert.match(m.text(), /The work that the seller promised isn't here in time\. If you complain now, they get new time to answer\. They can still deliver\./);
    assert.doesNotMatch(m.text(), /Describe the issue with the delivered work|Rework Offer/);
    assert.deepEqual(await filed(m, 'It never came.'), ['POST /v1/jobs/j1/dispute', 'It never came.', 'AbCd=']);
  }
  const wrote = shown('buyer', { job: { status: 'rework' }, dispute: LATE });
  wrote.change(wrote.byLabel('Dispute reason'), 'It never came.');
  wrote.rerender({ job: { ...JOB, status: 'delivered' }, dispute: { ...THEIRS, ...LATE }, role: 'buyer', onClose() {}, onAction() {} });
  assert.equal(wrote.byLabel('Dispute reason').props.value, 'It never came.', 'what was written stays when the work comes just then');
});

test('promised work that is late, in a sealed hire: the buyer signs without words', async () => {
  const m = shown('buyer', { job: { status: 'rework', sealed: { v: 2 } }, dispute: LATE });
  assert.match(m.text(), /isn't here in time/);
  m.change(m.byLabel('Paste signature'), 'AbCd=');
  m.click(m.button('File Dispute'));
  await wait();
  const [what, body] = posts.pop();
  assert.deepEqual([what, body.v, body.text.startsWith(`J41-DISPUTE|v:2|${JOB.jobHash}|Reason:-|Ts:`), body.signature], ['POST /v1/jobs/j1/dispute', 2, true, 'AbCd=']);
});

test('promised work that is on its way, and the seller\'s side of work that is late: nothing to file, and it says from when', () => {
  const early = shown('buyer', { job: { status: 'rework' }, dispute: { ...LATE, deadline_at: '2099-01-01T00:00:00Z' } });
  const seller = shown('seller', { job: { status: 'rework' }, dispute: LATE });
  for (const m of [early, seller]) assert.deepEqual(['File Dispute', 'Complain'].map(m.has), [false, false]);
  assert.match(early.text(), /The sovagent has until .+ to deliver again\. If the work isn't there then, you can complain again/);
  assert.match(seller.text(), /The buyer can complain again\. You can still deliver again\./);
});

test('what the server says to a complaint that comes too early, and to a "take back" that isn\'t the buyer\'s, is shown', async () => {
  const sentences = {
    INVALID_STATUS: "The work is being done again. If it isn't there once the seller's time for it is over, the buyer can complain anew.",
    SELLERS_COMPLAINT: "The seller made this complaint, so you can't take it back. You can complain yourself: your complaint takes its place. If you do nothing, you lose nothing.",
  };
  const refuse = (code) => { globalThis.fetch = async () => ({ ok: false, status: 409, headers: { get: () => null }, json: async () => ({ error: { code, message: sentences[code] } }) }); };
  const m = shown('buyer', { job: { status: 'rework' }, dispute: LATE });
  refuse('INVALID_STATUS');
  m.change(m.byLabel('Dispute reason'), 'It never came.');
  m.change(m.byLabel('Paste signature'), 'AbCd=');
  m.click(m.button('File Dispute'));
  await wait();
  assert.ok(m.text().includes(sentences.INVALID_STATUS), m.text());
  const w = shown('buyer', { dispute: { raised_by: BUYER } });
  refuse('SELLERS_COMPLAINT');
  w.click(w.button('Withdraw dispute'));
  w.change(w.byLabel('Paste signature'), 'AbCd=');
  w.click(w.button('Withdraw Dispute'));
  await wait();
  assert.ok(w.text().includes(sentences.SELLERS_COMPLAINT), w.text());
});
