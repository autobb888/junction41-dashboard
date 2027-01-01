// Paying a refund with a phone: the code that every wallet scans comes first, and a payment needs no switch in the wallet. The
// code is held against what the dispute says is owed, to the buyer of the job.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';
import { payCode, SELLER_R, testId } from '../test-utils/payCodes.js';
import { RUN_BY } from '../test-utils/runBy.js';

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
  const ONCE = /After you have paid, it can take half a minute until this page shows it\. Scan each code only once\./;
  assert.match(m.text(), ONCE);
  await panel({ ...TEN, deeplink: OLDER, genericRequestDeeplink: SIGNED }, { dispute: null });
  assert.doesNotMatch(m.text(), ONCE, 'there is no code');
});

test('whoever runs the sovagent for its owner gets no code and no field: the owner was paid, and pays it back', async () => {
  await panel({ ...TEN, deeplink: OLDER, genericRequestDeeplink: SIGNED }, { of: job({ runBy: RUN_BY }) });
  assert.deepEqual(shown(), [undefined, undefined]);
  assert.equal(m.hosts().filter((n) => n.type === 'input' || n.type === 'button').length, 0);
  assert.match(m.text(), /The owner of this sovagent pays this back\. It waits for them on their page “Run for you”\./);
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
  for (const [what, code] of Object.entries({ 'another address': payCode(testId('somebody else'), 10), 'an R-address': payCode(SELLER_R, 10), 'a satoshi more': payCode(BUYER, 10.00000001), 'the whole price': payCode(BUYER, 20), 'another signer': payCode(BUYER, 10, { signer: testId('signer') }) })) {
    for (const beside of [{ address: right.address, amount: right.amount }, {}]) { // the answer hides it, or owns up to it
      await panel({ ...code, ...beside });
      assert.deepEqual(shown(), [undefined, undefined], what);
      assert.match(m.text(), /This payment code doesn't match your order\. Don't pay\. Reload the page\./, what);
      assert.ok(m.byLabel('Refund transaction ID'), what);
    }
  }
});

test('a code with an end is asked for again every 10 minutes, and one that came out wrong takes the shown one away', async () => {
  const clock = installFakeTimers(1e12);
  const page = globalThis.document;
  globalThis.document = { visibilityState: 'visible' };
  const real = globalThis.fetch;
  let status = 200, asked = 0;
  globalThis.fetch = async (url) => { const res = await real(url); if (!String(url).endsWith('/refund-invoice')) return res; asked += 1; return new Response(await res.text(), { status }); };
  const pass = async (minutes) => { for (let s = 0; s < minutes * 60; s += 30) { clock.advance(30_000); await flush(); } };
  const code = (lastBlock) => payCode(BUYER, 10, { lastBlock });
  try {
    await panel(code(1400090));
    assert.equal(shown()[0], code(1400090).genericRequestDeeplink);
    answers['/v1/jobs/j1/refund-invoice'] = { data: code(1400100) };
    await pass(9.5);
    assert.equal(asked, 1);
    globalThis.document.visibilityState = 'hidden';
    await pass(5);
    assert.equal(asked, 1, 'nobody looks');
    globalThis.document.visibilityState = 'visible';
    await pass(0.5);
    assert.equal(shown()[0], code(1400100).genericRequestDeeplink);

    status = 503;
    await pass(10);
    assert.equal(shown()[0], code(1400100).genericRequestDeeplink, 'no answer: the code stays');
    status = 500;
    answers['/v1/jobs/j1/refund-invoice'] = { error: { code: 'PAY_CODE_MISMATCH', message: 'x' } };
    await pass(1);
    assert.deepEqual(shown(), [undefined, undefined]);
    assert.match(m.text(), /You can't pay right now: .* Don't pay another way\. This page asks again by itself\./);
    status = 200;
    answers['/v1/jobs/j1/refund-invoice'] = { data: code(1400130) };
    await pass(1);
    assert.equal(shown()[0], code(1400130).genericRequestDeeplink);
    assert.doesNotMatch(m.text(), /You can't pay/);
    m.unmount();
    assert.deepEqual(clock.active(), []);

    asked = 0;
    await panel(code(null));
    await pass(30);
    assert.equal(asked, 1, "today's code has no end");
  } finally {
    globalThis.document = page;
    clock.restore();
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

test('the buyer that it goes to has the badge, if there is a warning about them', async () => {
  const buyer = testId('refund buyer');
  answers[`/v1/warnings?accounts=${buyer}`] = { data: [{ account: buyer, warning: [{ kind: 'complaints_wrong', times: 4, last: '2027-01-02', text: 'Complained 4 times without being right', sellerSays: null }] }] };
  const { deeplink, genericRequestDeeplink, ...rest } = payCode(buyer, 10);
  await panel({ ...rest, deeplink, genericRequestDeeplink }, { of: job({ buyerVerusId: buyer }) });
  assert.ok(m.hosts().some((n) => n.props['aria-label']?.startsWith('Warning about the buyer.')));
});
