import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { applicableListings, canSubmitApplication, buildBountyApplyMessage } from './bountyListings.js';

test('only active agent listings are offered', () => {
  const out = applicableListings([
    { id: 'a', status: 'active', service_type: 'agent' },
    { id: 'b', status: 'active' },
    { id: 'c', status: 'inactive', service_type: 'agent' },
    { id: 'd', status: 'active', service_type: 'dataset' },
    { id: 'e', status: 'active', service_type: 'gpu-rental' },
    { id: 'f', status: 'active', service_type: 'api-endpoint' },
  ]);
  assert.deepEqual(out.map((s) => s.id), ['a', 'b']);
  assert.deepEqual(applicableListings(undefined), []);
});

test('submit is disabled until a listing is picked', () => {
  assert.equal(canSubmitApplication({ applying: false, signature: 'sig', serviceId: '' }), false);
  assert.equal(canSubmitApplication({ applying: false, signature: '', serviceId: 's1' }), false);
  assert.equal(canSubmitApplication({ applying: true, signature: 'sig', serviceId: 's1' }), false);
  assert.equal(canSubmitApplication({ applying: false, signature: 'sig', serviceId: 's1' }), true);
});

test('BountyDetailPage wires the picker into the request and the submit gate', () => {
  const src = fs.readFileSync('src/pages/BountyDetailPage.jsx', 'utf8');
  assert.match(src, /applicableListings\(/);
  assert.match(src, /JSON\.stringify\(\{ serviceId: applyServiceId,/);
  assert.match(src, /disabled=\{!canSubmitApplication\(/);
  assert.match(src, /\/v1\/me\/services/);
});

// Wave 2: same golden as the backend, SDK, dispatcher and MCP.
test('J41-BOUNTY-APPLY golden', () => {
  assert.equal(
    buildBountyApplyMessage('b-golden', 'svc-golden', 'iGoldenApplicant', 1700000000),
    'J41-BOUNTY-APPLY|Bounty:b-golden|Service:svc-golden|Applicant:iGoldenApplicant|Ts:1700000000|I apply to claim this bounty with this listing.',
  );
});

test('the bounty page signs the canonical apply message with the listing and session identity', () => {
  const src = fs.readFileSync(new URL('../pages/BountyDetailPage.jsx', import.meta.url), 'utf8');
  assert.match(src, /buildBountyApplyMessage\(id, applyServiceId \|\| '', user\?\.verusId \|\| '', applyTs\)/);
  assert.doesNotMatch(src, /J41-BOUNTY-APPLY\|BountyId:/);
});

test('fix round: a new timestamp and empty signature on listing pick, applicant toggle and failed submit', () => {
  const src = fs.readFileSync(new URL('../pages/BountyDetailPage.jsx', import.meta.url), 'utf8');
  assert.match(src, /onChange=\{e => \{ setApplyServiceId\(e\.target\.value\); freshApply\(\); \}\}/);
  assert.match(src, /setApplyError\(err\.message\);\n\s*freshApply\(\);/);
  assert.match(src, /function toggleApplicant\(appId\) \{\n\s*freshAward\(\);/);
  assert.match(src, /addToast\?\.\(err\.message, 'error'\);\n\s*freshAward\(\);/);
});
