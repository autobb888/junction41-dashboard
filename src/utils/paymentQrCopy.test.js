// Task 6: the pay panel brought over from feat/verus-mobile-1.1 promised a conversion with a cap read through
// Number(), which turns the backend's null into "0%". Conversion is off at this branch (acceptsConversion false).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { payConversionText } from './paymentQrCopy.js';

test('payConversionText: no conversion promise unless the API says it converts and gives a numeric cap', () => {
  const off = 'Pay in VRSCTEST. This request does not convert another currency.';
  assert.equal(payConversionText({ acceptsConversion: false, maxEstimatedSlippagePercent: null }, 'VRSCTEST'), off);
  assert.equal(payConversionText({ maxEstimatedSlippagePercent: null }, 'VRSCTEST'), off, 'an older backend without the field');
  assert.equal(payConversionText({ acceptsConversion: true, maxEstimatedSlippagePercent: null }, 'VRSCTEST'), off, 'null is not a 0% cap');
  assert.equal(payConversionText({ acceptsConversion: true, maxEstimatedSlippagePercent: '0.5' }, 'VRSCTEST'), off, 'a string is not a cap');
  assert.equal(payConversionText({ acceptsConversion: true, maxEstimatedSlippagePercent: -1 }, 'VRSCTEST'), off);
  assert.equal(payConversionText(null, ''), 'Pay in the listed currency. This request does not convert another currency.');
  assert.equal(
    payConversionText({ acceptsConversion: true, maxEstimatedSlippagePercent: 0.5 }, 'VRSC'),
    'The phone can take that from VRSC, or convert another currency on this same chain. The conversion cap is 0.5%.',
  );
});

test('the pay panel says it through payConversionText, not a Number() read of the cap', () => {
  // Follow-up Task 8: the pay panel (PaymentQR) moved to its own file, shared by the hire and the leg payments.
  const src = fs.readFileSync(new URL('../components/PaymentQR.jsx', import.meta.url), 'utf8');
  assert.match(src, /\{payConversionText\(qrData, currency\)\}/);
  assert.doesNotMatch(src, /Number\(qrData\.maxEstimatedSlippagePercent\)/);
  assert.doesNotMatch(src, /The conversion cap is \{/);
});
