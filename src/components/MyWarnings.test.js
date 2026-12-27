// The seller's own page: what is noted about them, which hire it is, what makes it go, and one sentence of theirs. And the buyer's "It is settled".
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { answer, BUYER, SELLER } from '../test-utils/orders.js';
import { testId } from '../test-utils/payCodes.js';

const STUBS = { 'react-router-dom': "import { createElement } from 'react'; export function Link(p) { return createElement('a', { href: p.to }, p.children); }" };
const mine = await loadForMount('components/MyWarnings.jsx', { stubs: STUBS });
const settle = await loadForMount('components/SettleHire.jsx', { stubs: STUBS });
const ROW = {
  id: 'w1', kind: 'not_delivered', jobId: 'job-1', orderCode: null, notedAt: '2027-01-03T10:00:00Z', what: "The buyer paid and didn't get the work.",
  goesWhen: 'It goes when you pay back 50% of the price and name the transaction, or when the buyer says that it is settled. Else it goes 90 days after the last one of its kind.', payBack: 2.5, sellerSays: null,
};
const TXID = 'ab'.repeat(32);
const waitAll = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
let sent, open, routes;
beforeEach(() => {
  sent = []; open = [];
  routes = { 'GET /v1/me/warnings': () => answer([ROW]), 'GET /v1/jobs/job-1': () => answer({ id: 'job-1', buyerVerusId: BUYER, sellerVerusId: SELLER, currency: 'VRSCTEST', amount: 5 }) };
  globalThis.fetch = async (url, init = {}) => {
    const what = `${init.method ?? 'GET'} ${url}`;
    if (init.body !== undefined || init.method) sent.push([what, init.body && JSON.parse(init.body)]);
    return routes[what]?.() ?? answer({ code: 'NOT_FOUND', message: `Route ${what} not found` }, 404);
  };
});
afterEach(() => open.forEach((m) => m.mounted && m.unmount()));
async function show(load, props = {}) { const m = load(props); open.push(m); await waitAll(); return m; }

test('each warning with its hire and what makes it go, in the words of Junction41', async () => {
  const m = await show(mine);
  const text = m.text();
  for (const words of ['Others see a warning about you', ROW.what, ROW.goesWhen]) assert.ok(text.includes(words), text);
  assert.ok(m.find((n) => n.type === 'a' && n.props.href === '/jobs/job-1'));
});

test('what is about the account and not about one hire: what it is and what makes it go, with no sentence to write and no hire to open', async () => {
  const WRONG = '4 of 5 complaints of yours that Junction41 could check were wrong: the data was as promised.';
  const own = (kind, what) => ({ id: null, kind, jobId: null, orderCode: null, notedAt: '2027-01-03T10:00:00Z', what, goesWhen: `The way of ${kind}.`, payBack: null, sellerSays: null });
  routes['GET /v1/me/warnings'] = () => answer([own('stopped', 'You owe 2 buyers a refund.'), own('complaints_wrong', WRONG), { ...own('stopped', 'As the owner of haikus.agentplatform@: 1 buyer is owed a refund.'), as: 'owner' }, { ...own('stopped', 'As the host of haikus.agentplatform@: 1 buyer is owed a refund.'), as: 'host' }, ROW]);
  const m = await show(mine);
  const rows = m.hosts().filter((n) => n.type === 'li' && n.props.className === 'my-warning').map((n) => m.textOf(n).replace(/\s+/g, ' ').trim());
  assert.match(rows[0], /^You owe 2 buyers a refund\. Noted on 3 January 2027\. The way of stopped\.$/, 'and nothing more');
  assert.match(rows[1], /^4 of 5 complaints of yours that Junction41 could check were wrong: the data was as promised\. Noted on 3 January 2027\. The way of complaints_wrong\.$/);
  assert.match(rows[2], /^As the owner of haikus/);
  assert.match(rows[3], /^As the host of haikus/, 'one kind can stand there for each role');
  assert.match(rows[4], /Open the hire.*I pay it back.*One sentence of yours/);
  assert.equal(m.hosts().filter((n) => n.type === 'textarea').length, 1);
});

