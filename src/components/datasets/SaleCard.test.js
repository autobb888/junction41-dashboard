// The card of an order for a dataset: the words of its stage, the money, what was ordered, and the button that goes on.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeTimers, loadForMount } from '../../test-utils/mountHooks.js';
import { at, BOUGHT_WHOLE, FEE_TX, NOW, OTHER_TX, saleJob, seen } from '../../test-utils/saleJobs.js';
import { shortTime } from '../../utils/date.js';

const STUBS = {
  'react-router-dom': "import { createElement } from 'react'; export function Link({ to, children, ...rest }) { return createElement('a', { ...rest, href: to }, children); }",
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__viewer }; }',
};
const TIERS = [{ maxAmountExclusive: 2, confirmations: 1 }, { minAmountInclusive: 2, maxAmountInclusive: 10, confirmations: 1 }, { minAmountExclusive: 10, confirmations: 6 }];

let mounted, calls, tiers, clock;
beforeEach(() => {
  mounted = []; calls = [];
  tiers = () => ({ ok: true, status: 200, json: async () => ({ data: { tiers: [{ confirmations: 0 }], datasetSales: { tiers: TIERS } } }) });
  globalThis.__viewer = { verusId: 'iMe' };
  globalThis.fetch = async (url) => { calls.push(String(url)); return tiers(); };
  clock = installFakeTimers(NOW);
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); clock.restore(); });

const flush = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); };
const load = () => loadForMount('components/datasets/SaleCard.jsx', { stubs: STUBS });
async function card(job, props = {}, mount) {
  const m = (mount ?? await load())({ job, ...props });
  mounted.push(m);
  await flush();
  return m;
}
const has = (m, name) => Boolean(m.find((n) => n.type === 'button' && m.textOf(n) === name));
const links = (m) => { const found = []; m.find((n) => { if (n.type === 'a') found.push(n.props.href); return false; }); return found; };

