// The offer of a main account to link this one lies in the inbox: what it means is read there before it can be taken.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { effect, HARBOUR } from '../test-utils/brands.js';

const nothing = 'export default function Stub() { return null; }';
const STUBS = {
  'context/AuthContext': 'const user = {}; export function useAuth() { return { user }; }', 'context/IdentityContext': "export function useDisplayName() { return 'harbour@'; }",
  'react-router-dom': "import { createElement } from 'react'; export const Link = ({ to, children, ...p }) => createElement('a', { href: to, ...p }, children);",
  'components/ResolvedId': nothing, 'components/CopyButton': nothing, 'components/JobAcceptPanel': nothing,
  '/IdentityUpdatePhone': "import { createElement } from 'react'; export default function I(p) { globalThis.__write = p; return createElement('p', null, 'WRITE'); }",
};
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };
let calls, status, m;
beforeEach(() => {
  calls = []; status = 'pending'; globalThis.__write = null;
  globalThis.window = { innerWidth: 1200, addEventListener() {}, removeEventListener() {}, location: { origin: 'http://x', href: 'http://x/' } };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url);
    calls.push(`${init.method ?? 'GET'} ${path}`);
    const item = { id: 'o1', type: 'brand_link', status, senderVerusId: HARBOUR, createdAt: '2027-01-04T10:00:00Z', expiresAt: '2027-01-05T10:00:00Z', message: 'harbour@ asks to link your account to its brand.', updateCommand: 'verus updateidentity x' };
    const data = path === '/v1/me/inbox' ? [item] : path === '/v1/me/inbox/o1' ? item : path.endsWith('/effect?as=member') ? effect({ says: ['All of this counts for 90 days.'] }) : { success: true };
    const r = { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data, meta: { pendingCount: 1 } }), clone: () => r };
    return r;
  };
});
afterEach(() => { if (m?.mounted) m.unmount(); });
async function opened() {
  m = (await loadForMount('pages/InboxPage.jsx', { stubs: STUBS }))({});
  await flush();
  m.click(m.button('Link to a Brand'));
  await flush();
}

test('it is read, and then written with the id of the offer', async () => {
  await opened();
  assert.match(m.text(), /harbour@ wants to link your account to its brand/);
  assert.doesNotMatch(m.text(), /WRITE|Dismiss|updateidentity/, 'nothing to write before it is read');
  assert.equal(m.hosts().filter((n) => ['a', 'button'].includes(n.type) && /Look at it/.test(m.textOf(n))).length, 1, 'the offer has the only one');
  assert.ok(!m.hosts().some((n) => n.type === 'a' && n.props.href === '/my-brand'), 'nothing leads away from it');
  m.click(m.button('Look at it'));
  await flush();
  assert.match(m.text(), /All of this counts for 90 days\./);
  assert.deepEqual(globalThis.__write.target, { kind: 'brand_link', offerId: 'o1' });
  assert.equal(globalThis.__write.showLines, true, 'what the phone writes, and what it leaves out, stands there at once');
  status = 'accepted';
  globalThis.__write.onDone();
  await flush();
  assert.match(m.text(), /You said yes to this offer\./);
});

test('no takes it out of the inbox, and one that is over can\'t be taken', async () => {
  await opened();
  m.click(m.button('Say no'));
  await flush();
  assert.ok(calls.includes('POST /v1/me/inbox/o1/reject'));
  assert.match(m.text(), /Select an item to view details/);
  m.unmount();
  status = 'expired';
  await opened();
  assert.match(m.text(), /This offer is no longer open\./);
  assert.ok(!m.hosts().some((n) => n.type === 'button' && /Look at it/.test(m.textOf(n))));
});
