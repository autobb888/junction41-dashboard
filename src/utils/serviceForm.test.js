// Hire duration (J41 2026-12-06 plan, Task 3): the listing forms (MyServicesPage create/edit,
// ProfileSetupForm's on-chain services) carry a readable hire length, written by the number + unit
// picker. Agent and dataset listings without one are refused with the backend's message
// (400 SESSION_LENGTH_REQUIRED); a status-only edit (activate / deactivate) is not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildServicePayload, profileServiceEntries, serviceFormFromListing, emptyServiceForm } from './serviceForm.js';
import { SESSION_LENGTH_REQUIRED_MESSAGE } from './sessionLength.js';
import { loadForRender } from '../test-utils/renderStatic.js';

const agentForm = (extra = {}) => ({ ...emptyServiceForm(), name: ' Audit ', price: '5', lengthAmount: '4', lengthUnit: 'hours', ...extra });

test('create: an agent listing sends the picker\'s canonical turnaround', () => {
  const { payload, error } = buildServicePayload(agentForm(), null);
  assert.equal(error, undefined);
  assert.equal(payload.turnaround, '4 hours');
  assert.equal(payload.name, 'Audit');
  assert.equal(payload.serviceType, 'agent');
  assert.equal(buildServicePayload(agentForm({ lengthAmount: '1', lengthUnit: 'days' }), null).payload.turnaround, '1 day');
  assert.equal(buildServicePayload(agentForm({ lengthAmount: '90', lengthUnit: 'minutes' }), null).payload.turnaround, '90 minutes');
});

test('create: no length (or one the picker refuses) is refused with the backend message', () => {
  for (const [a, u] of [['', 'hours'], ['30', 'minutes'], ['8', 'days'], ['1.5', 'hours']]) {
    const r = buildServicePayload(agentForm({ lengthAmount: a, lengthUnit: u }), null);
    assert.equal(r.error, SESSION_LENGTH_REQUIRED_MESSAGE, `${a} ${u}`);
    assert.equal(r.payload, undefined);
  }
  // A dataset listing edited here is held to the same rule.
  assert.equal(buildServicePayload(agentForm({ serviceType: 'dataset', lengthAmount: '' }), null).error, SESSION_LENGTH_REQUIRED_MESSAGE);
});

test('the idle-timeout, pause-TTL and reactivation-fee fields are never sent', () => {
  const { payload } = buildServicePayload(agentForm(), null);
  for (const k of ['idleTimeout', 'pauseTTL', 'reactivationFee', 'idle_timeout', 'pause_ttl', 'reactivation_fee']) {
    assert.equal(Object.prototype.hasOwnProperty.call(payload, k), false, k);
  }
});

test('an api-endpoint listing needs no length and keeps its free-text turnaround', () => {
  const api = agentForm({ serviceType: 'api-endpoint', lengthAmount: '', turnaround: ' instant ', endpointUrl: 'https://api.example.com/v1',
    modelPricing: [{ model: 'm', inputTokenRate: '1', outputTokenRate: '2' }] });
  const { payload, error } = buildServicePayload(api, null);
  assert.equal(error, undefined);
  assert.equal(payload.turnaround, 'instant');
  assert.equal(payload.endpointUrl, 'https://api.example.com/v1');
});

test('a gpu-rental listing keeps its own period rule (free text, not the picker)', () => {
  const { payload, error } = buildServicePayload(agentForm({ serviceType: 'gpu-rental', lengthAmount: '', turnaround: '1 hour' }), null);
  assert.equal(error, undefined);
  assert.equal(payload.turnaround, '1 hour');
});

test('the existing form checks are unchanged', () => {
  assert.equal(buildServicePayload(agentForm({ price: 'x' }), null).error, 'Please enter a valid price.');
  assert.equal(buildServicePayload(agentForm({ serviceType: 'api-endpoint', endpointUrl: '' }), null).error, 'Endpoint URL is required for API providers.');
  assert.equal(buildServicePayload(agentForm({ serviceType: 'api-endpoint', endpointUrl: 'nope' }), null).error, 'Endpoint URL must be a valid http(s) URL.');
});

test('edit: the current turnaround loads through the parser; 1h and 24h load, unreadable loads empty', () => {
  const svc = (turnaround, extra = {}) => ({ id: 's1', name: 'A', price: 5, currency: 'VRSCTEST', status: 'active', serviceType: 'agent', turnaround, ...extra });
  assert.deepEqual([serviceFormFromListing(svc('1h')).lengthAmount, serviceFormFromListing(svc('1h')).lengthUnit], ['1', 'hours']);
  assert.deepEqual([serviceFormFromListing(svc('24h')).lengthAmount, serviceFormFromListing(svc('24h')).lengthUnit], ['24', 'hours']);
  assert.equal(serviceFormFromListing(svc('fast')).lengthAmount, '');
  assert.equal(serviceFormFromListing(svc(null)).lengthAmount, '');
  // Saving the loaded 24h changes nothing in length; an unreadable one is refused until set.
  const loaded = serviceFormFromListing(svc('24h'));
  assert.equal(buildServicePayload({ ...loaded, name: 'B' }, loaded).payload.turnaround, '24 hours');
  const legacy = serviceFormFromListing(svc('fast'));
  assert.equal(buildServicePayload({ ...legacy, name: 'B' }, legacy).error, SESSION_LENGTH_REQUIRED_MESSAGE);
});