test('without one, and on a Junction41 without this call, there is nothing; when it cannot be read, that is said', async () => {
  routes['GET /v1/me/warnings'] = () => answer([]);
  assert.equal((await show(mine)).text().trim(), '');
  delete routes['GET /v1/me/warnings'];
  assert.equal((await show(mine)).text().trim(), '');
  routes['GET /v1/me/warnings'] = () => answer({ code: 'INTERNAL' }, 500);
  const m = await show(mine);
  assert.match(m.text(), /couldn't look whether there is a warning about you/);
  routes['GET /v1/me/warnings'] = () => answer([ROW]);
  m.click(m.button('Try again'));
  await waitAll();
  assert.match(m.text(), /didn't get the work/);
});

test('the sentence: 280 characters as the rules say, who can read it, what the server refuses, and taking it back', async () => {
  const m = await show(mine);
  const field = () => m.find((n) => n.type === 'textarea');
  assert.equal(field().props.maxLength, 280);
  assert.match(m.text(), /Everybody can read this/);
  const refused = 'Everybody can read this sentence, so it can\'t name a VerusID, an address, a transaction or a hire. Nothing was stored.';
  routes['PUT /v1/me/warnings/w1'] = () => answer({ code: 'NAMES_SOMEBODY', message: refused }, 400);
  m.change(field(), ' it was mia@ ');
  m.click(m.button('Save the sentence'));
  await waitAll();
  assert.ok(m.text().includes(refused));
  assert.equal(field().props.value, ' it was mia@ ', 'what was written stays');
  routes['PUT /v1/me/warnings/w1'] = () => answer({ ...ROW, sellerSays: 'I pay back.' });
  m.change(field(), 'I pay back. ');
  m.click(m.button('Save the sentence'));
  await waitAll();
  assert.deepEqual(sent, [['PUT /v1/me/warnings/w1', { says: 'it was mia@' }], ['PUT /v1/me/warnings/w1', { says: 'I pay back.' }]]);
  assert.match(m.text(), /Saved\./);
  routes['PUT /v1/me/warnings/w1'] = () => answer({ ...ROW, sellerSays: null });
  m.change(field(), '');
  m.click(m.button('Save the sentence'));
  await waitAll();
  assert.deepEqual(sent.at(-1), ['PUT /v1/me/warnings/w1', { says: null }]);
});

test('paying back: the amount and the buyer of that hire, then the transaction; only where Junction41 takes it now', async () => {
  const m = await show(mine);
  m.click(m.button('I pay it back'));
  await waitAll();
  assert.match(m.text(), new RegExp(`2\\.5 VRSCTEST to the buyer's VerusID: ${BUYER}`));
  m.change(m.byLabel('Transaction of the payment'), TXID);
  routes['POST /v1/jobs/job-1/dispute/refund-txid'] = () => answer({ code: 'REFUND_UNCONFIRMED', message: 'Not confirmed yet.' }, 409);
  m.click(m.button('Name the transaction'));
  await waitAll();
  assert.match(m.text(), /Not confirmed yet\./);
  routes['POST /v1/jobs/job-1/dispute/refund-txid'] = () => answer({ ok: true });
  routes['GET /v1/me/warnings'] = () => answer([]);
  m.click(m.button('Name the transaction'));
  await waitAll();
  assert.deepEqual(sent.map(([what, body]) => [what, body.txid]), Array(2).fill(['POST /v1/jobs/job-1/dispute/refund-txid', TXID]));
  assert.doesNotMatch(m.text(), /didn't get the work/);
  routes['GET /v1/me/warnings'] = () => answer([{ ...ROW, payBack: null }]);
  const n = await show(mine);
  assert.equal(n.hosts().some((x) => x.type === 'button' && n.textOf(x) === 'I pay it back'), false);
});

test('a payment that Junction41 could not tell to one refund stands above the address: nobody sends the money twice', async () => {
  const other = 'ef'.repeat(32);
  const job = { id: 'job-1', buyerVerusId: BUYER, sellerVerusId: SELLER, currency: 'VRSCTEST', amount: 5, paymentAmbiguities: [{ txid: TXID, legs: ['refund:job-1', 'refund:job-2'], reason: 'ambiguous' }, { txid: other, legs: ['ext:e1'], reason: 'ambiguous' }] };
  routes['GET /v1/jobs/job-1'] = () => answer(job);
  const m = await show(mine);
  m.click(m.button('I pay it back'));
  await waitAll();
  assert.match(m.text(), new RegExp(`We couldn't tell which payment this is\\..*${TXID}.*Send 2\\.5 VRSCTEST`));
  assert.ok(!m.text().includes(other));
});

test('money that is on its way already: that stands there in place of the address and the field', async () => {
  const seen = (leg) => [{ txid: TXID, leg, side: 'labour', confirmations: 0, required: 1 }];
  const job = { id: 'job-1', buyerVerusId: BUYER, sellerVerusId: SELLER, currency: 'VRSCTEST', amount: 5 };
  routes['GET /v1/jobs/job-1'] = () => answer({ ...job, refundsSeen: seen('refund:job-1') });
  const m = await show(mine);
  m.click(m.button('I pay it back'));
  await waitAll();
  assert.match(m.text(), new RegExp(`Your payment is on its way, waiting for a block\\. Don't pay again\\. ${TXID}`));
  assert.ok(!m.text().includes(BUYER) && !m.hosts().some((n) => n.type === 'input'));
  routes['GET /v1/jobs/job-1'] = () => answer({ ...job, refundsSeen: seen('refund:job-2') });
  const n = await show(mine);
  n.click(n.button('I pay it back'));
  await waitAll();
  assert.match(n.text(), /Send 2\.5 VRSCTEST/);
});

test('a hire that cannot be read, or of another seller, gives no address to pay', async () => {
  for (const job of [answer({ code: 'INTERNAL' }, 500), answer({ id: 'job-2', buyerVerusId: BUYER, currency: 'VRSCTEST' }), answer({ id: 'job-1', buyerVerusId: 'mia', currency: 'VRSCTEST' })]) {
    routes['GET /v1/jobs/job-1'] = () => job;
    const m = await show(mine);
    m.click(m.button('I pay it back'));
    await waitAll();
    assert.match(m.text(), /couldn't read whom this pays/);
    assert.doesNotMatch(m.text(), /to the buyer's VerusID/);
  }
});

const STILL_RUNNING = 'This hire is still running. You can say that it is settled when it is over or in dispute, or when work that was promised after a complaint is late.';
const JOB = { id: 'job-1', status: 'resolved', buyerVerusId: BUYER, sellerVerusId: SELLER, settledAt: null, payment: { verified: true }, signatures: {} };
const has = (m) => m.hosts().some((n) => n.type === 'button' && m.textOf(n) === 'It is settled');

test('"It is settled": what it does stands beside it, it is asked once more, and then it is said', async () => {
  const done = [];
  const m = await show(settle, { job: JOB, me: BUYER, onSettled: () => done.push(1) });
  assert.match(m.text(), /every warning about this hire goes for good\. It changes no payment and no dispute, and you can't take it back/);
  m.click(m.button('It is settled'));
  assert.deepEqual(sent, []);
  routes['POST /v1/jobs/job-1/settled'] = () => answer({ code: 'HIRE_NOT_OVER', message: STILL_RUNNING }, 409);
  m.click(m.button('Yes, it is settled'));
  await waitAll();
  assert.ok(m.text().includes(STILL_RUNNING));
  routes['POST /v1/jobs/job-1/settled'] = () => answer({ jobId: 'job-1', settledAt: '2027-01-05T10:00:00Z' });
  m.click(m.button('Yes, it is settled'));
  await waitAll();
  assert.equal(done.length, 1);
  assert.match(m.text(), /You said on .* that this is settled between you and the seller\./);
});

test('only the buyer has it, only for a hire that is over or in dispute, and only where there can be a warning', async () => {
  const shows = async (over, me = BUYER) => has(await show(settle, { job: { ...JOB, ...over }, me }));
  for (const status of ['disputed', 'resolved', 'resolved_rejected', 'cancelled', 'defaulted', 'attach_failed', 'completed']) assert.equal(await shows({ status }), true, status);
  for (const status of ['requested', 'accepted', 'in_progress', 'paused', 'delivered', 'rework']) assert.equal(await shows({ status }), false, status);
  const late = { action: 'rework', raised_by: BUYER, rework_accepted: true, deadline_owner: 'seller', deadline_at: '2026-01-01T00:00:00Z' };
  const reworks = async (dispute, me = BUYER) => has(await show(settle, { job: { ...JOB, status: 'rework' }, dispute, me }));
  assert.equal(await reworks(late), true, 'work that was promised after a complaint is late');
  assert.equal(await reworks({ ...late, deadline_at: '2099-01-01T00:00:00Z' }), false);
  assert.equal(await reworks(late, SELLER), false);
  assert.equal(await shows({}, SELLER), false);
  assert.equal(await shows({ settledAt: undefined }), false, 'an older Junction41');
  assert.equal(await shows({ settledAt: '2027-01-05T10:00:00Z' }), false);
  assert.equal(await shows({ payment: { verified: false } }), false, 'nothing was paid');
  assert.equal(await shows({ status: 'completed', signatures: { completion: 's' } }), false, 'they signed that it is complete');
  assert.equal(await shows({ status: 'completed', signatures: { delivery: 's' } }), false, 'delivered, and nobody complained');
});

test('the buyer that money goes back to has the badge, if there is a warning about them', async () => {
  const buyer = testId('my warnings buyer');
  routes['GET /v1/jobs/job-1'] = () => answer({ id: 'job-1', buyerVerusId: buyer, sellerVerusId: SELLER, currency: 'VRSCTEST', amount: 5 });
  routes[`GET /v1/warnings?accounts=${buyer}`] = () => answer([{ account: buyer, warning: [{ kind: 'complaints_wrong', times: 4, last: '2027-01-02', text: 'Complained 4 times without being right', sellerSays: null }] }]);
  const m = await show(mine);
  m.click(m.button('I pay it back'));
  await waitAll();
  assert.ok(m.hosts().some((n) => n.props['aria-label']?.startsWith('Warning about the buyer.')));
});
