import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { hireSeller } from '../test-utils/hireSeller.js';
import { hireServer, tinyLocks } from '../test-utils/hireServer.js';
import { agree } from '../test-utils/hireSteps.js';
import { hireTab, verusLib } from '../test-utils/hireTab.js';
import { idOf, wallet } from '../test-utils/phone.js';
import { tinyIdb } from '../test-utils/tinyIdb.js';

const PERSON = idOf('a buyer');
const OTHER_ADDRESS = idOf('somebody else');
const jobId = 'job-1';
let now, server, seller, idb, locks;
const realFetch = globalThis.fetch;
beforeEach(async () => {
  now = Date.parse('2026-12-28T12:00:00Z');
  seller = await hireSeller('a seller', { now: () => Math.floor(now / 1000) });
  server = hireServer({ person: PERSON, now: () => now, listings: { svc1: seller } });
  globalThis.fetch = (...a) => server.fetch(...a);
  [idb, locks] = [tinyIdb(), tinyLocks()];
});
afterEach(() => { globalThis.fetch = realFetch; });

const tab = (more = {}) => hireTab({ idb, locks, now: () => now, ...more });
/** A hire that was ordered, taken and paid: `{ one, hire }`. */
async function running() {
  const one = await tab();
  await one.ask('askKey', {});
  const [requestId, request] = [...server.requests].at(-1);
  server.answer(requestId, wallet(await verusLib(), 'the wallet').answer({ ...request, requestId }));
  await one.ask('key', {});
  const which = { serviceId: 'svc1', seller: seller.id };
  const { ref } = await one.ask('order', { ...which, draft: { text: 'Translate it.', day: '', time: '' }, deadline: null, seen: await one.ask('seller', which) });
  await server.phoneSigns('a buyer');
  await one.ask('orderAt', { ref });
  const hire = server.hires.get(jobId);
  await seller.takes(hire);
  hire.paid();
  return { one, hire };
}
const steps = (one) => one.ask('steps', { jobId });
const code = (expected, field) => (e) => { assert.deepEqual([e.code, e.field], [expected, field]); return true; };
const PAY = { payTo: null, amount: '1.5', fee: '0.075', currency: 'VRSCTEST' };

// ── The money ──────────────────────────────────────────────────────────────

test('more time that was agreed is paid by what the seller wrote and signed, to the address of the order, and nothing of it comes from the bill of Junction41', async () => {
  const { one, hire } = await running();
  server.invoice = { agentPayment: { address: OTHER_ADDRESS, amount: 9 }, feePayment: { address: OTHER_ADDRESS, amount: 9 }, cliCommand: `sendcurrency to ${OTHER_ADDRESS}` };
  const row = await seller.asks(hire, { amount: 1.5 });
  assert.deepEqual((await steps(one)).toPay, [], 'nobody agreed to it yet');
  agree(hire, 'time', row.id);
  assert.deepEqual((await steps(one)).toPay, [{ id: row.id, what: 'time', ...PAY, payTo: seller.id, paid: { agent: false, fee: false } }]);
  assert.ok(!server.asked.some(({ path }) => path.includes('extension-invoice')));
});

test('a higher price that was agreed goes on under another row, and is paid once', async () => {
  const { one, hire } = await running();
  const asked = await seller.asks(hire, { what: 'budget', amount: 1.5 });
  agree(hire, 'budget', asked.id);
  const [{ id, what, amount }] = (await steps(one)).toPay;
  assert.deepEqual([id, what, amount], [hire.extensions[0].id, 'budget', '1.5']);
  hire.extensions[0].agentTxid = 'ab'.repeat(32);
  assert.deepEqual((await steps(one)).toPay[0].paid, { agent: true, fee: false });
  hire.extensions[0].status = 'paid';
  assert.deepEqual((await steps(one)).toPay, []);
});

test('an amount that Junction41 changed is not to be paid, whichever way it is changed', async () => {
  const { one, hire } = await running();
  const row = await seller.asks(hire, { amount: 1.5 });
  agree(hire, 'time', row.id);
  row.amount = 15;
  assert.deepEqual((await steps(one)).toPay, [{ id: row.id, what: 'time', code: 'HIRE_AMOUNT_DIFFERS' }]);
  row.amount = 1.5;
  row.signed = null;
  hire.wants('time', seller.id, { amount: 7 }).status = 'approved';
  const { toPay } = await steps(one);
  assert.deepEqual(toPay.map((p) => p.code ?? p.amount), ['1.5', 'HIRE_ASK_NONE'], 'one that nobody asked for has no words');
});

test('the same request under a second row is not paid a second time, in another tab either', async () => {
  const { one, hire } = await running();
  const row = await seller.asks(hire, { amount: 1.5 });
  agree(hire, 'time', row.id);
  assert.equal((await steps(one)).toPay[0].amount, '1.5');
  row.id = 'another';
  for (const which of [one, await tab()]) assert.deepEqual((await steps(which)).toPay, [{ id: 'another', what: 'time', code: 'HIRE_ASK_AGAIN' }]);
});

test('work again for a price is paid by what the seller signed in their answer', async () => {
  const { one, hire } = await running();
  Object.assign(hire, { status: 'disputed', dispute: { raised_by: PERSON, action: 'pending', deadline_owner: 'seller' } });
  await seller.answers(hire, { action: 'rework', cost: '1.5' });
  Object.assign(hire.dispute, { rework_accepted: true });
  hire.status = 'rework';
  const row = hire.wants('time', seller.id, { amount: 1.5, kind: 'rework' });
  row.status = 'approved';
  assert.deepEqual((await steps(one)).toPay, [{ id: row.id, what: 'rework', ...PAY, payTo: seller.id, paid: { agent: false, fee: false } }]);
  Object.assign(row, { amount: 3 });
  Object.assign(hire.dispute, { rework_cost: '3' });
  assert.deepEqual((await steps(one)).toPay, [{ id: row.id, what: 'rework', code: 'HIRE_ANSWER_DIFFERS' }]);
});

test('a hire that this browser cannot open says so, and shows nothing to pay', async () => {
  await running();
  idb = tinyIdb();
  await assert.rejects(steps(await tab()), code('HIRE_OTHER_KEY'));
});
