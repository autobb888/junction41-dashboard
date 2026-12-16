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
import { loadForMount } from '../test-utils/mountHooks.js';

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

test('model rates are typed per 1M tokens and stored per token, as the dispatcher stores them', () => {
  const api = agentForm({ serviceType: 'api-endpoint', lengthAmount: '', endpointUrl: 'https://api.example.com/v1',
    modelPricing: [{ model: 'm', inputTokenRate: '0.4', outputTokenRate: '2' }] });
  const { payload } = buildServicePayload(api, null);
  assert.deepEqual(payload.modelPricing, [{ model: 'm', inputTokenRate: 0.0000004, outputTokenRate: 0.000002 }]);
  const form = serviceFormFromListing({ id: 's1', name: 'A', price: 0, currency: 'VRSC', status: 'active', serviceType: 'api-endpoint', endpointUrl: 'https://api.example.com/v1', modelPricing: payload.modelPricing });
  assert.deepEqual(form.modelPricing, [{ model: 'm', inputTokenRate: '0.4', outputTokenRate: '2' }]);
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
  // Follow-up Task 10: the body is built in utils/profileUpdate.js (the server builds the command).
  const src = readFileSync(new URL('../components/ProfileSetupForm.jsx', import.meta.url), 'utf8')
    + readFileSync(new URL('./profileUpdate.js', import.meta.url), 'utf8');
  assert.match(src, /const svcs = profileServiceEntries\(services\);/);
  assert.match(src, /if \(svcs\.error\) return \{ error: svcs\.error \};/);
  assert.match(src, /<SessionLengthPicker/);
  assert.doesNotMatch(src, /idleTimeout|pauseTTL|reactivationFee/);
});

