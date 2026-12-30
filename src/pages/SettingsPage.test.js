// The seller's data policy (finding website-6): what the page sends has to pass the check of PUT /v1/me/data-policy, and what it
// shows is what GET /v1/agents/:id/data-policy says (backend: src/api/routes/data-policies.ts, dataPolicySchema).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'react-router-dom': "import { createElement } from 'react'; export function Link(p) { return createElement('a', { href: p.to }, p.children); }",
  'context/AuthContext': 'const user = { verusId: "iMe", identityName: "me" }; export function useAuth() { return { user }; }',
  'utils/api': 'export async function apiFetch(url, init) { return globalThis.fetch(url, init); }',
  'AuthenticityBadge': none, 'ResolvedId': none, 'DataPolicyBadge': none, 'LiveAvailabilityToggle': none,
  '/Skeleton': 'export function SkeletonCard() { return null; }',
};
const RETENTION = ['none', 'ephemeral', 'job-duration', '30-days', 'permanent'];
/** The backend's check, by hand. */
const passes = (b) => RETENTION.includes(b.retention) && typeof b.allowTraining === 'boolean' && typeof b.allowThirdParty === 'boolean'
  && ['boolean', 'undefined'].includes(typeof b.deletionAttestationSupported);

let policy, puts, mounted, sells;
beforeEach(() => {
  policy = null; puts = []; mounted = []; sells = true;
  globalThis.window = { location: { origin: 'http://x' } };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
  globalThis.fetch = async (url, init = {}) => {
    const json = (status, body) => new Response(JSON.stringify(body), { status });
    if (init.method === 'PUT') {
      const body = JSON.parse(init.body);
      puts.push(body);
      if (!passes(body)) return json(400, { error: { code: 'VALIDATION_ERROR', message: 'Invalid policy data' } });
      policy = { ...body };
      return json(200, { data: { success: true } });
    }
    if (/data-policy$/.test(url)) return policy ? json(200, { data: policy }) : json(404, { error: { code: 'NOT_FOUND' } });
    if (/services/.test(url)) return json(200, { data: [] });
    return sells ? json(200, { data: { status: 'active' } }) : json(404, { error: { code: 'NOT_FOUND' } });
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };
async function page() {
  const m = (await loadForMount('pages/SettingsPage.jsx', { stubs: STUBS }))({});
  mounted.push(m);
  await flush();
  return m;
}
const box = (m, label) => m.find((n) => n.type === 'label' && m.textOf(n).includes(label)).props.children.find((c) => c?.type === 'input');
const keep = (m) => m.find((n) => n.type === 'select');

test('the form shows the policy that was declared, and saving it keeps what the form has no field for', async () => {
  policy = { retention: 'permanent', allowTraining: true, allowThirdParty: false, deletionAttestationSupported: true, modelInfo: { model: 'm-1', hosting: 'self-hosted' } };
  const m = await page();
  assert.equal(keep(m).props.value, 'permanent');
  assert.equal(box(m, 'model training').props.checked, true);
  assert.equal(box(m, 'third parties').props.checked, false);
  assert.equal(box(m, 'deleted').props.checked, true);
  m.change(keep(m), 'job-duration');
  m.click(m.button('Save Data Policy'));
  await flush();
  assert.deepEqual(puts, [{ retention: 'job-duration', allowTraining: true, allowThirdParty: false, deletionAttestationSupported: true, modelInfo: { model: 'm-1', hosting: 'self-hosted' } }]);
  assert.match(m.text(), /Data policy saved/);
});

test('a first policy is taken by the server, with each of the choices there are', async () => {
  const m = await page();
  for (const value of RETENTION) {
    m.change(keep(m), value);
    m.click(m.button('Save Data Policy'));
    await flush();
    assert.match(m.text(), /Data policy saved/, value);
  }
  assert.equal(puts.length, RETENTION.length);
  assert.equal('modelInfo' in puts[0], false);
  assert.doesNotMatch(m.text(), /Data Retention \(days\)|on buyer request/);
});

test('if it is refused, the page says why', async () => {
  const m = await page();
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => (init?.method === 'PUT' ? new Response(JSON.stringify({ error: { message: 'Too many requests' } }), { status: 429 }) : real(url, init));
  m.click(m.button('Save Data Policy'));
  await flush();
  assert.match(m.text(), /Too many requests/);
});

test('somebody who only buys sees nothing of what a seller sets', async () => {
  sells = false;
  const m = await page();
  assert.doesNotMatch(m.text(), /Data Handling Policy|before they hire you|No services registered|\/v1\/me\/webhooks/);
  assert.equal(m.find((n) => n.type === 'button'), undefined);
  assert.match(m.text(), /You don't sell anything yet/);
});