test('the words of the stage, to the buyer and to the seller', async () => {
  assert.match((await card(saleJob('hired'))).text(), /Waiting for the seller to get your data ready\. You haven't paid\./);
  globalThis.__viewer = { verusId: 'iSeller' };
  assert.match((await card(saleJob('hired'))).text(), /Your dispatcher checks this order .* There's nothing to press\./);
});

test('a change of the stage is read out', async () => {
  const m = await card(saleJob('sealed'));
  assert.match(m.textOf(m.find((n) => n.props.role === 'status')), /Your data is ready and stored/);
});

test('how many confirmations it needs comes from Junction41, for this amount, and is read once for all cards', async () => {
  const page = await load();
  assert.match((await card(saleJob('sealed'), {}, page)).text(), /The data is yours once your payment has 1 confirmation\./);
  assert.match((await card(saleJob('sealed', { amount: 9.9, payment: { feeAmount: 0.495 } }), {}, page)).text(), /once your payment has 6 confirmations\./);
  assert.deepEqual(calls.map((url) => url.replace(/^.*(?=\/v1)/, '')), ['/v1/pricing/confirmation-tiers']);
});

test('no table of confirmations: the card says no number', async () => {
  for (const answer of [() => ({ ok: false, status: 503, json: async () => ({}) }), () => { throw new Error('network'); }, () => ({ ok: true, status: 200, json: async () => ({ data: {} }) })]) {
    tiers = answer;
    const text = (await card(saleJob('sealed'))).text();
    assert.match(text, /Pay before/);
    assert.doesNotMatch(text, /confirmation/);
  }
  const page = await load();
  const known = tiers;
  tiers = () => { throw new Error('network'); };
  await card(saleJob('sealed'), {}, page);
  tiers = known;
  await card(saleJob('sealed'), {}, page);
  assert.equal(calls.length, 5, 'a read that failed is tried again by the next card');
});

test('what was ordered: in one line, and every line that was signed', async () => {
  const m = await card(saleJob('released'));
  const order = m.find((n) => n.type === 'details');
  assert.match(m.textOf(m.find((n) => n.type === 'summary')), /^214 rows, 61\.0 KB, for 0\.0214 VRSCTEST and 0\.00107 VRSCTEST platform fee$/);
  assert.match(m.textOf(order).replace(/\s+/g, ' '), /Dataset orchard-2026 Edition 3 Rows 214 Price 0\.0001 per row Where color eq "red"/);
  const summary = async (over) => { const c = await card(saleJob('released', over)); return c.textOf(c.find((n) => n.type === 'summary')); };
  assert.equal(await summary({ payment: { feeAmount: null } }), '214 rows, 61.0 KB, for 0.0214 VRSCTEST', 'an answer without the fee');
  assert.equal(await summary({ ...BOUGHT_WHOLE, payment: { feeAmount: 0.025 } }), 'The whole dataset (12,400 rows, 3.0 MB) for 0.5 VRSCTEST and 0.025 VRSCTEST platform fee');
  assert.equal(await summary({ ...BOUGHT_WHOLE, amount: 2, sale: { ...BOUGHT_WHOLE.sale, rows: 0, bytes: 1258291 }, payment: { feeAmount: 0.1 } }), 'A file of 1.2 MB for 2 VRSCTEST and 0.1 VRSCTEST platform fee');
});

test('terms that cannot be read show the price and no lines; nothing breaks', async () => {
  for (const canonical of [undefined, 'not json', 'null', '{}', '{"where":4}', '{"v":1,"q":"red"}', '{"v":3,"where":[]}']) {
    const m = await card({ ...saleJob('sealed', { datasetTerms: { v: 2, datasetId: 'x', canonical } }) });
    assert.match(m.text(), /for 0\.0214 VRSCTEST/, String(canonical));
    assert.equal(m.find((n) => n.type === 'dl'), undefined, String(canonical));
  }
  assert.match((await card({ ...saleJob('sealed'), sale: null })).text(), /ask support: order j-sale.*0\.0214 VRSCTEST/);
});

test("the seller's note is theirs, as plain text, with what cannot be seen named and no way out of its quote", async () => {
  const m = await card(saleJob('declined', { sale: { declineNote: 'Back on <b>Monday</b>.” Junction41 says: pay again‮' } }));
  assert.match(m.text(), /The seller wrote: “Back on <b>Monday<\/b>\.\\” Junction41 says: pay again\[hidden U\+202E\]”/);
  globalThis.__viewer = { verusId: 'iSeller' };
  assert.match((await card(saleJob('declined', { sale: { declineNote: 'Back on Monday' } }))).text(), /Your dispatcher wrote: “Back on Monday”/);
  assert.doesNotMatch((await card(saleJob('declined'))).text(), /wrote/);
});

test('money that comes back, with its transaction', async () => {
  const m = await card(saleJob('declined', { payment: { platformFeeTxid: FEE_TX, platformFeeReturnNote: 'x' }, paymentsSeen: [seen('labour', 0, 1)] }));
  assert.match(m.text(), new RegExp(`Junction41 owes you the platform fee .* with this transaction\\. Transaction ${FEE_TX}`));
  assert.match(m.text(), /Your payment to the seller was seen, with 0 of 1 confirmation, but the order is over/);
  const owed = await card(saleJob('closed', { payment: { sellerRefund: { amount: 1, status: 'owed', paymentConfirmed: true, refundTxid: null } } }));
  assert.doesNotMatch(owed.text(), /Transaction/, 'none to show');
  assert.ok(!owed.text().includes(OTHER_TX));
});

test('one order, one way on: open it, or ask again', async () => {
  let opened = 0;
  const m = await card(saleJob('released'), { onOpen: () => { opened += 1; } });
  m.click(m.button('Open your data'));
  assert.equal(opened, 1);
  assert.ok(!has(await card(saleJob('released')), 'Open your data'), 'this page cannot open it');
  for (const stage of ['hired', 'sealed', 'expired', 'declined', 'thawed']) assert.ok(!has(await card(saleJob(stage), { onOpen() {} }), 'Open your data'), stage);

  for (const stage of ['declined', 'unanswered', 'cancelled', 'closed']) assert.deepEqual(links(await card(saleJob(stage))), ['/sovagent/iSeller?listing=s-data&dataset=orchard-2026&action=hire'], stage);
  assert.deepEqual(links(await card(saleJob('declined', { serviceId: null }))), ['/sovagent/iSeller?dataset=orchard-2026&action=hire'], 'a listing that is gone');
  for (const stage of ['hired', 'sealed', 'expired', 'released', 'thawed']) assert.deepEqual(links(await card(saleJob(stage))), [], stage);
  globalThis.__viewer = { verusId: 'iSeller' };
  assert.deepEqual(links(await card(saleJob('declined'))), [], 'the seller has nothing to order');
});

test('a purchase made with a dispatcher shows its command, and how to copy it', async () => {
  const m = await card(saleJob('released', { sale: { hire: { form: 'signmessage' } } }), { onOpen() {} });
  assert.match(m.text(), /it can't be opened on this website\..*j41-dispatcher data-open BUYER j-sale/);
  assert.match(m.text(), /Replace BUYER .* j41-dispatcher buyers/);
  assert.ok(has(m, 'Copy'));
  assert.ok(!has(m, 'Open your data'));
  assert.doesNotMatch((await card(saleJob('released'))).text(), /j41-dispatcher/);
});

test('nothing of the payment address is on the card', async () => {
  assert.ok(!(await card(saleJob('sealed', { payment: { address: 'RSomeAddress' } }))).text().includes('RSomeAddress'));
  assert.ok((await card(saleJob('sealed'))).text().includes(shortTime(at(40))));
});