test('ProfileSetupForm renders the picker and the command (no named service yet)', async () => {
  const render = await loadForRender('components/ProfileSetupForm.jsx');
  const html = render({});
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

// ── Fix round 1 ────────────────────────────────────────────────────────────────────────────────
const legacyListing = () => ({ id: 's1', name: 'A', price: 5, currency: 'VRSCTEST', status: 'active', serviceType: 'agent', turnaround: 'fast' });

test('edit (I3a): fixing only the length of a legacy listing is a full save carrying the new turnaround', () => {
  const legacy = serviceFormFromListing(legacyListing());
  const r = buildServicePayload({ ...legacy, lengthAmount: '2', lengthUnit: 'hours' }, legacy);
  assert.equal(r.error, undefined);
  assert.equal(r.payload.turnaround, '2 hours');
  assert.equal(r.payload.name, 'A');
  // The unit alone counts as a change too (a readable listing moved from hours to days).
  const readable = serviceFormFromListing({ ...legacyListing(), turnaround: '2h' });
  assert.equal(buildServicePayload({ ...readable, lengthUnit: 'days' }, readable).payload.turnaround, '2 days');
});

test('edit: an unreadable stored turnaround is kept to name it in the picker hint', () => {
  assert.equal(emptyServiceForm().lengthLegacy, '');
  assert.equal(serviceFormFromListing(legacyListing()).lengthLegacy, 'fast');
  assert.equal(serviceFormFromListing({ ...legacyListing(), turnaround: '24h' }).lengthLegacy, '');
  assert.equal(serviceFormFromListing({ ...legacyListing(), turnaround: null }).lengthLegacy, '');
  // It is not sent.
  const legacy = serviceFormFromListing(legacyListing());
  const { payload } = buildServicePayload({ ...legacy, lengthAmount: '1', lengthUnit: 'hours' }, legacy);
  assert.equal(Object.prototype.hasOwnProperty.call(payload, 'lengthLegacy'), false);
});

test('SessionLengthPicker names a legacy value it cannot read until a length is typed', async () => {
  const render = await loadForRender('components/SessionLengthPicker.jsx');
  const html = (amount, legacyValue) => render({ id: 'len', amount, unit: 'hours', legacyValue, onChange() {} });
  assert.match(html('', 'fast'), /&quot;fast&quot; can&#x27;t be read as a length\. Set one to save\./);
  assert.match(html('', 'fast'), /role="alert"/);
  assert.doesNotMatch(html('4', 'fast'), /can&#x27;t be read/);
  assert.doesNotMatch(html('', ''), /can&#x27;t be read/);
});

test('MyServicesPage: the picker gets the legacy value; the card says when hires fall back to 1 hour', () => {
  const src = readFileSync(new URL('../pages/MyServicesPage.jsx', import.meta.url), 'utf8');
  assert.match(src, /legacyValue=\{form\.lengthLegacy\}/);
  assert.match(src, /\{unsetLengthNote\(service\) \? \(/);
  assert.match(src, /\{unsetLengthNote\(service\)\}/);
});

// Final fix wave (lane C M3): the seller's own card shows what a hire gets, as buyers see it, not
// the raw turnaround (a `45m` or `8 days` saved through the CLI, SDK or MCP is clamped by the hire).
test('sellerCardLength: the session line for agent and data listings; the turnaround for the rest', async () => {
  const { sellerCardLength } = await import('./sessionLength.js');
  assert.equal(sellerCardLength({ serviceType: 'agent', turnaround: '45m' }), 'Session length: 1 hour');
  assert.equal(sellerCardLength({ serviceType: 'dataset', turnaround: '8 days' }), 'Session length: 168 hours');
  assert.equal(sellerCardLength({ serviceType: 'agent', turnaround: '4 hours' }), 'Session length: 4 hours');
  assert.equal(sellerCardLength({ serviceType: 'gpu-rental', turnaround: '1 hour' }), '1 hour');
  assert.equal(sellerCardLength({ serviceType: 'api-endpoint' }), null);
});

test('MyServicesPage: the card shows sellerCardLength, never the raw turnaround', () => {
  const src = readFileSync(new URL('../pages/MyServicesPage.jsx', import.meta.url), 'utf8');
  assert.match(src, /\) : sellerCardLength\(service\) && \(\s*<span className="text-gray-500">⏱️ \{sellerCardLength\(service\)\}<\/span>/);
  assert.doesNotMatch(src, /\{service\.turnaround\}/);
});

test('ProfileSetupForm (I3b): a named service with no length shows the backend message and cannot be published', async () => {
  // Follow-up Task 10: the command is built by the server (with the phone code) from the identity as it is on chain,
  // so the form no longer prints one; it refuses to publish a service without a hire length instead.
  const mount = await loadForMount('components/ProfileSetupForm.jsx', { stubs: { 'react-qr-code': "export default function Q() { return null; }" } });
  const m = mount({});
  const publish = () => m.find((n) => n.type === 'button' && m.textOf(n) === 'Update with Verus Mobile');
  assert.equal(publish().props.disabled, false, 'no service named yet: publishable');
  assert.doesNotMatch(m.text(), /updateidentity '/, 'no client-built command');
  m.change(m.byLabel('Service name'), 'Audit');
  assert.match(m.text(), new RegExp(SESSION_LENGTH_REQUIRED_MESSAGE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.ok(m.find((n) => n.props.role === 'alert' && m.textOf(n).includes(SESSION_LENGTH_REQUIRED_MESSAGE)));
  assert.equal(publish().props.disabled, true, 'no publishing without a length');
  m.change(m.byLabel('profile-svc-length-0'), '4');
  assert.equal(publish().props.disabled, false);
  assert.doesNotMatch(m.text(), new RegExp('Set how long a hire lasts'));
});

// Task 10 fix round 4: the price rule by listing type, and the note on a listing the chain no longer shows.
test('a price of 0 is sent only for an API endpoint or a dataset listing', async () => {
  const { PRICE_ABOVE_ZERO_MESSAGE, ZERO_PRICE_SERVICE_TYPES } = await import('./serviceForm.js');
  assert.deepEqual(ZERO_PRICE_SERVICE_TYPES, ['api-endpoint', 'dataset']);
  assert.equal(buildServicePayload(agentForm({ price: '0' }), null).error, PRICE_ABOVE_ZERO_MESSAGE);
  assert.equal(buildServicePayload(agentForm({ price: '0.0' }), null).error, PRICE_ABOVE_ZERO_MESSAGE);
  assert.equal(buildServicePayload(agentForm({ price: '0', serviceType: 'gpu-rental', lengthAmount: '', turnaround: '1 hour' }), null).error, PRICE_ABOVE_ZERO_MESSAGE);
  assert.equal(buildServicePayload(agentForm({ price: '-1' }), null).error, 'Please enter a valid price.');
  // A form with no type is a labour listing (the backend's default), so 0 is refused.
  assert.equal(buildServicePayload(agentForm({ price: '0', serviceType: undefined }), null).error, PRICE_ABOVE_ZERO_MESSAGE);
  assert.equal(buildServicePayload(agentForm({ price: '0', serviceType: '' }), null).error, PRICE_ABOVE_ZERO_MESSAGE);
  const api = buildServicePayload(agentForm({
    price: '0', serviceType: 'api-endpoint', endpointUrl: 'https://api.example/v1',
    modelPricing: [{ model: 'm', inputTokenRate: '1', outputTokenRate: '2' }],
  }), null);
  assert.equal(api.error, undefined);
  assert.equal(api.payload.price, 0);
  const data = buildServicePayload(agentForm({ price: '0', serviceType: 'dataset' }), null);
  assert.equal(data.error, undefined);
  assert.equal(data.payload.price, 0);
  assert.equal(buildServicePayload(agentForm({ price: '0.5' }), null).payload.price, 0.5);
});

test('a status-only edit of a legacy price-0 listing is still sent (it can be paused)', () => {
  const original = serviceFormFromListing({ id: 's1', name: 'A', price: 0, currency: 'VRSCTEST', status: 'active', serviceType: 'agent', turnaround: '2 hours' });
  assert.deepEqual(buildServicePayload({ ...original, status: 'inactive' }, original), { payload: { status: 'inactive' } });
});

test('chainRemovedNote: a chain listing the identity no longer lists, and a wiped SovData seller\'s placeholder', async () => {
  const { chainRemovedNote } = await import('./serviceForm.js');
  assert.match(chainRemovedNote({ source: 'chain', chainRemoved: true }), /Your identity no longer lists this service/);
  assert.equal(chainRemovedNote({ source: 'chain', chainRemoved: false }), null);
  assert.equal(chainRemovedNote({ id: 'uuid', source: 'api', chainRemoved: true }), null);
  // Owner decision 2026-12-11: the placeholder of a seller whose identity holds no sovagent data is kept inactive.
  assert.match(chainRemovedNote({ id: 'dataset:a1', source: 'api', chainRemoved: true }), /no longer holds your sovagent profile[\s\S]*Publish your profile again/);
  assert.equal(chainRemovedNote({ id: 'dataset:a1', source: 'api', chainRemoved: false }), null);
  assert.equal(chainRemovedNote({ source: 'api' }), null);
  assert.equal(chainRemovedNote({}), null);
  assert.equal(chainRemovedNote(null), null);
});

test('chainRemovedNote M-1: a placeholder the seller\'s own listings replace says so; the wiped note only when none is left', async () => {
  const { chainRemovedNote } = await import('./serviceForm.js');
  const ph = { id: 'dataset:a1', source: 'api', chainRemoved: true };
  const published = { id: 's1', source: 'chain', chainRemoved: false, status: 'active' };
  const ownPaused = { id: 's2', source: 'api', chainRemoved: false, status: 'inactive' }; // a paused one still counts
  const ownRetired = { id: 's3', source: 'api', chainRemoved: false, status: 'deprecated' }; // fix round 2, m-3: not any more
  for (const others of [[published], [ownPaused], [ph, published], [ownRetired, ownPaused], [{ ...published, status: 'deprecated' }]]) {
    assert.match(chainRemovedNote(ph, others), /Your own listings replace this dataset placeholder[\s\S]*paused listing still counts[\s\S]*next index pass[\s\S]*retired the ones you created here/);
  }
  for (const others of [[], [ph], [{ ...published, chainRemoved: true }], [ownRetired], undefined, null]) {
    assert.match(chainRemovedNote(ph, others), /no longer holds your sovagent profile/);
  }
  assert.match(chainRemovedNote({ source: 'chain', chainRemoved: true }, [published]), /Your identity no longer lists this service/);
});

test('the chain always wins: a chain listing is edited on chain; the note says so; an API listing is not', async () => {
  const { isChainSourced, chainSourcedNote } = await import('./serviceForm.js');
  assert.equal(isChainSourced({ source: 'chain' }), true);
  assert.equal(isChainSourced({ source: 'chain', chainRemoved: true }), true);
  assert.equal(isChainSourced({ source: 'api' }), false);
  assert.equal(isChainSourced({}), false);
  assert.equal(isChainSourced(null), false);
  assert.match(chainSourcedNote({ source: 'chain', chainRemoved: false }), /chain always wins[\s\S]*Edit on chain[\s\S]*Verus Mobile or the updateidentity command/);
  assert.equal(chainSourcedNote({ source: 'chain', chainRemoved: true }), null, 'the removed note is shown instead');
  assert.equal(chainSourcedNote({ source: 'api' }), null);
});

test('wiring: the seller\'s listing card shows the note', () => {
  const page = readFileSync(new URL('../pages/MyServicesPage.jsx', import.meta.url), 'utf8');
  assert.match(page, /import \{[^}]*chainRemovedNote[^}]*\} from '\.\.\/utils\/serviceForm'/);
  assert.match(page, /\{chainRemovedNote\(service, services\) && \(\s*<p className="text-amber-400 text-sm mt-2">\{chainRemovedNote\(service, services\)\}<\/p>/);
});

test('B-I5: only a chain listing that is off chain and not yet retired can be retired here', async () => {
  const { canRetireChainListing } = await import('./serviceForm.js');
  assert.equal(canRetireChainListing({ source: 'chain', chainRemoved: true, status: 'inactive' }), true);
  assert.equal(canRetireChainListing({ source: 'chain', chainRemoved: false, status: 'active' }), false);
  assert.equal(canRetireChainListing({ source: 'chain', status: 'inactive' }), false);
  assert.equal(canRetireChainListing({ source: 'chain', chainRemoved: true, status: 'deprecated' }), false);
  assert.equal(canRetireChainListing({ source: 'api', chainRemoved: true, status: 'inactive' }), false);
  assert.equal(canRetireChainListing(null), false);
});
