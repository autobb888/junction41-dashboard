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
  for (const [name, message] of [['SALE_NOT_SEALED', 'This order has ended, so there is nothing to pay.'], ['FEE_FIRST', 'Pay the fee first.'], ['LEG_SEEN', 'Your payment is on its way.'], ['A_NEW_ONE', 'Something else.']]) {
    await code(res(409, { error: { code: name, message } }));
    assert.equal(m.text(), message);
    assert.ok(m.find((n) => n.props.role === 'alert'));
  }
});

test('no words, no answer, or no JSON: that the code could not be made', async () => {
  for (const reply of [res(500, {}), res(502), () => { throw new TypeError('Failed to fetch'); }]) assert.equal((await code(reply)).text(), 'Failed to generate payment QR');
});

test('a late payment comes with its last hour, above the code', async () => {
  const words = 'The hour to pay is over, but you can still complete this order.';
  await code(res(200, { data: { ...INVOICE, late: { completeBy: '2026-12-17T11:00:00Z', message: words } } }));
  assert.ok(m.text().startsWith(words), m.text());
  assert.ok(m.find((n) => n.type === 'svg'));
  await code(res(200, { data: INVOICE }));
  assert.ok(!m.text().includes('hour'));
});

test('the amount to pay has all its digits', async () => {
  for (const [amount, words] of [[0.00107, '0.00107 VRSCTEST'], [2, '2.0000 VRSCTEST'], [1e-7, '0.0000001 VRSCTEST']]) {
    assert.ok((await code(res(200, { data: { ...INVOICE, amount } }))).text().includes(`to pay ${words} .`), words);
  }
});

test('an order for a dataset is not told of labour, nor to paste a transaction id', async () => {
  const draw = async (props, invoice) => {
    answer = res(200, { data: invoice });
    m = (await loadForMount('components/PaymentQR.jsx', { stubs: STUBS }))({ jobId: 'j1', type: 'fee', amount: 0.1, currency: 'VRSCTEST', watch: false, ...props });
    for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
    return m.text();
  };
  assert.match(await draw({}, INVOICE), /Labour and the 5% fee are two scans\.\s+The pay scan/);
  assert.doesNotMatch(await draw({ sale: true }, INVOICE), /Labour/);
  const broken = { ...INVOICE, deeplink: 'javascript:alert(1)' };
  assert.match(await draw({}, broken), /paste the txid manually/);
  assert.match(await draw({ sale: true }, broken), /This code can't be shown\. Reload the page\./);
  assert.doesNotMatch(m.text(), /txid/);
});
