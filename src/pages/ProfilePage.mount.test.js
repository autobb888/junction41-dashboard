// Task 10 fix round 1 (I-5): the real profile page in the hooks stand-in (mountHooks.js), children stubbed.
//  - the page shows no one-key updateidentity template (updateidentity replaces the whole content map, so a template
//    wipes the identity's other entries; the server's updateHint is gone too);
//  - a sovagent whose profile already has content gets the edit flow (Verus Mobile + the full merged command), prefilled
//    from the chain; an empty profile still gets the setup form; a buyer gets neither.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import { loadModule } from '../test-utils/loadModule.js';
import { loadForMount } from '../test-utils/mountHooks.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'react-router-dom': "import { createElement } from 'react'; export function Link(p) { return createElement('a', { href: p.to }, p.children); }",
  'hooks/useServer': 'export function useServer() { return globalThis.__server ?? null; }',
  // One user object: the page's effect depends on it, and a new object every render would refetch forever.
  'context/AuthContext': "const auth = { user: { verusId: 'iSeller' } }; export function useAuth() { return auth; }",
  'lucide-react': ['Copy', 'Check', 'ChevronDown', 'ChevronRight', 'ExternalLink', 'Key', 'User', 'Database', 'FileCode', 'AlertTriangle'].map((n) => `export function ${n}() { return null; }`).join('\n'),
  '/SellerProfileForm': "import { createElement } from 'react'; export default function SellerProfileForm(p) { globalThis.__seller = p; return createElement('div', { 'data-testid': 'seller-form' }); }",
  '/ProfileSetupForm': "import { createElement } from 'react'; export default function ProfileSetupForm(p) { (globalThis.__forms ||= []).push(p); return createElement('div', { 'data-testid': p.initial ? 'edit-form' : 'setup-form' }); }",
  '/AuthenticityCard': none, '/MyAuthenticityPanel': none, '/MyWarnings': "import { createElement } from 'react'; export default function MyWarnings() { return createElement('p', null, 'WARNED OF'); }", '/Skeleton': 'export function SkeletonCard() { return null; }', '/IdentitySecurityUpdate': none,
};
const dd = (message) => ({ i4GC1YGEVD21afWudGoFJVdnfjJ5XWnCQv: { version: 1, flags: 96, mimetype: 'text/plain', objectdata: { message }, label: 'k' } });

let mounted;
beforeEach(() => { mounted = []; globalThis.__forms = []; });
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };

