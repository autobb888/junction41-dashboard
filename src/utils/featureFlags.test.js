import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { dataSharingDiscountEnabled, dataDiscountRate } from './featureFlags.js';

const all = { allowTraining: true, allowThirdParty: true, requireDeletion: false };

test('the data-sharing discount is off by default and 0% for every selection', () => {
  assert.equal(dataSharingDiscountEnabled({}), false);
  assert.equal(dataSharingDiscountEnabled({ VITE_DATA_SHARING_DISCOUNT_ENABLED: 'false' }), false);
  assert.equal(dataDiscountRate(all, false), 0);
});

test('flag on: the discount comes back (code path kept)', () => {
  assert.equal(dataSharingDiscountEnabled({ VITE_DATA_SHARING_DISCOUNT_ENABLED: 'true' }), true);
  assert.ok(Math.abs(dataDiscountRate(all, true) - 0.25) < 1e-9);
});

test('HireModal hides the consent checkboxes and never signs a hidden consent', () => {
  const src = fs.readFileSync(new URL('../components/HireModal.jsx', import.meta.url), 'utf8');
  assert.match(src, /\{consentOptionsShown && \(<>\n\s*<label[^\n]*\n\s*<input type="checkbox" checked=\{allowTraining\}/);
  assert.match(src, /Train:\$\{consentOptionsShown && allowTraining \? 'yes' : 'no'\}/);
  assert.doesNotMatch(src, /\(allowTraining \? 0\.10 : 0\)/);
  assert.equal((src.match(/allowTraining: consentOptionsShown && allowTraining,\n\s*allowThirdParty: consentOptionsShown && allowThirdParty,\n\s*requireDeletionAttestation/g) || []).length, 2);
});
