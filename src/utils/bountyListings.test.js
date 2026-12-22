import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { applicableListings, canSubmitApplication, buildBountyApplyMessage, loadApplicableListings, bountyApplyBody } from './bountyListings.js';
import { loadForRender } from '../test-utils/renderStatic.js';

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

// 1.2b behaviour: the listing fetch, the apply body and the picker's render states.
const okRes = (body) => ({ ok: true, status: 200, json: async () => body });

test('the picker loads the applicant\'s own listings and keeps only applicable ones', async () => {
  const calls = [];
  const out = await loadApplicableListings(async (url) => {
    calls.push(url);
    return okRes({ data: [{ id: 'a', status: 'active', service_type: 'agent' }, { id: 'd', status: 'active', service_type: 'dataset' }] });
  });
  assert.deepEqual(calls, ['/v1/me/services']);
  assert.equal(out.error, null);
  assert.deepEqual(out.listings.map((s) => s.id), ['a']);
});

test('a listing fetch that fails is an error, never an empty list', async () => {
  const cases = [
    async () => { throw new TypeError('Failed to fetch'); },
    async () => ({ ok: false, status: 500, json: async () => ({ error: { code: 'INTERNAL', message: 'boom' } }) }),
    async () => ({ ok: false, status: 429, json: async () => { throw new SyntaxError('not json'); } }),
    async () => ({ ok: false, status: 503, json: async () => ({ data: [] }) }),
    async () => okRes({ error: 'no data field' }),
    async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('not json'); } }),
  ];
  for (const fetchFn of cases) {
    const out = await loadApplicableListings(fetchFn);
    assert.equal(out.listings, null);
    assert.equal(out.error, "Couldn't load listings");
  }
  // An applicant with no listing at all is not an error.
  assert.deepEqual(await loadApplicableListings(async () => okRes({ data: [] })), { listings: [], error: null });
});

test('the apply request names the listing', () => {
  assert.deepEqual(
    bountyApplyBody({ serviceId: 'svc-1', message: '', signature: '  AWsig  ', timestamp: 1700000000 }),
    { serviceId: 'svc-1', message: undefined, signature: 'AWsig', timestamp: 1700000000 },
  );
  assert.equal(bountyApplyBody({ serviceId: 'svc-1', message: 'hi', signature: 's', timestamp: 1 }).message, 'hi');
});

test('the listing picker says the fetch failed and offers a retry, not "no listing"', async () => {
  const render = await loadForRender('components/BountyListingPicker.jsx');
  const failed = render({ listings: null, loadError: "Couldn't load listings", onRetry() {}, value: '', onChange() {} });
  assert.match(failed, /Couldn&#x27;t load listings/);
  assert.match(failed, /<button type="button"[^>]*>Retry<\/button>/);
  assert.doesNotMatch(failed, /no active sovagent listing/);
  assert.doesNotMatch(failed, /Loading your listings/);

  // The error wins over an earlier (empty) list.
  const failedAfterEmpty = render({ listings: [], loadError: "Couldn't load listings", onRetry() {}, value: '', onChange() {} });
  assert.match(failedAfterEmpty, /Retry/);
  assert.doesNotMatch(failedAfterEmpty, /no active sovagent listing/);

  const none = render({ listings: [], loadError: null, onRetry() {}, value: '', onChange() {} });
  assert.match(none, /You have no active sovagent listing/);
  assert.doesNotMatch(none, /Couldn&#x27;t load listings|Retry/);

  const loading = render({ listings: null, loadError: null, onRetry() {}, value: '', onChange() {} });
  assert.match(loading, /Loading your listings\.\.\./);
  assert.doesNotMatch(loading, /no active sovagent listing|Retry/);

  const some = render({ listings: [{ id: 's1', name: 'Writer', price: 5, currency: 'VRSCTEST' }], loadError: null, onRetry() {}, value: 's1', onChange() {} });
  assert.match(some, /<option value="s1" selected="">Writer \(5 VRSCTEST\)<\/option>/);
  assert.doesNotMatch(some, /no active sovagent listing|Retry/);
});

// Kept as a source check: the page's effects and handlers need a DOM this repo has no harness
// for. It only pins that the page calls the units tested above.
test('BountyDetailPage uses the tested loader, picker, apply body and submit gate', () => {
  const src = fs.readFileSync(new URL('../pages/BountyDetailPage.jsx', import.meta.url), 'utf8');
  assert.match(src, /loadApplicableListings\(apiFetch\)/);
  assert.match(src, /<BountyListingPicker\b[^>]*\bloadError=\{listingsError\}/s);
  assert.match(src, /JSON\.stringify\(bountyApplyBody\(\{ serviceId: applyServiceId,/);
  assert.match(src, /disabled=\{!canSubmitApplication\(/);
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
