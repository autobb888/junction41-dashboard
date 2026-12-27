// The coin of the chain has one name on every page: the build's (utils/currency.js). A name that is written out would be the wrong one on another chain.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { NATIVE_CURRENCY } from './utils/currency.js';
import { hireCurrencies } from './utils/hirePrice.js';
import { profileFormFromDecoded } from './utils/profileUpdate.js';
import { emptyServiceForm } from './utils/serviceForm.js';

const SRC = new URL('./', import.meta.url);
/** Where both names have to stand, and in how many lines at most. */
const BOTH = {
  'utils/currency.js': 2, // the name itself, and what may be paid here
  'utils/apiAccess.js': 1, // which chain it is
  'utils/payCode.js': 2, // which chain a payment code is for
  'components/wanted/AnswerWanted.jsx': 1, // a price can have either
  'pages/MyServicesPage.jsx': 2, // the list to choose from
  'components/PostBountyModal.jsx': 4, // the same list, and its first choice: still written out
};

test('no page takes the name of the coin for granted', () => {
  const found = {};
  for (const file of fs.readdirSync(SRC, { recursive: true })) {
    if (!/\.jsx?$/.test(file) || /\.test\.js$|^test-utils\//.test(file)) continue;
    const n = fs.readFileSync(new URL(file, SRC), 'utf8').split('\n').filter((line) => /['"]VRSC(TEST)?['"]/.test(line.replace(/^\s*(\/\/|\*|\/\*).*$/, ''))).length;
    if (n > (BOTH[file] ?? 0)) found[file] = n;
  }
  assert.deepEqual(found, {});
});

test('a listing that names no coin is in the one of this build', () => {
  // Here no build has said it, so it is the name that a build without one has.
  assert.equal(NATIVE_CURRENCY, 'VRSC');
  assert.equal(emptyServiceForm().currency, NATIVE_CURRENCY);
  const services = [{ name: 'Haikus', pricing: [{ amount: '5' }] }];
  assert.equal(profileFormFromDecoded({ 'agentplatform::agent.services (agent.services)': services }).services[0]?.currency, NATIVE_CURRENCY);
  assert.deepEqual(hireCurrencies({ price: 5 }), [{ currency: NATIVE_CURRENCY, ok: true, price: 5 }]);
});
