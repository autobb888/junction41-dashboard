// Paying a refund with a phone: the code that every wallet scans comes first, and a payment needs no switch in the wallet.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const OLDER = 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc', SIGNED = 'verus://1/abc';
const STUBS = { 'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }" };
let m, sent;
beforeEach(() => { globalThis.fetch = async () => new Response(JSON.stringify({ data: { amount: 10, currency: 'VRSCTEST', address: 'iBuyer', ...sent } })); });
afterEach(() => { if (m?.mounted) m.unmount(); });
async function panel(codes) {
  sent = codes;
  m = (await loadForMount('components/RefundPayPanel.jsx', { stubs: STUBS }))({ job: { id: 'j1' } });
  for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0));
}
const shown = () => [m.find((n) => n.props?.['data-qr'])?.props['data-qr'], m.find((n) => n.type === 'a')?.props.href];

test('the signed code first, the older one in its place for another wallet', async () => {
  await panel({ deeplink: OLDER, genericRequestDeeplink: SIGNED });
  assert.deepEqual(shown(), [SIGNED, SIGNED]);
  assert.match(m.text(), /10 VRSCTEST to the buyer \( ?iBuyer ?\)/);
  m.click(m.button('Other wallet?'));
  assert.deepEqual(shown(), [OLDER, OLDER]);
  assert.match(m.text(), /It asks for the same payment\. Pay only once\./);
});

test('without a signed code the older one is the code', async () => {
  await panel({ deeplink: OLDER, genericRequestDeeplink: null });
  assert.deepEqual(shown(), [OLDER, OLDER]);
  assert.doesNotMatch(m.text(), /Other wallet/);
});

test('nothing is said of the switch: a payment works without it', async () => {
  await panel({ deeplink: OLDER, genericRequestDeeplink: SIGNED });
  assert.doesNotMatch(m.text(), /experimental/i);
});