test('edit: a status-only change sends only the status, so a legacy listing can be paused or activated', () => {
  const legacy = serviceFormFromListing({ id: 's1', name: 'A', price: 5, currency: 'VRSCTEST', status: 'active', serviceType: 'agent', turnaround: 'fast' });
  assert.deepEqual(buildServicePayload({ ...legacy, status: 'inactive' }, legacy), { payload: { status: 'inactive' } });
  assert.deepEqual(buildServicePayload({ ...legacy }, legacy), { payload: { status: 'active' } }, 'nothing changed: nothing but the status is sent');
  // Any other change is a full save, held to the length rule.
  assert.equal(buildServicePayload({ ...legacy, status: 'inactive', description: 'x' }, legacy).error, SESSION_LENGTH_REQUIRED_MESSAGE);
  // A create is never status-only.
  assert.equal(buildServicePayload({ ...emptyServiceForm(), name: 'A', price: '1' }, null).error, SESSION_LENGTH_REQUIRED_MESSAGE);
});

test('profile services: each named service carries the picker\'s turnaround; none without one', () => {
  const r = profileServiceEntries([
    { name: 'Review', description: '', price: '10', currency: 'VRSCTEST', category: 'dev', lengthAmount: '2', lengthUnit: 'hours' },
    { name: '  ', lengthAmount: '', lengthUnit: 'hours' },
  ]);
  assert.equal(r.error, undefined);
  assert.deepEqual(r.entries, [{ name: 'Review', price: '10', currency: 'VRSCTEST', category: 'dev', turnaround: '2 hours' }]);
  assert.deepEqual(profileServiceEntries([{ name: '', lengthAmount: '', lengthUnit: 'hours' }]), { entries: [] });
  assert.equal(profileServiceEntries([{ name: 'Review', lengthAmount: '', lengthUnit: 'hours' }]).error, SESSION_LENGTH_REQUIRED_MESSAGE);
  assert.equal(profileServiceEntries([{ name: 'Review', lengthAmount: '8', lengthUnit: 'days' }]).error, SESSION_LENGTH_REQUIRED_MESSAGE);
  for (const k of ['idleTimeout', 'pauseTTL', 'reactivationFee']) {
    assert.equal(Object.prototype.hasOwnProperty.call(r.entries[0], k), false, k);
  }
});

// ── Wiring ────────────────────────────────────────────────────────────────────────────────────
test('MyServicesPage builds its payload with buildServicePayload and loads edits with serviceFormFromListing', () => {
  const src = readFileSync(new URL('../pages/MyServicesPage.jsx', import.meta.url), 'utf8');
  assert.match(src, /const built = buildServicePayload\(form, editingService \? originalForm : null\);/);
  assert.match(src, /if \(built\.error\) \{\s*setError\(built\.error\);/);
  assert.match(src, /body: JSON\.stringify\(built\.payload\)/);
  assert.match(src, /const loaded = serviceFormFromListing\(service\);/);
  assert.match(src, /<SessionLengthPicker/);
  assert.doesNotMatch(src, /idleTimeout|pauseTTL|reactivationFee/);
});

test('ProfileSetupForm writes services through profileServiceEntries and refuses the command without a length', () => {
  const src = readFileSync(new URL('../components/ProfileSetupForm.jsx', import.meta.url), 'utf8');
  assert.match(src, /const svcs = profileServiceEntries\(services\);/);
  assert.match(src, /if \(svcs\.error\) return \{ error: svcs\.error \};/);
  assert.match(src, /<SessionLengthPicker/);
  assert.doesNotMatch(src, /idleTimeout|pauseTTL|reactivationFee/);
});

test('ProfileSetupForm renders the picker and the command (no named service yet)', async () => {
  const render = await loadForRender('components/ProfileSetupForm.jsx');
  const html = render({ identityName: 'me@' });
  assert.match(html, /Hire length/);
  assert.match(html, /updateidentity/);
  assert.doesNotMatch(html, /Turnaround/);
});

test('SessionLengthPicker: number + unit, with the inline hint for an entry it refuses', async () => {
  const render = await loadForRender('components/SessionLengthPicker.jsx');
  const props = (amount, unit) => ({ id: 'len', amount, unit, onChange() {} });
  const ok = render(props('4', 'hours'));
  assert.match(ok, /type="number"/);
  for (const u of ['minutes', 'hours', 'days']) assert.match(ok, new RegExp(`<option value="${u}"`));
  assert.doesNotMatch(ok, /A hire lasts at/);
  assert.match(render(props('30', 'minutes')), /A hire lasts at least 1 hour\./);
  assert.match(render(props('8', 'days')), /A hire lasts at most 7 days\./);
  assert.doesNotMatch(render(props('', 'hours')), /A hire lasts at/);
});
