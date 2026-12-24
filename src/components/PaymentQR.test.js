// The code of a payment: when Junction41 gives none, its own words say why.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const STUBS = { 'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }" };
let m, answer;
beforeEach(() => { globalThis.fetch = async () => answer(); });
afterEach(() => { if (m?.mounted) m.unmount(); });
const res = (status, body) => () => ({ ok: status < 400, status, json: async () => { if (body === undefined) throw new Error('no JSON'); return body; } });
async function code(reply) {
  answer = reply;
  m = (await loadForMount('components/PaymentQR.jsx', { stubs: STUBS }))({ jobId: 'j1', type: 'fee', amount: 0.1, currency: 'VRSCTEST', watch: false });
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
  return m;
}
const INVOICE = { type: 'fee', address: 'RFee', amount: 0.1, currency: 'VRSCTEST', qrString: 'RFee', deeplink: 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc' };

test('a refusal is told in the words of Junction41, whatever its code', async () => {
  for (const [name, message] of [['JOB_NOT_PAYABLE', 'This job is finished and takes no payment.'], ['LEG_ALREADY_RECORDED', 'This leg is already paid.'], ['A_NEW_ONE', 'Something else.']]) {
    await code(res(409, { error: { code: name, message } }));
    assert.equal(m.text(), message);
    assert.ok(m.find((n) => n.props.role === 'alert'));
  }
});

test('no words, no answer, or no JSON: that the code could not be made', async () => {
  for (const reply of [res(500, {}), res(502), () => { throw new TypeError('Failed to fetch'); }]) assert.equal((await code(reply)).text(), 'Failed to generate payment QR');
});

test('the amount to pay has all its digits', async () => {
  for (const [amount, words] of [[0.00107, '0.00107 VRSCTEST'], [2, '2.0000 VRSCTEST'], [1e-7, '0.0000001 VRSCTEST']]) {
    assert.ok((await code(res(200, { data: { ...INVOICE, amount } }))).text().includes(`to pay ${words} .`), words);
  }
});

const OLDER = INVOICE.deeplink, SIGNED = 'verus://1/abc';
const drawn = () => m.hosts().filter((n) => n.props['data-qr']).map((n) => n.props['data-qr']);
const links = () => m.hosts().filter((n) => n.type === 'a').map((n) => n.props.href);

test('the signed code comes first, and the older one takes its place for another wallet: one code for one payment', async () => {
  await code(res(200, { data: { ...INVOICE, genericRequestDeeplink: SIGNED } }));
  assert.deepEqual([drawn(), links()], [[SIGNED], [SIGNED]]);
  assert.match(m.text(), /It works with the experimental deeplink switch left off\./);
  assert.doesNotMatch(m.text(), /not checked/);
  m.click(m.button('Other wallet?'));
  assert.deepEqual([drawn(), links()], [[OLDER], [OLDER]]);
  assert.match(m.text(), /It asks for the same payment\. Pay only once\./);
  assert.match(m.text(), /to pay 0\.1000 VRSCTEST/);
  m.click(m.button('Back to the first code'));
  assert.deepEqual(drawn(), [SIGNED]);
});

test('without a signed code, or with one that no wallet opens, the older one is the code', async () => {
  for (const genericRequestDeeplink of [null, undefined, 'javascript:alert(1)']) {
    await code(res(200, { data: { ...INVOICE, genericRequestDeeplink } }));
    assert.deepEqual([drawn(), links()], [[OLDER], [OLDER]]);
    assert.doesNotMatch(m.text(), /Other wallet/);
  }
  await code(res(200, { data: { ...INVOICE, deeplink: null } }));
  assert.deepEqual([drawn(), links()], [[], []]);
  assert.match(m.text(), /Payment link unavailable/);
});
