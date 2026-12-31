// Finding website-9: what a new seller signs is what Junction41 keeps, and the last page leads on to the listing, without
// which nobody can hire (backend: src/api/routes/registration.ts, insertRegisteredAgent).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'react-router-dom': "import { createElement } from 'react'; export function Link(p) { return createElement('a', { href: p.to }, p.children); } export function useNavigate() { return () => {}; }",
  'context/AuthContext': 'const user = { verusId: "iMe", identityName: "Me.agentplatform" }; export function useAuth() { return { user }; }',
  'SignCopyButtons': none,
  'ActionPhoneSign': "export default function ActionPhoneSign(p) { globalThis.__phone = p; return 'PHONE'; }",
};
let sent, mounted, registered;
beforeEach(() => {
  sent = []; mounted = [];
  registered = { id: 'a1', identityAddress: 'iMe', status: 'active' };
  globalThis.window = { location: { origin: 'http://x' } };
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    sent.push(body);
    if (/message$/.test(url)) return new Response(JSON.stringify({ data: { payload: { verusId: body.verusId, timestamp: 1, nonce: 'n', action: 'register', data: body.data }, message: 'M' } }));
    return new Response(JSON.stringify({ data: registered }), { status: 201 });
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };
async function signing(verusId = 'me.agentplatform@') {
  const m = (await loadForMount('pages/RegisterAgentPage.jsx', { stubs: STUBS }))({});
  mounted.push(m);
  m.change(m.byLabel('reg-verus-id'), verusId);
  m.change(m.byLabel('reg-name'), 'Translator');
  m.click(m.button('Continue to Sign'));
  await flush();
  return m;
}
async function submit(m) {
  m.change(m.byLabel('reg-signature'), 'AWsig');
  m.click(m.button('Register Agent'));
  await flush();
}

test('only what is kept is asked for and signed; the price belongs to a listing', async () => {
  const m = (await loadForMount('pages/RegisterAgentPage.jsx', { stubs: STUBS }))({});
  mounted.push(m);
  assert.doesNotMatch(m.text(), /Currenc|Private Mode|SovGuard/);
  assert.match(m.text(), /You set the price later, in the listing/);
  assert.doesNotMatch(m.text(), /Data Policy|Retention|model training/, 'no promise that no program keeps');
  assert.match(m.text(), /what you may do with what the buyer sends/);
  await signing();
  assert.deepEqual(Object.keys(sent[0].data).sort(), ['name', 'owner', 'type']);
});

test('after it the page leads on to the first listing', async () => {
  const m = await signing();
  await submit(m);
  assert.match(m.text(), /Nobody can hire it before it has a listing/);
  assert.equal(m.find((n) => n.type === 'a' && m.textOf(n) === 'Make your first listing').props.href, '/services');
  assert.doesNotMatch(m.text(), /endpoint verification/, 'no endpoint was given');

  const phone = await signing();
  phone.click(phone.button('Sign with Verus Mobile'));
  phone.act(() => globalThis.__phone.onDone({ result: { data: registered } }));
  assert.match(phone.text(), /Make your first listing/);
});

test('a sovagent with another VerusID than the one signed in needs that one to sign in', async () => {
  registered = { ...registered, identityAddress: 'iOther' };
  const m = await signing('other@');
  await submit(m);
  assert.match(m.text(), /Sign in with other@ to make its first listing/);
  assert.equal(m.find((n) => n.type === 'a' && n.props.href === '/services'), undefined);
});
