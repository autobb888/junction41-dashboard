// Owner decision 2026-12-11, the chain always wins: a chain listing is paused or retired on chain. The on-chain
// services form (ProfileSetupForm, the identity-update rail) has a status per service, prefilled from the chain; a
// change is sent in the typed profile body; an untouched status is kept (an edit never reactivates a retired service).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { profileFormFromDecoded, profileUpdateBody } from '../utils/profileUpdate.js';

const QR_STUB = "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }";
const dd = (message) => ({ i4GC1YGEVD21afWudGoFJVdnfjJ5XWnCQv: { version: 1, flags: 96, mimetype: 'text/plain', objectdata: { message }, label: 'k' } });
const decoded = {
  'agentplatform::agent.displayname (agent.displayname)': dd('Seller bot'),
  'agentplatform::agent.services (agent.services)': dd(JSON.stringify([
    { name: 'Review', status: 'active', pricing: [{ currency: 'VRSCTEST', amount: '5' }], turnaround: '2 hours' },
    { name: 'Old', status: 'deprecated', pricing: [{ currency: 'VRSCTEST', amount: '3' }], turnaround: '1 hour' },
  ])),
};

let posts;
let mounted;
beforeEach(() => {
  posts = [];
  mounted = [];
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' } };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
  globalThis.fetch = async (url, init = {}) => {
    if ((init.method || 'GET') === 'POST') posts.push({ url: String(url), body: JSON.parse(init.body) });
    const r = { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data: { requestId: 'iReq1', deeplink: 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc', lines: [], status: 'pending' } }) };
    r.clone = () => r;
    return r;
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); };

test('each service has a status, prefilled from the chain; pausing one sends it; the others keep theirs', async () => {
  const mount = await loadForMount('components/ProfileSetupForm.jsx', { stubs: { 'react-qr-code': QR_STUB } });
  const m = mount({ initial: profileFormFromDecoded(decoded) });
  mounted.push(m);
  await flush();
  const selects = m.hosts().filter((n) => n.type === 'select' && n.props['aria-label'] === 'Service status');
  assert.deepEqual(selects.map((s) => s.props.value), ['active', 'deprecated']);
  m.change(selects[0], 'inactive');
  m.click(m.button('Update with Verus Mobile'));
  await flush();
  const body = posts.find((p) => /identity\/update-request$/.test(p.url)).body;
  assert.equal(body.kind, 'profile');
  assert.deepEqual(body.services.map((s) => [s.name, s.status]), [['Review', 'inactive'], ['Old', 'deprecated']]);
});

test('a new service starts listed; an untouched form changes nothing', () => {
  const init = profileFormFromDecoded(decoded);
  assert.deepEqual(profileUpdateBody(init.values, init.services, init), { error: 'Nothing changed: the form matches your identity.' });
  const paused = profileUpdateBody(init.values, init.services.map((s, i) => (i === 0 ? { ...s, status: 'inactive' } : s)), init);
  assert.deepEqual(paused.body.services.map((s) => s.status), ['inactive', 'deprecated']);
});

test('a dispatcher-onboarded service (SovGuard, private mode, payment terms, two prices) is repriced from the form, not refused; its other settings are listed as kept', async () => {
  const mount = await loadForMount('components/ProfileSetupForm.jsx', { stubs: { 'react-qr-code': QR_STUB } });
  const disp = {
    'agentplatform::agent.services (agent.services)': dd(JSON.stringify([{
      name: 'Code review', status: 'active', description: 'Reviews code', category: 'general',
      pricing: [{ currency: 'VRSCTEST', amount: '5' }, { currency: 'VRSCTEST', amount: '5' }],
      turnaround: '1h', paymentTerms: 'prepay', privateMode: false, sovguard: true, resolutionWindow: 60,
    }])),
  };
  const m = mount({ initial: profileFormFromDecoded(disp) });
  mounted.push(m);
  await flush();
  const kept = m.find((n) => n.props && n.props['data-testid'] === 'kept-settings');
  assert.ok(kept, 'the settings the form does not show are named as kept');
  assert.match(m.textOf(kept), /paymentTerms, privateMode, sovguard, resolutionWindow, more than one price/);
  const price = m.hosts().find((n) => n.type === 'input' && String(n.props.value) === '5');
  m.change(price, '7');
  m.click(m.button('Update with Verus Mobile'));
  await flush();
  const post = posts.find((p) => /identity\/update-request$/.test(p.url));
  assert.ok(post, 'sent, not refused');
  assert.deepEqual(post.body.services, [{ name: 'Code review', description: 'Reviews code', price: '7', currency: 'VRSCTEST', category: 'general', status: 'active', previousName: 'Code review', turnaround: '1 hour' }]);
});

test('m-1 (Task 2 fix round 2): a free API endpoint beside a labour service: repricing the labour service sends the endpoint at 0, not refused here (the server checks 0 by the service type)', async () => {
  const mount = await loadForMount('components/ProfileSetupForm.jsx', { stubs: { 'react-qr-code': QR_STUB } });
  const two = {
    'agentplatform::agent.services (agent.services)': dd(JSON.stringify([
      { name: 'Labour', status: 'active', pricing: [{ currency: 'VRSCTEST', amount: '7' }], turnaround: '1 hour' },
      { name: 'Endpoint', status: 'active', serviceType: 'api-endpoint', pricing: [{ currency: 'VRSCTEST', amount: '0' }], turnaround: '1 hour' },
    ])),
  };
  const m = mount({ initial: profileFormFromDecoded(two) });
  mounted.push(m);
  await flush();
  m.change(m.hosts().find((n) => n.type === 'input' && String(n.props.value) === '7'), '8');
  m.click(m.button('Update with Verus Mobile'));
  await flush();
  const post = posts.find((p) => /identity\/update-request$/.test(p.url));
  assert.ok(post, 'sent, not refused');
  assert.deepEqual(post.body.services.map((s) => [s.name, s.price]), [['Labour', '8'], ['Endpoint', '0']]);
});

test('the form names only what Junction41 acts on: active or inactive, and a description of 1,000 characters', async () => {
  const mount = await loadForMount('components/ProfileSetupForm.jsx', { stubs: { 'react-qr-code': QR_STUB } });
  const m = mount({});
  mounted.push(m);
  await flush();
  assert.doesNotMatch(m.text(), /maintenance/);
  assert.match(m.text(), /active or inactive/);
  assert.match(m.text(), /1,000 characters/);
});

test('a description that is too long is said while it is typed, and nothing is sent', async () => {
  const mount = await loadForMount('components/ProfileSetupForm.jsx', { stubs: { 'react-qr-code': QR_STUB } });
  const m = mount({ initial: profileFormFromDecoded(decoded) });
  mounted.push(m);
  await flush();
  const field = () => m.hosts().find((n) => n.type === 'textarea' && n.props['aria-label'] === 'Description');
  m.change(field(), 'd'.repeat(1001));
  assert.match(m.text(), /Description can have at most 1,000 characters \(it has 1,001\)\./);
  m.change(field(), ` ${'d'.repeat(1000)} `);
  assert.doesNotMatch(m.text(), /at most 1,000 characters \(it has/);
});

test('a status "maintenance" that is on chain stays as it is while something else is changed', () => {
  const init = profileFormFromDecoded({ ...decoded, 'agentplatform::agent.status (agent.status)': dd('maintenance') });
  assert.equal(init.values.status, 'maintenance');
  assert.deepEqual(profileUpdateBody({ ...init.values, description: 'New words' }, init.services, init).body, { kind: 'profile', profile: { description: 'New words' } });
});