async function mountWith({ decoded, isAgent, schema = {}, parent, content = { k: ['00'] } }) {
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith('/v1/me/identity')) {
      return { ok: true, status: 200, json: async () => ({ data: {
        iAddress: 'iSeller', fullyqualifiedname: 'seller.agentplatform.VRSCTEST@', primaryaddresses: ['RA'], parent, revocationauthority: 'iFriend', recoveryauthority: 'iFriend',
        contentmultimap: content, contentmap: {}, decoded: { contentmultimap: decoded, contentmap: {} }, schema,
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

test('what others are warned of stands on the page of everybody, a buyer too', async () => {
  for (const isAgent of [true, false]) assert.match((await mountWith({ isAgent, decoded: {} })).text(), /WARNED OF/);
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

test('a name below the parent of its kind has the form for such a name, whatever the list of sellers says, and no other', async () => {
  for (const isAgent of [true, false]) {
    // The last one has the older profile too, as a name that was moved below its kind could.
    for (const decoded of [{}, { 'own.er::listing.kind': 'data' }, { 'agentplatform::agent.displayname (agent.displayname)': dd('Seller bot') }]) {
      const m = await mountWith({ isAgent, decoded, parent: 'iHHW5Pa6QkZRJBdEqJTcP4BZ3ZC5v4pRjL' });
      assert.ok(byTestId(m, 'seller-form'));
      assert.equal(globalThis.__seller.now.kind, 'data');
      assert.equal(byTestId(m, 'setup-form'), undefined);
      assert.equal(editSection(m), undefined);
      assert.doesNotMatch(m.text(), /browsing as a buyer|Register as a sovagent/);
      m.unmount();
    }
  }
});

test('the form is open by itself where something on the VerusID isn\'t right, also what stops nobody from hiring', async () => {
  const { keyAddress } = await loadModule('keys/index.ts');
  const hex = (t) => Buffer.from(t).toString('hex');
  const at = (ends) => Object.fromEntries([['listing.kind', 'agent'], ['listing.displayname', 'Alice'], ...(ends ? [['listing.endpoints', ends]] : [])].map(([key, v]) => [keyAddress(key, 'verustest'), [hex(v)]]));
  for (const [ends, isOpen] of [[null, false], ['{"v":1,"program":"https://box.example"}', false], ['{"v":1,"program":"https://box.example:8443"}', true]]) {
    const content = at(ends);
    const m = await mountWith({ isAgent: true, content, decoded: { 'own.er::listing.kind': 'agent', 'own.er::listing.displayname': 'Alice', ...(ends && { 'own.er::listing.endpoints': ends }) }, parent: 'iLNsmcWacTYbtqW52Shi9ArJmJwGXYGXhL' });
    assert.equal(byTestId(m, 'seller-form') !== undefined, isOpen, String(ends));
    m.unmount();
  }
});

test('who only buys is told of the page that every account can have, where Junction41 has them', async () => {
  const page = (m) => m.find((n) => n.type === 'a' && n.props.href === '/my-brand');
  assert.equal(page(await mountWith({ isAgent: false, decoded: {} })), undefined);
  globalThis.__server = { features: ['account-page.v1'] };
  try { assert.ok(page(await mountWith({ isAgent: false, decoded: {} }))); } finally { delete globalThis.__server; }
});

const OLD = {
  label: 'agentplatform::agent.displayname (agent.displayname)', name: 'agentplatform::agent.displayname', short: 'agent.displayname',
  schema: {
    agent: [{ field: 'displayname', iAddress: 'iOldName', definedKey: 'agentplatform::agent.displayname' }, { field: 'type', iAddress: 'iOldType', definedKey: 'agentplatform::agent.type' }],
    session: [{ field: 'params', iAddress: 'iOldSession', definedKey: 'agentplatform::session.params' }],
  },
};
const newNames = (owner) => ({
  label: `${owner}::listing.displayname (agent.displayname)`, name: `${owner}::listing.displayname`, short: 'listing.displayname',
  schema: {
    agent: [{ field: 'displayname', iAddress: 'iNewName', definedKey: `${owner}::listing.displayname` }, { field: 'type', iAddress: 'iNewType', definedKey: `${owner}::agent.type` }],
    session: [{ field: 'params', iAddress: 'iNewSession', definedKey: `${owner}::terms.session` }],
  },
});

test('the key names, their owner and their number are those the API gives: the old names, the new ones, mainnet\'s', async () => {
  for (const [names, owner] of [
    [OLD, 'agentplatform@ on VRSCTEST'],
    [newNames('agentplatform.vrsctest'), 'agentplatform.vrsctest@'],
    [newNames('junction41.vrsc'), 'junction41.vrsc@'],
  ]) {
    const m = await mountWith({ isAgent: true, decoded: { [names.label]: dd('Seller bot'), 'agentplatform.vrsctest::listing.kind': 'data' }, schema: names.schema });
    assert.ok(m.text().includes(`${names.name} → ${names.short} `), `${names.name}, and its own short name beside it`);
    assert.ok(m.text().includes('agentplatform.vrsctest::listing.kind'), 'a key without a field here is shown by its name');
    const section = m.find((n) => n.type === 'button' && /DefinedKey Schema Reference/.test(m.textOf(n)));
    assert.match(m.textOf(section), /\(3 keys\)/);
    m.click(section);
    await flush();
    assert.ok(m.text().replace(/ ([@.])/g, '$1').includes(`These DefinedKeys belong to ${owner}. Use the i-addresses`));
    for (const row of Object.values(names.schema).flat()) assert.ok(m.text().includes(`${row.definedKey} ${row.iAddress}`), row.definedKey);
    if (names !== OLD) assert.doesNotMatch(m.text(), /agentplatform::/);
    m.click(editSection(m));
    await flush();
    assert.equal(globalThis.__forms.filter((p) => p.initial).at(-1).initial.values.name, 'Seller bot', 'the edit form starts from it');
    m.unmount();
  }
});

test('no key name is written down in the website: they come from the API', () => {
  const files = fs.readdirSync('src', { recursive: true }).filter((f) => /\.(jsx?|ts)$/.test(f) && !/\.test\.js$/.test(f) && !/^(hires\/sdk|hireTexts|keys)\//.test(f)); // those are copies of the SDK (copies.test.js, hireTexts/pins.test.js)
  assert.ok(files.length > 200);
  assert.deepEqual(files.filter((f) => /\b(agentplatform|junction41)(\.\w+)?::/i.test(fs.readFileSync(`src/${f}`, 'utf8'))), []);
});
