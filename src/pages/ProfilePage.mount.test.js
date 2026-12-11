// Task 10 fix round 1 (I-5): the real profile page in the hooks stand-in (mountHooks.js), children stubbed.
//  - the page shows no one-key updateidentity template (updateidentity replaces the whole content map, so a template
//    wipes the identity's other entries; the server's updateHint is gone too);
//  - a sovagent whose profile already has content gets the edit flow (Verus Mobile + the full merged command), prefilled
//    from the chain; an empty profile still gets the setup form; a buyer gets neither.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  // One user object: the page's effect depends on it, and a new object every render would refetch forever.
  'context/AuthContext': "const auth = { user: { verusId: 'iSeller' } }; export function useAuth() { return auth; }",
  'lucide-react': ['Copy', 'Check', 'ChevronDown', 'ChevronRight', 'ExternalLink', 'Key', 'User', 'Database', 'FileCode', 'AlertTriangle'].map((n) => `export function ${n}() { return null; }`).join('\n'),
  '/ProfileSetupForm': "import { createElement } from 'react'; export default function ProfileSetupForm(p) { (globalThis.__forms ||= []).push(p); return createElement('div', { 'data-testid': p.initial ? 'edit-form' : 'setup-form' }); }",
  '/AuthenticityCard': none, '/MyAuthenticityPanel': none, '/Skeleton': 'export function SkeletonCard() { return null; }', '/IdentitySecurityUpdate': none,
};
const dd = (message) => ({ i4GC1YGEVD21afWudGoFJVdnfjJ5XWnCQv: { version: 1, flags: 96, mimetype: 'text/plain', objectdata: { message }, label: 'k' } });

let mounted;
beforeEach(() => { mounted = []; globalThis.__forms = []; });
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };

async function mountWith({ decoded, isAgent }) {
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith('/v1/me/identity')) {
      return { ok: true, status: 200, json: async () => ({ data: {
        iAddress: 'iSeller', fullyqualifiedname: 'seller.agentplatform.VRSCTEST@', primaryaddresses: ['RA'], revocationauthority: 'iFriend', recoveryauthority: 'iFriend',
        contentmultimap: { k: ['00'] }, contentmap: {}, decoded: { contentmultimap: decoded, contentmap: {} }, schema: {},
        updateHint: "verus -testnet updateidentity '{\"name\":\"seller\",\"contentmultimap\":{\"KEY\":[\"hex_encoded_value\"]}}'",
      } }) };
    }
    return { ok: isAgent, status: isAgent ? 200 : 404, json: async () => ({ data: isAgent ? { id: 'iSeller' } : null }) };
  };
  const mount = await loadForMount('pages/ProfilePage.jsx', { stubs: STUBS });
  const m = mount({});
  mounted.push(m);
  await flush();
  return m;
}
const byTestId = (m, id) => m.find((n) => n.props['data-testid'] === id);
const editSection = (m) => m.find((n) => n.type === 'button' && /Edit your profile/.test(m.textOf(n)));

test('a sovagent with a profile: the edit flow, prefilled from chain; no updateidentity template anywhere', async () => {
  const m = await mountWith({ isAgent: true, decoded: { 'agentplatform::agent.displayname (agent.displayname)': dd('Seller bot') } });
  assert.doesNotMatch(m.text(), /hex_encoded_value|updateidentity Command/, 'the server hint is not shown');
  assert.ok(byTestId(m, 'profile-no-template'));
  assert.ok(editSection(m), 'the edit section is offered');
  m.click(editSection(m));
  await flush();
  assert.ok(byTestId(m, 'edit-form'), 'the edit form is mounted');
  const form = globalThis.__forms.find((p) => p.initial);
  assert.equal(form.initial.values.name, 'Seller bot');
  assert.equal(typeof form.onDone, 'function');
  assert.equal(byTestId(m, 'setup-form'), undefined, 'not the empty-profile form');
});

test('a sovagent with an empty profile: the setup form; a buyer: neither', async () => {
  let m = await mountWith({ isAgent: true, decoded: {} });
  assert.ok(byTestId(m, 'setup-form'));
  assert.equal(editSection(m), undefined);
  m.unmount();
  m = await mountWith({ isAgent: false, decoded: { 'agentplatform::agent.displayname (agent.displayname)': 'x' } });
  assert.equal(byTestId(m, 'setup-form'), undefined);
  assert.equal(editSection(m), undefined);
});
