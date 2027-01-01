// The card of an order for a dataset: the words of its stage, the money, what was ordered, and the button that goes on.
import { toBuyer } from '../../utils/goods.js';
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fakeStorage } from '../../test-utils/fakeStorage.js';
import { installFakeTimers, loadForMount } from '../../test-utils/mountHooks.js';
import { A_SKILL, at, BOUGHT_WHOLE, EVERY_STAGE, FEE_TX, IF_BAD, NOW, OTHER_TX, PAID, saleJob, seen } from '../../test-utils/saleJobs.js';
import { shortTime } from '../../utils/date.js';
import { rememberKey } from '../../utils/saleKey.js';

const STUBS = {
  'react-router-dom': "import { createElement } from 'react'; export function Link({ to, children, ...rest }) { return createElement('a', { ...rest, href: to }, children); }",
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__viewer }; }',
};
const TIERS = [{ maxAmountExclusive: 2, confirmations: 1 }, { minAmountInclusive: 2, maxAmountInclusive: 10, confirmations: 1 }, { minAmountExclusive: 10, confirmations: 6 }];

let mounted, calls, tiers, clock, posts, taken;
beforeEach(() => {
  mounted = []; calls = [];
  tiers = () => ({ ok: true, status: 200, json: async () => ({ data: { tiers: [{ confirmations: 0 }], datasetSales: { tiers: TIERS } } }) });
  globalThis.__viewer = { verusId: 'iMe' };
  globalThis.sessionStorage = fakeStorage();
  posts = [];
  taken = () => [200, { data: {}, meta: { verificationNote: 'Transaction found but needs 1 confirmation (has 0)' } }];
  globalThis.fetch = async (url, init) => {
    if (init?.method === 'POST') {
      posts.push([String(url).replace(/^.*(?=\/v1)/, ''), JSON.parse(init.body)]);
      const [status, body] = await taken();
      return { ok: status < 400, status, json: async () => body, clone() { return this; } };
    }
    calls.push(String(url));
    return tiers();
  };
  clock = installFakeTimers(NOW);
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); clock.restore(); delete globalThis.sessionStorage; });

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
  assert.match((await card(saleJob('hired'))).text(), /Waiting for the seller to get your data ready: you pay after that\. No payment has been seen yet\./);
  globalThis.__viewer = { verusId: 'iSeller' };
  assert.match((await card(saleJob('hired'))).text(), /Your dispatcher checks this order .* There's nothing to press\./);
});

test('what happens if the data is bad: the server\'s words, to both, until it is released, and "you" to the buyer', async () => {
  const mount = await load();
  for (const viewer of ['iMe', 'iSeller']) {
    globalThis.__viewer = { verusId: viewer };
    const words = viewer === 'iMe' ? toBuyer(null, IF_BAD.text) : IF_BAD.text;
    for (const [stage, says] of [['hired', true], ['sealed', true], ['expired', true], ['released', false], ['closed', false]]) {
      assert.equal((await card(saleJob(stage), {}, mount)).text().includes(words), says, `${viewer} ${stage}`);
    }
    assert.ok((await card(saleJob('sealed', { sale: { ifBad: undefined } }), {}, mount)).text(), 'a server that does not say it');
    for (const stage of ['sealed', 'expired']) assert.ok(!(await card(saleJob(stage, { sale: { payUntil: null } }), {}, mount)).text().includes(words), 'no data comes any more');
  }
});

test('the card of a skill says "skill": its words, what was ordered, and the lines that the wallet showed', async () => {
  const text = (await card(saleJob('sealed', A_SKILL))).text().replace(/\s+/g, ' ');
  assert.match(text, /Your skill is ready and stored\..*A skill of 3\.0 MB for 0\.5 VRSCTEST.*Skill orchard-2026 Edition 3 Buy this edition Price 0\.5/);
  assert.match(text, /you dispute the order, the seller has 24 hours to send the right skill/, 'also where the server says "data" of it');
  assert.doesNotMatch(text, /\bdata(set)?\b/i);
});

test('a change of the stage is read out', async () => {
  const m = await card(saleJob('sealed'));
  assert.match(m.textOf(m.find((n) => n.props.role === 'status')), /Your data is ready and stored/);
});

