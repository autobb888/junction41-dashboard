// Paying a refund with a phone: the code that every wallet scans comes first, and a payment needs no switch in the wallet. The
// code is held against what the dispute says is owed, to the buyer of the job.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { payCode, SELLER_R, testId } from '../test-utils/payCodes.js';

const STUBS = { 'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }" };
const BUYER = testId('buyer');
const AGREED = { action: 'refund', refund_percent: 50, refund_txid: null, refund_owed: null };
const job = (over) => ({ id: 'j1', status: 'disputed', amount: 20, currency: 'VRSCTEST', buyerVerusId: BUYER, ...over });
let m, answers;
beforeEach(() => {
  answers = { '/v1/jobs/j1/dispute': { dispute: AGREED } };
  globalThis.fetch = async (url) => {
    const answer = answers[String(url).replace(/^.*(?=\/v1)/, '')];
    if (answer instanceof Promise) return answer;
    return new Response(JSON.stringify(answer ?? { error: { code: 'NOT_FOUND', message: 'Not found' } }), { status: answer ? 200 : 404 });
  };
});
afterEach(() => { if (m?.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };
async function panel(code, { of = job(), dispute = AGREED } = {}) {
  if (m?.mounted) m.unmount();
  answers['/v1/jobs/j1/refund-invoice'] = { data: { ...code, type: 'refund' } };
  answers['/v1/jobs/j1/dispute'] = dispute && { dispute };
  m = (await loadForMount('components/RefundPayPanel.jsx', { stubs: STUBS }))({ job: of });
  await flush();
}
const shown = () => [m.find((n) => n.props?.['data-qr'])?.props['data-qr'], m.find((n) => n.type === 'a')?.props.href];
const { deeplink: OLDER, genericRequestDeeplink: SIGNED, ...TEN } = payCode(BUYER, 10);

test('the signed code first, the older one in its place for another wallet', async () => {
  await panel({ ...TEN, deeplink: OLDER, genericRequestDeeplink: SIGNED });
  assert.deepEqual(shown(), [SIGNED, SIGNED]);
  assert.ok(m.text().replace(/\( | \)/g, (s) => s.trim()).includes(`10 VRSCTEST to the buyer (${BUYER})`), m.text());
  m.click(m.button('Other wallet?'));
  assert.deepEqual(shown(), [OLDER, OLDER]);
  assert.match(m.text(), /It asks for the same payment\. Pay only once\./);
});

test('without a signed code the older one is the code', async () => {
  await panel({ ...TEN, deeplink: OLDER, genericRequestDeeplink: null });
  assert.deepEqual(shown(), [OLDER, OLDER]);
  assert.doesNotMatch(m.text(), /Other wallet/);
});

test('nothing is said of the switch: a payment works without it', async () => {
  await panel({ ...TEN, deeplink: OLDER, genericRequestDeeplink: SIGNED });
  assert.doesNotMatch(m.text(), /experimental/i);
});

test('an agreed part, or what Junction41 says is owed: its code is shown, to the last satoshi', async () => {
  for (const amount of [20, 0.001, 1.23456789, 0.0333333, 87.6543219]) {
    // As the server counts it (backend: payments/refund-pay.ts, refundOwedFor).
    for (const percent of [1, 33, 50, 99, 100]) {
      const code = payCode(BUYER, (amount * percent) / 100);
      await panel(code, { of: job({ amount }), dispute: { ...AGREED, refund_percent: percent } });
      assert.deepEqual(shown(), [code.genericRequestDeeplink, code.genericRequestDeeplink], `${percent}% of ${amount}`);
    }
    for (const status of ['defaulted', 'attach_failed']) for (const [owed, is] of [[null, amount], [0.61728394, 0.61728394], ['0.61728394', 0.61728394]]) {
      const code = payCode(BUYER, is);
      // The percentage that was agreed before doesn't count any more.
      await panel(code, { of: job({ amount, status }), dispute: { ...AGREED, refund_owed: owed } });
      assert.deepEqual(shown(), [code.genericRequestDeeplink, code.genericRequestDeeplink], `${status} ${owed} of ${amount}`);
    }
  }
});

test('a code that pays somebody else or another amount is not shown, and a transaction can still be pasted', async () => {
  const right = payCode(BUYER, 10);
  for (const [what, code] of Object.entries({ 'another address': payCode(testId('somebody else'), 10), 'an R-address': payCode(SELLER_R, 10), 'a satoshi more': payCode(BUYER, 10.00000001), 'the whole price': payCode(BUYER, 20) })) {
    for (const beside of [{ address: right.address, amount: right.amount }, {}]) { // the answer hides it, or owns up to it
      await panel({ ...code, ...beside });
      assert.deepEqual(shown(), [undefined, undefined], what);
      assert.match(m.text(), /This payment code doesn't match your order\. Don't pay\. Reload the page\./, what);
      assert.ok(m.byLabel('Refund transaction ID'), what);
    }
  }
});

test('no code before the dispute is read, and none if it can\'t be read', async () => {
  let answer;
  await panel(payCode(BUYER, 10), { dispute: null });
  assert.deepEqual(shown(), [undefined, undefined]);
  assert.match(m.text(), /Couldn't read how much you owe, so there is no code\. Reload the page\./);
  assert.ok(m.byLabel('Refund transaction ID'));
  m.unmount();

  answers['/v1/jobs/j1/dispute'] = new Promise((done) => { answer = done; });
  m = (await loadForMount('components/RefundPayPanel.jsx', { stubs: STUBS }))({ job: job() });
  await flush();
  assert.deepEqual(shown(), [undefined, undefined]);
  assert.doesNotMatch(m.text(), /Couldn't read|doesn't match/);
  answer(new Response(JSON.stringify({ dispute: AGREED })));
  await flush();
  assert.equal(shown()[0], payCode(BUYER, 10).genericRequestDeeplink);
});

test('a refusal is told, and nothing more', async () => {
  await panel(null);
  answers['/v1/jobs/j1/refund-invoice'] = { error: { code: 'NO_REFUND_PENDING', message: 'No refund is owed on this job' } };
  m.unmount();
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => { const res = await real(url); return String(url).endsWith('/refund-invoice') ? new Response(await res.text(), { status: 400 }) : res; };
  m = (await loadForMount('components/RefundPayPanel.jsx', { stubs: STUBS }))({ job: job() });
  await flush();
  assert.match(m.text(), /No refund is owed on this job/);
  assert.doesNotMatch(m.text(), /to the buyer|Couldn't read|doesn't match/);
});
