// What an account sets for itself. A data policy and a privacy declaration are no more: they stood in Junction41's table alone.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'react-router-dom': "import { createElement } from 'react'; export function Link(p) { return createElement('a', { href: p.to }, p.children); }",
  'context/AuthContext': 'const user = { verusId: "iMe", identityName: "me" }; export function useAuth() { return { user }; }',
  'utils/api': 'export async function apiFetch(url, init) { return globalThis.fetch(url, init); }',
  'AuthenticityBadge': none, 'ResolvedId': none, 'LiveAvailabilityToggle': "import { createElement } from 'react'; export default function Toggle(p) { return createElement('button', { onClick: () => p.onChanged('inactive') }, 'Switch'); }",
  '/Skeleton': 'export function SkeletonCard() { return null; }',
};

let asked, mounted, sells;
beforeEach(() => {
  asked = []; mounted = []; sells = true;
  globalThis.window = { location: { origin: 'http://x' } };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
  globalThis.fetch = async (url, init = {}) => {
    const json = (status, body) => new Response(JSON.stringify(body), { status });
    asked.push(`${init.method ?? 'GET'} ${url}`);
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

test('a seller makes no promise here that no program keeps to: what may be done with the data stands in each order', async () => {
  const m = await page();
  assert.doesNotMatch(m.text(), /Policy|Privacy declaration|self-declared|Retention|Save/i);
  assert.match(m.text(), /says what you may do with what the buyer sends\. You keep none of it once the hire is over, train no model with it, give it to nobody else and sign that it is deleted\./);
  assert.ok(!asked.some((what) => what.includes('data-policy')));
});

test('what a press did is said', async () => {
  const m = await page();
  m.click(m.button('Switch'));
  assert.match(m.text(), /Sovagent unavailable/);
});

test('somebody who only buys sees nothing of what a seller sets', async () => {
  sells = false;
  const m = await page();
  assert.doesNotMatch(m.text(), /what the buyer sends|No services registered|\/v1\/me\/webhooks/);
  assert.equal(m.find((n) => n.type === 'button'), undefined);
  assert.match(m.text(), /You don't sell anything yet/);
});