test('what becomes of the money is read out too, and only what is new of it', async () => {
  const m = await card(saleJob('sealed'));
  const region = () => m.find((n) => n.props.role === 'status' && n.props['aria-atomic'] === 'false');
  assert.ok(region(), 'it is there before there is something to say: only then is a change read out');
  assert.equal(m.textOf(region()).trim(), '');
  m.rerender({ job: saleJob('sealed', { payment: { overpaid: [{ txid: OTHER_TX, part: 'seller', amount: 0.01, message: 'You paid too much.' }] } }) });
  assert.match(m.textOf(region()).trim(), /^You paid too much\./);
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
  assert.match(m.textOf(m.find((n) => n.type === 'summary')), /^214 rows, 61\.0 KB, for 0\.0214 VRSCTEST and Junction41's fee of 0\.00107 VRSCTEST$/);
  assert.match(m.textOf(order).replace(/\s+/g, ' '), /Dataset orchard-2026 Edition 3 Rows 214 Price 0\.0001 per row Where color eq "red"/);
  const summary = async (over) => { const c = await card(saleJob('released', over)); return c.textOf(c.find((n) => n.type === 'summary')); };
  assert.equal(await summary({ payment: { feeAmount: null } }), '214 rows, 61.0 KB, for 0.0214 VRSCTEST', 'an answer without the fee');
  assert.equal(await summary({ ...BOUGHT_WHOLE, payment: { feeAmount: 0.025 } }), "The whole dataset (12,400 rows, 3.0 MB) for 0.5 VRSCTEST and Junction41's fee of 0.025 VRSCTEST");
  assert.equal(await summary({ ...BOUGHT_WHOLE, amount: 2, sale: { ...BOUGHT_WHOLE.sale, rows: 0, bytes: 1258291 }, payment: { feeAmount: 0.1 } }), "A file of 1.2 MB for 2 VRSCTEST and Junction41's fee of 0.1 VRSCTEST");
});

test('terms that cannot be read show the price and no lines; nothing breaks', async () => {
  for (const canonical of [undefined, 'not json', 'null', '{}', '{"where":4}', '{"v":1,"q":"red"}', '{"v":3,"where":[]}']) {
    const m = await card({ ...saleJob('sealed', { datasetTerms: { v: 2, datasetId: 'x', canonical } }) });
    assert.match(m.text(), /for 0\.0214 VRSCTEST/, String(canonical));
    assert.equal(m.find((n) => n.type === 'dl'), undefined, String(canonical));
  }
  assert.match((await reporting({ ...saleJob('sealed'), sale: null })).text(), /ask support: order j-sale.*0\.0214 VRSCTEST/);
});

test("the seller's note is theirs, as plain text, with what cannot be seen named and no way out of its quote", async () => {
  const m = await card(saleJob('declined', { sale: { declineNote: 'Back on <b>Monday</b>.” Junction41 says: pay again‮' } }));
  assert.match(m.text(), /The seller wrote: “Back on <b>Monday<\/b>\.\\” Junction41 says: pay again\[hidden U\+202E\]”/);
  globalThis.__viewer = { verusId: 'iSeller' };
  assert.match((await card(saleJob('declined', { sale: { declineNote: 'Back on Monday' } }))).text(), /The buyer reads this note: “Back on Monday”/);
  assert.doesNotMatch((await card(saleJob('declined'))).text(), /wrote/);
});

test('money that comes back, with its transaction', async () => {
  const m = await card(saleJob('declined', { payment: { platformFeeTxid: FEE_TX, platformFeeReturnNote: 'x' }, paymentsSeen: [seen('labour', 0, 1)] }));
  assert.match(m.text(), new RegExp(`Junction41 owes you its fee .* with this transaction\\. Transaction ${FEE_TX}`));
  assert.match(m.text(), /Your payment to the seller was seen, with 0 of 1 confirmation, but the order is over/);
  const owed = await card(saleJob('closed', { payment: { sellerRefund: { amount: 1, status: 'owed', paymentConfirmed: true, refundTxid: null } } }));
  assert.doesNotMatch(owed.text(), /Transaction/, 'none to show');
  assert.ok(!owed.text().includes(OTHER_TX));
});

test('one order, one way on: open it, or ask again', async () => {
  const OPEN = 'Scan again to open'; // this tab has no key; with one it is "Open your data" (OpenSale.test.js)
  assert.ok(has(await reporting(saleJob('released')), OPEN));
  assert.ok(!has(await card(saleJob('released')), OPEN), 'the list of jobs has a way to the order');
  for (const stage of ['hired', 'sealed', 'expired', 'declined', 'thawed']) assert.ok(!has(await reporting(saleJob(stage)), OPEN), stage);
  const deleted = await reporting(saleJob('released', { status: 'completed', sale: { partsDeletedAt: at(0) } }));
  assert.ok(!has(deleted, OPEN), 'there is nothing to open any more');
  assert.equal(links(deleted).length, 1);
  assert.match(fs.readFileSync(new URL('../../index.css', import.meta.url), 'utf8'), /\.sale-open ~ a \{ display: none; \}/, 'but not beside data that is still open');

  for (const stage of ['declined', 'unanswered', 'cancelled', 'closed']) assert.deepEqual(links(await card(saleJob(stage))), ['/sovagent/iSeller?listing=s-data&dataset=orchard-2026&action=hire'], stage);
  assert.deepEqual(links(await card(saleJob('declined', { serviceId: null }))), ['/sovagent/iSeller?dataset=orchard-2026&action=hire'], 'a listing that is gone');
  for (const stage of ['hired', 'sealed', 'expired', 'released', 'thawed']) assert.deepEqual(links(await card(saleJob(stage))), [], stage);
  globalThis.__viewer = { verusId: 'iSeller' };
  assert.deepEqual(links(await card(saleJob('declined'))), [], 'the seller has nothing to order');
  assert.ok(!has(await reporting(saleJob('released')), OPEN), 'and no key');
});

test('the key is looked for when there is something to open, not before', async () => {
  const m = await reporting(saleJob('sealed'));
  const released = saleJob('released');
  rememberKey(`iMe/iSeller/${released.sale.sale}`, 'key', { addressHex: released.sale.sealTo });
  m.rerender({ job: released, onUpdate() {} });
  await flush();
  assert.ok(has(m, 'Open your data'));
});

test('a purchase made with a dispatcher shows its command, and how to copy it', async () => {
  const m = await reporting(saleJob('released', { sale: { hire: { form: 'signmessage' } } }));
  assert.match(m.text(), /it can't be opened on this website\..*j41-dispatcher data-open BUYER j-sale/);
  assert.match(m.text(), /Replace BUYER .* j41-dispatcher buyers/);
  assert.ok(has(m, 'Copy'));
  assert.ok(!has(m, 'Scan again to open'));
  assert.doesNotMatch((await card(saleJob('released'))).text(), /j41-dispatcher/);
});

test('nothing of the payment address is on the card', async () => {
  assert.ok(!(await card(saleJob('sealed', { payment: { address: 'RSomeAddress' } }))).text().includes('RSomeAddress'));
  assert.ok((await card(saleJob('sealed'))).text().includes(shortTime(at(40))));
});

// ── "I have paid, but it isn't shown here." ─────────────────────────────────
const SAID = "I have paid, but it isn't shown here";
const TX = 'ab'.repeat(32);
const reporting = async (job, props = {}) => card(job, { onUpdate() {}, ...props });
const said = (m, role) => m.hosts(m.find((n) => n.type === 'form')).filter((n) => n.props.role === role).map((n) => m.textOf(n)).at(-1);
async function report(m, txid, part) {
  if (part) m.change(m.byLabel(part), part);
  m.change(m.byLabel('Transaction'), txid);
  let stays = false;
  m.act(() => m.find((n) => n.type === 'form').props.onSubmit({ preventDefault() { stays = true; } }));
  assert.ok(stays, 'the browser sends nothing itself');
  await flush();
}
const FEE = "Junction41's fee, 0.00107 VRSCTEST";
const SELLER = 'The seller, 0.0214 VRSCTEST';

test('a payment can be reported at every stage, folded, by the buyer, on a page that can read the order again', async () => {
  const page = await load();
  const form = (m) => m.find((n) => n.type === 'details' && m.textOf(n).includes(SAID));
  for (const job of [...[...EVERY_STAGE, 'thawed'].map((stage) => saleJob(stage)), saleJob('sealed', { payment: PAID }), saleJob('released', { status: 'completed' }), saleJob('released', { sale: { partsDeletedAt: at(-1) } })]) {
    const m = await card(job, { onUpdate() {} }, page);
    assert.ok(form(m), job.sale.stage);
    assert.equal(form(m).props.open, undefined, 'folded');
  }
  assert.equal(form(await card(saleJob('sealed'), {}, page)), undefined, 'the list of jobs has a way to the order');
  globalThis.__viewer = { verusId: 'iSeller' };
  for (const stage of EVERY_STAGE) assert.equal(form(await card(saleJob(stage), { onUpdate() {} }, page)), undefined, stage);
});

test('a part that was paid twice is told of after the release, and the answer to it stays', async () => {
  const m = await reporting(saleJob('released'));
  taken = () => [200, { data: {}, meta: { refundOwed: true, verificationNote: '', message: 'You paid the seller twice.' } }];
  await report(m, TX, SELLER);
  assert.deepEqual(posts, [['/v1/jobs/j-sale/payment', { txid: TX }]]);
  m.rerender({ job: saleJob('released', { payment: { paidTwice: [{ txid: TX, part: 'seller', amount: 1, status: 'owed' }] } }), onUpdate() {} });
  assert.equal(said(m, 'status'), 'You paid the seller twice.');
});

test('an answer is about the order as it was: it goes when the order goes on', async () => {
  const page = await load();
  const says = (m) => m.textOf(m.find((n) => n.type === 'form'));
  const on = (m, job) => m.rerender({ job, onUpdate() {} });
  // A payment that still needs a confirmation, up to the release.
  let m = await card(saleJob('sealed', { paymentsSeen: [seen('fee')] }), { onUpdate() {} }, page);
  await report(m, TX);
  on(m, saleJob('sealed', { payment: { ...PAID, verified: false } }));
  assert.match(says(m), /needs 1 confirmation \(has 0\)/, 'its own payment is on record now: that is what it says');
  on(m, saleJob('released'));
  assert.doesNotMatch(says(m), /needs 1 confirmation/);

  // And up to the release of an order whose payment died, where only the status changes.
  m = await card(saleJob('released', { status: 'failed', sale: { payUntil: at(60) }, payment: { txid: null } }), { onUpdate() {} }, page);
  await report(m, TX);
  on(m, saleJob('released'));
  assert.doesNotMatch(says(m), /needs 1 confirmation/);

  // And up to the end of its extra day, where only the stage changes.
  m = await card(saleJob('expired'), { onUpdate() {} }, page);
  await report(m, TX);
  on(m, saleJob('closed'));
  assert.doesNotMatch(says(m), /needs 1 confirmation/);

  // A payment that wasn't found, and then was.
  taken = () => [400, { error: { code: 'TX_NOT_FOUND', message: 'Transaction not found on chain' } }];
  for (const side of ['fee', 'labour']) {
    m = await card(saleJob('sealed'), { onUpdate() {} }, page);
    await report(m, TX);
    on(m, saleJob('sealed'));
    assert.match(says(m), /not found/, 'each read is no news');
    on(m, saleJob('sealed', { paymentsSeen: [seen(side)] }));
    assert.doesNotMatch(says(m), /not found/, side);
    assert.equal(m.byLabel('Transaction').props.value, TX, 'what was written stays');
  }
});

test('the part stays as it is from the first key on', async () => {
  const m = await reporting(saleJob('sealed'));
  assert.equal(m.byLabel(FEE).props.checked, true);
  m.change(m.byLabel('Transaction'), 'f');
  m.rerender({ job: saleJob('sealed', { paymentsSeen: [seen('fee')] }), onUpdate() {} });
  assert.equal(m.byLabel(FEE).props.checked, true, 'the fee is seen while its id is typed');
  await report(m, FEE_TX);
  assert.deepEqual(posts, [['/v1/jobs/j-sale/platform-fee', { txid: FEE_TX }]]);
  assert.equal(m.byLabel(SELLER).props.checked, true, 'and then it goes on to the next');
});

test('a payment of another order: what that means for this one', async () => {
  const page = await load();
  taken = () => [409, { error: { code: 'TXID_ALREADY_USED', message: 'This transaction ID is already used by another job' } }];
  const COUNTED = 'This payment has counted for another order, and a payment counts only once.';
  const unclear = { paymentAmbiguities: [{ txid: OTHER_TX, legs: ['hire:j-sale'], reason: 'ambiguous' }] };
  for (const [job, part, words] of [
    [saleJob('sealed'), FEE, `${COUNTED} This order still needs one of its own.`],
    [saleJob('sealed', { paymentsSeen: [seen('fee')] }), FEE, COUNTED], // this part is here
    [saleJob('sealed', unclear), FEE, COUNTED], // support has to answer first
    [saleJob('sealed', { sale: { payUntil: null } }), FEE, COUNTED],
    [saleJob('released'), SELLER, COUNTED],
    [saleJob('closed'), FEE, COUNTED],
  ]) {
    const m = await card(job, { onUpdate() {} }, page);
    await report(m, TX, part);
    assert.equal(said(m, 'alert'), words, `${job.sale.stage} ${part}`);
  }
});

test('reporting: which part, the transaction, and what Junction41 says to it', async () => {
  let updated = 0;
  const m = await reporting(saleJob('sealed'), { onUpdate: () => { updated += 1; } });
  assert.equal(m.byLabel(FEE).props.checked, true, 'what comes first is marked');
  await report(m, `  ${TX.toUpperCase()}\n`);
  assert.deepEqual(posts, [['/v1/jobs/j-sale/platform-fee', { txid: TX }]]);
  assert.equal(said(m, 'status'), 'Transaction found but needs 1 confirmation (has 0)');
  assert.equal(updated, 1);
  assert.equal(m.byLabel('Transaction').props.value, '', 'ready for the other part');

  taken = () => [200, { data: {}, meta: { refundOwed: true, verificationNote: 'Verified', message: 'This one is yours to get back.' } }];
  await report(m, TX, SELLER);
  assert.deepEqual(posts[1], ['/v1/jobs/j-sale/payment', { txid: TX }]);
  assert.equal(said(m, 'status'), 'This one is yours to get back. Verified');
  assert.equal(m.byLabel(FEE).props.checked, true, 'and the part that is missing is marked again');
  taken = () => [200, { data: {} }];
  await report(m, TX);
  assert.equal(said(m, 'status'), 'Junction41 has your payment.', 'an answer with no words');
});

test('the part that is missing is marked, also when another one is here', async () => {
  for (const [stage, over, part] of [['sealed', { paymentsSeen: [seen('fee')] }, SELLER], ['closed', { payment: { platformFeeTxid: FEE_TX } }, SELLER], ['closed', { paymentsSeen: [seen('labour')] }, FEE], ['closed', {}, FEE], ['closed', { payment: { platformFeeTxid: FEE_TX, txid: OTHER_TX } }, SELLER]]) {
    const m = await reporting(saleJob(stage, over));
    for (const each of [FEE, SELLER]) assert.equal(m.byLabel(each).props.checked, each === part, `${stage} ${JSON.stringify(over)}`);
  }
});

test('what is refused is said in the words of Junction41, and can be put right', async () => {
  let updated = 0;
  const m = await reporting(saleJob('closed'), { onUpdate: () => { updated += 1; } });
  for (const [status, body, words] of [
    [400, { error: { code: 'TX_NOT_FOUND', message: 'Transaction not found on chain' } }, 'Transaction not found on chain'],
    [403, { error: { code: 'SENDER_MISMATCH', message: 'Payment was not funded by the job buyer' } }, 'Payment was not funded by the job buyer'],
    [404, {}, 'Junction41 answers with an error (HTTP_404). Send it again: a payment counts only once.'],
    [503, {}, 'Junction41 answers with an error (HTTP_503). Send it again: a payment counts only once.'],
    [500, { error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } }, 'Junction41 answers with an error (INTERNAL_ERROR). Send it again: a payment counts only once.'],
  ]) {
    taken = () => [status, body];
    await report(m, TX);
    assert.equal(said(m, 'alert'), words);
    assert.equal(m.byLabel('Transaction').props.value, TX, 'it stays in its field');
  }
  taken = () => { throw new TypeError('Failed to fetch'); };
  await report(m, TX);
  assert.equal(said(m, 'alert'), "Junction41 can't be reached. Send it again: a payment counts only once.");
  assert.equal(updated, 0);
  taken = () => [200, { data: {}, meta: { verificationNote: 'Verified' } }];
  await report(m, TX);
  assert.equal(said(m, 'status'), 'Verified');
  assert.ok(!m.text().includes("can't be reached"));
});

test('what is no transaction is not sent', async () => {
  const m = await reporting(saleJob('sealed'));
  for (const txid of ['', 'opid-12345678-1234-1234-1234-123456789012', TX.slice(1), `${TX}0`, 'g'.repeat(64)]) {
    await report(m, txid);
    assert.equal(said(m, 'alert'), 'That is no transaction id. It has 64 characters, 0 to 9 and a to f. Your wallet shows it with the payment.', txid);
  }
  assert.deepEqual(posts, []);
});

test('one press sends it once, and an answer that comes after the order went on is shown', async () => {
  let answer;
  taken = () => new Promise((yes) => { answer = () => yes([200, { data: {}, meta: { verificationNote: 'Verified' } }]); });
  const page = await load();
  const m = await card(saleJob('sealed', { paymentsSeen: [seen('fee')] }), { onUpdate() {} }, page);
  await report(m, TX);
  await report(m, TX);
  assert.equal(posts.length, 1);
  assert.match(m.text(), /Asking Junction41…/);
  m.rerender({ job: saleJob('sealed', { paymentsSeen: [seen('fee'), seen('labour')] }), onUpdate() {} });
  answer();
  await flush();
  assert.match(m.text(), /Both payments are here/);
  assert.match(m.text(), /Verified/);

  await report(m, TX);
  m.rerender({ job: saleJob('released'), onUpdate() {} });
  assert.match(m.text(), /Asking Junction41…/, 'it is still under way');
  await report(m, TX);
  assert.equal(posts.length, 2);
  answer();
  await flush();
  assert.match(m.text(), /Verified/);
});

test('no answer from Junction41: the card says so, to its buyer with what that means for a payment, and nobody is sent to pay', async () => {
  const load_ = await load();
  const PAID_IT = "Can't reach Junction41. If you have paid, don't pay again: it counts once it's found.";
  const OLD = "Can't reach Junction41. What you see here may be out of date.";
  const says = (m) => m.textOf(m.find((n) => n.props.className === 'sale-notes')).replace(/\s+/g, ' ').trim();
  for (const [viewer, job, words] of [
    ['iMe', saleJob('sealed'), PAID_IT], ['iMe', saleJob('expired'), PAID_IT], ['iMe', saleJob('sealed', { payment: PAID }), PAID_IT], ['iMe', saleJob('closed'), OLD], ['iMe', saleJob('hired'), OLD], ['iMe', saleJob('released'), OLD],
    ['iSeller', saleJob('sealed'), OLD], ['iSeller', saleJob('hired'), OLD],
  ]) {
    globalThis.__viewer = { verusId: viewer };
    const m = await card(job, { away: true, onUpdate() {} }, load_);
    assert.equal(says(m), words, `${viewer} ${job.sale.stage}`);
    m.rerender({ job, away: false, onUpdate() {} });
    assert.equal(says(m), '');
  }
});

test('a sealed one without its hire open, as in the list of the jobs and for its seller: its money and its stage, and nothing of what was bought', async () => {
  const sealed = (stage) => saleJob(stage, { sealed: { v: 2 }, datasetTerms: null, description: null, sale: { kind: null, sale: null, sealTo: null, edition: null, editionSha256: null, buy: null, rows: null, bytes: null, price: null, hire: null } });
  for (const viewer of ['iMe', 'iSeller']) {
    globalThis.__viewer = { verusId: viewer };
    for (const stage of EVERY_STAGE) {
      const m = await card(sealed(stage));
      assert.match(m.text(), /An order for 0\.0214 VRSCTEST and Junction41's fee of 0\.00107 VRSCTEST/, `${viewer} ${stage}`);
      assert.doesNotMatch(m.text(), /null|undefined|NaN|orchard/, `${viewer} ${stage}`);
      assert.ok(!m.find((n) => n.type === 'dl'), `${viewer} ${stage}`);
      for (const href of links(m)) assert.doesNotMatch(href, /dataset=|action=/, `${viewer} ${stage}`);
    }
  }
  globalThis.__viewer = { verusId: 'iMe' };
  assert.match((await card(sealed('released'), { onUpdate: () => {} })).text(), /It opens here once this hire is open in this browser\./);
  globalThis.__viewer = { verusId: 'iSeller' };
  assert.doesNotMatch((await card(sealed('released'), { onUpdate: () => {} })).text(), /It opens here|Open your data/);
});
