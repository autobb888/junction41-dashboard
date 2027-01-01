// The steps of a dispute. On the order of a dataset it goes on by itself, so what is said is what is really happening.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { A_SKILL, at, saleJob } from '../test-utils/saleJobs.js';
import { shortTime } from '../utils/date.js';

const STUBS = {
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__viewer }; }',
  './ResolvedId': 'export default function ResolvedId({ address }) { return address; }',
};
const FILED = { id: 'd1', action: 'pending', reason: 'Half of the rows are missing.', raised_by: 'iMe', created_at: '2026-12-16T11:00:00Z', resolved_at: null, rework_accepted: null };
const AGAIN = { ...FILED, action: 'rework', rework_accepted: true, rework_cost: 0 };
const HOUR = 60;

let dispute, reads, mounted;
beforeEach(() => {
  dispute = FILED; reads = 0; mounted = [];
  globalThis.__viewer = { verusId: 'iMe' };
  globalThis.fetch = async () => { reads += 1; return new Response(JSON.stringify({ dispute })); };
});
afterEach(() => {
  for (const m of mounted) if (m.mounted) m.unmount();
  delete globalThis.fetch;
});
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };
async function shown(job) {
  const m = (await loadForMount('components/DisputeTimeline.jsx', { stubs: STUBS }))({ jobId: 'j-sale', job });
  mounted.push(m);
  await flush();
  return m;
}
const order = (status, sale) => saleJob('released', { status, sale });
const check = (status) => ({ check: { status, codes: [], details: [], checkedAt: null } });

