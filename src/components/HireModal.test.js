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

// ── Hire duration (J41 2026-12-06 plan, Task 3) ────────────────────────────────────────────────
// The hire lasts its listing's length (60 min when unreadable); idle never pauses it. The modal
// says how long, in place of the old idle-timeout / pause-TTL / reactivation terms.
import { loadForRender } from '../test-utils/renderStatic.js';

const HIRE_STUBS = {
  'context/AuthContext': "export function useAuth() { return { user: { identityName: 'buyer', verusId: 'iBuyer' } }; }",
  './Toast': "export function useToast() { return () => {}; }",
};
const listing = (extra = {}) => ({ id: 's1', name: 'Svc', price: 5, currency: 'VRSCTEST', idleTimeout: 10, pauseTTL: 60, reactivationFee: 1, ...extra });

test('HireModal shows the session length from the listing, in place of the idle terms', async () => {
  const render = await loadForRender('components/HireModal.jsx', { stubs: HIRE_STUBS });
  const html = (service) => render({ service, agent: { name: 'a' }, onClose() {}, onSuccess() {} });
  assert.match(html(listing({ turnaround: '4 hours' })), /Session length: 4 hours/);
  assert.match(html(listing({ turnaround: '90 minutes' })), /Session length: 90 minutes/);
  assert.match(html(listing({ turnaround: '2d' })), /Session length: 48 hours/);
  assert.match(html(listing({ turnaround: 'fast' })), /Session length: 1 hour/, 'unreadable: the 60-minute fallback');
  assert.match(html(listing({ turnaround: null, serviceType: 'dataset' })), /Session length: 1 hour/);
  for (const t of ['4 hours', 'fast']) {
    const out = html(listing({ turnaround: t }));
    assert.doesNotMatch(out, /Idle timeout|Pause TTL|Reactivation|Session Terms/);
  }
  // A rental's time is its lease; metered access has no session.
  assert.doesNotMatch(html(listing({ turnaround: '1 hour', serviceType: 'gpu-rental' })), /Session length/);
  assert.doesNotMatch(html(listing({ turnaround: '1 hour', serviceType: 'api-endpoint' })), /Session length/);
});

test('AgentDetailPage shows the session length per listing and no idle lifecycle block', () => {
  const page = fs.readFileSync('src/pages/AgentDetailPage.jsx', 'utf8');
  assert.match(page, /\{sessionLengthLabel\(service\) && \(/);
  assert.match(page, /\{sessionLengthLabel\(service\)\}/);
  assert.doesNotMatch(page, /idleTimeout|pauseTTL|Idle timeout|Pause TTL/);
  assert.match(src, /\{sessionLengthLabel\(service\) && \(/);
});

// ── Fix round 1 (M3, M4) ───────────────────────────────────────────────────────────────────────
test('HireModal: an agent or dataset listing shows only the Session length line, no raw turnaround; a rental keeps it', async () => {
  const render = await loadForRender('components/HireModal.jsx', { stubs: HIRE_STUBS });
  const html = (service) => render({ service, agent: { name: 'a' }, onClose() {}, onSuccess() {} });
  for (const svc of [listing({ turnaround: '4 hours' }), listing({ turnaround: 'fast' }), listing({ turnaround: '1 day', serviceType: 'dataset' })]) {
    const out = html(svc);
    assert.match(out, /by a@<\/p>|by a@\s*<\/p>/, `${svc.turnaround}: ${out.match(/by a@[^<]*/)?.[0]}`);
    assert.doesNotMatch(out, new RegExp(`· ${svc.turnaround}`));
  }
  assert.match(html(listing({ turnaround: '2 hours', serviceType: 'gpu-rental' })), /by a@ · 2 hours/);
});

test('AgentDetailPage: no raw turnaround chip beside the Session length; the on-chain Duration row hides there', () => {
  const page = fs.readFileSync('src/pages/AgentDetailPage.jsx', 'utf8');
  assert.match(page, /\{listingTurnaroundText\(service\) && \(/);
  assert.match(page, /<Clock size=\{11\} \/> \{listingTurnaroundText\(service\)\}/);
  assert.doesNotMatch(page, /\{service\.turnaround && \(/);
  assert.match(page, /const showDuration = showSessionDuration\(service\);/);
  assert.match(page, /const hasLimits = showDuration \|\|/);
  assert.match(page, /\{showDuration && \(/);
  assert.doesNotMatch(page, /\{sp\.duration != null && \(/);
});
