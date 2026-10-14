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

test('HireModal hides the whole data-handling section and signs only the default terms while off', () => {
  const src = fs.readFileSync(new URL('../components/HireModal.jsx', import.meta.url), 'utf8');
  const sec = src.slice(src.indexOf('{consentOptionsShown && (\n'), src.indexOf('{/* SovGuard Protection */}'));
  for (const control of ['id="hire-data-retention"', 'checked={allowTraining}', 'checked={allowThirdParty}', 'checked={requireDeletion}']) {
    assert.ok(sec.includes(control), `${control} sits inside the hidden section`);
    assert.equal(src.split(control).length, 2, `${control} appears once`);
  }
  assert.match(src, /const effRetention = consentOptionsShown \? dataRetention : 'none';/);
  assert.match(src, /const effRequireDeletion = consentOptionsShown \? requireDeletion : true;/);
  assert.match(src, /Retain:\$\{effRetention\}\|Train:\$\{consentOptionsShown && allowTraining \? 'yes' : 'no'\}\|3rdParty:\$\{consentOptionsShown && allowThirdParty \? 'yes' : 'no'\}\|DelAttest:\$\{effRequireDeletion \? 'yes' : 'no'\}/);
  assert.doesNotMatch(src, /\(allowTraining \? 0\.10 : 0\)/);
  assert.equal((src.match(/retention: effRetention,\n\s*allowTraining: consentOptionsShown && allowTraining,\n\s*allowThirdParty: consentOptionsShown && allowThirdParty,\n\s*requireDeletionAttestation: effRequireDeletion,/g) || []).length, 1);
  // Task 6 (937d0e4): the CLI submit and the wallet request both send buildJobBody(), so the default terms live once.
  assert.match(src, /async function handleSubmit[\s\S]*?body: JSON\.stringify\(\{\n\s*\.\.\.buildJobBody\(\),/);
  assert.match(src, /async function requestConsentChallenge[\s\S]*?body: JSON\.stringify\(\{\n\s*\.\.\.buildJobBody\(\),/);
});