test('nobody is waited for while Junction41 checks the data', async () => {
  for (const status of ['pending', 'running']) {
    const text = (await shown(order('disputed', check(status)))).text();
    assert.match(text, /Junction41 is checking the data…/);
    assert.doesNotMatch(text, /Waiting|agent/);
  }
  assert.match((await shown(order('disputed', check('failed')))).text(), /The data isn't what was ordered\. What comes next follows by itself…/);
});

test('about a skill it says "skill"', async () => {
  const skill = (status, sale) => saleJob('released', { ...A_SKILL, status, sale: { ...A_SKILL.sale, ...sale } });
  assert.match((await shown(skill('disputed', check('running')))).text(), /Junction41 is checking the skill…/);
  assert.match((await shown(skill('disputed', check('failed')))).text(), /The skill isn't what was ordered\./);
  dispute = AGAIN;
  assert.match((await shown(skill('delivered', { deliveryNumber: 2 }))).text(), /The skill was wrong, and the seller sent it again\./);
});

test('once it is the turn of the seller, it says so to each of them', async () => {
  for (const sale of [{}, check('passed'), check('error')]) {
    globalThis.__viewer = { verusId: 'iMe' };
    assert.match((await shown(order('disputed', sale))).text(), /Waiting for the seller to answer…/);
    globalThis.__viewer = { verusId: 'iSeller' };
    assert.match((await shown(order('disputed', sale))).text(), /Waiting for your answer…/);
  }
});

test('the data is sent again: until when, and nothing of an offer that nobody made', async () => {
  dispute = AGAIN;
  const deliverAgainBy = at(23 * HOUR);
  const m = await shown(order('rework', { deliverAgainBy }));
  assert.match(m.text(), /Being sent again/);
  assert.ok(m.text().includes(`The seller has until ${shortTime(deliverAgainBy)} to send it again.`));
  dispute = { ...AGAIN, resolved_at: '2026-12-16T12:00:00Z' };
  const texts = [m, await shown(order('delivered', { deliveryNumber: 2 })), await shown(order('resolved', check('failed')))].map((each) => each.text());
  assert.match(texts[1], /Sent again.*Resolved/);
  assert.match(texts[2], /Not sent again.*the right data didn't come.*Resolved/);
  for (const text of texts) assert.doesNotMatch(text, /Free rework|Buyer accepted|Rework Offered/);
});

test('it is read again when the order moves on, and says nothing of waiting when it is over', async () => {
  const m = await shown(order('disputed', check('running')));
  assert.equal(reads, 1);
  m.rerender({ jobId: 'j-sale', job: order('disputed', check('running')) });
  await flush();
  assert.equal(reads, 1, 'nothing has moved');
  dispute = AGAIN;
  m.rerender({ jobId: 'j-sale', job: order('rework', { deliverAgainBy: at(HOUR) }) });
  await flush();
  assert.equal(reads, 2);
  assert.match(m.text(), /Being sent again/);
  dispute = { ...FILED, resolved_at: '2026-12-16T12:00:00Z' };
  assert.doesNotMatch((await shown(order('resolved', check('failed')))).text(), /Waiting|follows by itself/);
});

test('any other work reads as before', async () => {
  const job = { id: 'j-1', status: 'disputed' };
  assert.match((await shown(job)).text(), /Waiting for the sovagent to answer…/);
  assert.match((await shown(undefined)).text(), /Waiting for the sovagent to answer…/);
  dispute = AGAIN;
  assert.match((await shown({ ...job, status: 'rework' })).text(), /Rework Offered.*Free rework.*Buyer accepted/);
});

// Finding website-2: the server sets resolved_at with the seller's yes. No money has moved then.
const TXID = 'ab'.repeat(32);
const soon = () => new Date(Date.now() + 20 * 3600_000).toISOString();
const work = (over = {}) => ({ id: 'j-1', status: 'disputed', amount: 10, currency: 'VRSCTEST', buyerVerusId: 'iMe', sellerVerusId: 'iSeller', delivery: null, ...over });
const AGREED = { ...FILED, action: 'refund', refund_percent: 50, resolved_at: '2026-12-16T12:00:00Z', deadline_at: null, refund_txid: null };

test('promised work: the time is read again once its price is paid, because the seller\'s begins then', async () => {
  const [pays, delivers] = [soon(), new Date(Date.now() + 72 * 3600_000).toISOString()];
  dispute = { ...AGAIN, rework_cost: 1, deadline_owner: 'buyer', deadline_at: pays };
  const m = await shown(work({ status: 'rework', reworkInvoice: { extensionId: 'e', amount: 1, status: 'approved' } }));
  assert.doesNotMatch(m.text(), /has until|You can complain/);
  dispute = { ...dispute, deadline_owner: 'seller', deadline_at: delivers };
  m.rerender({ jobId: 'j-sale', job: work({ status: 'rework', reworkInvoice: null }) });
  await flush();
  assert.equal(reads, 2);
  assert.ok(m.text().includes(`The sovagent has until ${shortTime(delivers)} to deliver again. If the work isn't there then, you can complain again`), m.text());
});

test('a refund that was agreed and not sent is neither issued nor resolved', async () => {
  const deadline_at = soon();
  dispute = { ...AGREED, deadline_at };
  const text = (await shown(work())).text();
  assert.match(text, /Refund agreed, not sent yet/);
  assert.match(text, /50 ?% to be sent back/);
  assert.ok(text.includes(`The sovagent has until ${shortTime(deadline_at)} to send it.`), text);
  assert.doesNotMatch(text, /Issued|Resolved|refunded/i);
  // The order for a dataset: the same row.
  assert.doesNotMatch((await shown(order('disputed', {}))).text(), /Issued|Resolved|refunded/i);

  dispute = { ...AGREED, refund_txid: TXID, outcome: 'refunded' };
  const paid = (await shown(work({ status: 'resolved' }))).text();
  assert.match(paid, /Refund Issued.*50 ?% refunded.*TX: ?abababababab.*Resolved/);
});

test('a job that Junction41 closed against the sovagent says what is owed, and does not wait for an answer', async () => {
  dispute = { ...FILED, outcome: 'defaulted', refund_owed: 10, resolved_at: '2026-12-16T12:00:00Z' };
  const text = (await shown(work({ status: 'defaulted' }))).text();
  assert.match(text, /Refund owed, not sent yet.*The sovagent owes you 10 VRSCTEST/);
  assert.doesNotMatch(text, /Resolved|Waiting/);
  globalThis.__viewer = { verusId: 'iSeller' };
  assert.match((await shown(work({ status: 'defaulted' }))).text(), /You owe the buyer 10 VRSCTEST\. You can't be hired/);

  dispute = { ...dispute, reason: 'Auto attach-failure: worker never attached to a paid job past the 30m grace window', reason_signature: 'system:attach-failed', outcome: 'attach_failed' };
  const never = (await shown(work({ status: 'attach_failed' }))).text();
  assert.match(never, /Never started.*was paid, and the sovagent never started on it.*Refund owed, not sent yet/);
  assert.doesNotMatch(never, /Dispute Filed|worker|iMe|Resolved/, 'the buyer filed nothing');

  dispute = { ...dispute, outcome: 'settled', refund_txid: TXID };
  assert.match((await shown(work({ status: 'resolved' }))).text(), /Resolved.*The refund was sent.*TX: ?abababababab/);
});

test('one that Junction41 opened by itself is not said to come from the buyer', async () => {
  dispute = { ...FILED, reason: 'Session expired without delivery (idle).', reason_signature: 'platform-auto' };
  const text = (await shown(work())).text();
  assert.match(text, /Dispute Filed.*by ?Junction41.*Session expired/);
  assert.doesNotMatch(text, /iMe/);
});

test('one that ended without an answer says why, and an open one says until when', async () => {
  dispute = { ...FILED, outcome: 'rejected', resolved_at: '2026-12-16T12:00:00Z' };
  const silent = (await shown(work({ status: 'resolved_rejected' }))).text();
  assert.match(silent, /Closed.*work was delivered, so nothing is owed back/);
  assert.doesNotMatch(silent, /Waiting|Resolved/);
  dispute = { ...dispute, action: 'rework', rework_cost: 0 };
  assert.match((await shown(work({ status: 'resolved_rejected' }))).text(), /Rework Offered.*Closed.*wasn't accepted in time/);

  const deadline_at = soon();
  dispute = { ...FILED, deadline_at };
  assert.ok((await shown(work())).text().includes(`The sovagent has until ${shortTime(deadline_at)} to answer.`));
  dispute = { ...FILED, action: 'rework', rework_cost: 0, deadline_at };
  assert.ok((await shown(work())).text().includes(`You can accept until ${shortTime(deadline_at)}.`));
});

test('it is read again when the job moves on, and when something was done on this page', async () => {
  const m = await shown(work());
  m.rerender({ jobId: 'j-sale', job: { ...work() } });
  await flush();
  assert.equal(reads, 1, 'nothing has moved');
  dispute = AGREED;
  m.rerender({ jobId: 'j-sale', job: work(), version: 1 });
  await flush();
  assert.equal(reads, 2);
  assert.match(m.text(), /Refund agreed, not sent yet/);
  dispute = { ...AGREED, refund_txid: TXID };
  m.rerender({ jobId: 'j-sale', job: work({ status: 'resolved' }), version: 1 });
  await flush();
  assert.equal(reads, 3);
  assert.match(m.text(), /Resolved/);
});

test('a complaint about a rented computer waits for its seller', async () => {
  const rented = { id: 'j1', status: 'disputed', serviceType: 'gpu-rental', buyerVerusId: 'iMe', sellerVerusId: 'iSeller', amount: 2, currency: 'VRSCTEST', delivery: null };
  const say = async (over) => { dispute = over; return (await shown(rented)).text(); };
  const words = await say(FILED);
  assert.match(words, /Waiting for the seller to answer/);
  assert.doesNotMatch(words, /sovagent/);
  assert.doesNotMatch(await say({ ...FILED, reason_signature: 'system:attach-failed' }), /sovagent/);
});
