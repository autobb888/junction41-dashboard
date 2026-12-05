import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync('src/components/HireModal.jsx', 'utf8');

test('hire needs a listing: every submit path checks hasListing', () => {
  assert.match(src, /const hasListing = Boolean\(service\?\.id\)/);
  assert.match(src, /async function handleSubmit[\s\S]*?if \(!hasListing\)/);
  assert.match(src, /async function requestConsentChallenge[\s\S]*?if \(!hasListing\)/);
  assert.match(src, /disabled=\{consentLoading \|\| !hasListing/);
  assert.match(src, /disabled=\{loading \|\| !hasListing/);
});
