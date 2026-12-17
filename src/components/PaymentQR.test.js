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
