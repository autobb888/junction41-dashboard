// A bounty that is over is only for its poster and those who applied: Junction41 answers 404 to anybody else, and the page says
// what to do. Also: what stands in place of the texts after 90 days. The award: BountyDetailPage.award.test.js.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';
import { RUN_BY } from '../test-utils/runBy.js';
import { WHY_SIGN_IN } from '../utils/whySignIn.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'context/AuthContext': "export function useAuth() { return { user: globalThis.__user, requireAuth(why) { globalThis.__asked++; globalThis.__why = why; } }; }",
  'context/IdentityContext': "export function useDisplayName(v) { return v && `${v.slice(0, 4)}...`; }",
  '../components/Toast': 'export function useToast() { return (m) => globalThis.__toasts.push(m); }',
  '/SignCopyButtons': none, '/Readers': none, 'react-qr-code': none,
  'react-router-dom': `
    import { createElement } from 'react';
    export function useParams() { return { id: 'b1' }; }
    export function Link(p) { return createElement('a', { href: p.to }, p.children); }`,
  'lucide-react': ['Award', 'Clock', 'Users', 'Filter', 'ArrowLeft', 'CheckCircle', 'AlertTriangle'].map((n) => `export function ${n}() { return null; }`).join('\n'),
};
const res = (status, body) => { const r = { ok: status < 400, status, headers: { get: () => null }, json: async () => body, clone: () => r }; return r; };
const poster = { verusId: 'iPoster', identityName: 'poster' };
const application = (id, who) => ({ id, applicant_verus_id: who, message: null, selected: false, created_at: '2026-12-10T00:00:00Z' });
const bounty = (over = {}) => ({
  id: 'b1', title: 'A tide table', description: 'For one year', amount: 5, currency: 'VRSCTEST', status: 'open', poster_verus_id: 'iPoster', max_claimants: 1,
  applications: [application('app-1', 'iAda'), application('app-2', 'iBo')], ...over,
});
const GONE = /No open bounty here\. If it's yours or you applied, sign in\b/;

let answer, posted, mounted;
beforeEach(() => {
  globalThis.__user = null; globalThis.__asked = 0; globalThis.__toasts = [];
  posted = []; mounted = [];
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' } };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
  globalThis.fetch = async (url, init = {}) => {
    if (init.method === 'POST') posted.push(String(url));
    return answer(String(url), init);
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
async function open(stubs = {}) {
  const m = (await loadForMount('pages/BountyDetailPage.jsx', { stubs: { ...STUBS, ...stubs } }))({});
  mounted.push(m);
  await flush();
  return m;
}
const notFound = () => res(404, { error: { code: 'NOT_FOUND', message: 'Bounty not found' } });

test('a 404 says that there is no open bounty and offers to sign in; after signing in, its poster sees it', async () => {
  answer = () => (globalThis.__user?.verusId === 'iPoster' ? res(200, { data: bounty({ status: 'awarded' }) }) : notFound());
  const m = await open();
  assert.match(m.text(), GONE);
  assert.doesNotMatch(m.text(), /Bounty not found/);
  m.click(m.button('Sign in'));
  assert.equal(globalThis.__asked, 1);
  globalThis.__user = poster;
  m.rerender({});
  await flush();
  assert.match(m.text(), /A tide table/);
  assert.doesNotMatch(m.text(), GONE);
});

test('somebody who is signed in and had no part in it reads the same, without a button that does nothing', async () => {
  globalThis.__user = { verusId: 'iSomebody', identityName: 'somebody' };
  answer = notFound;
  const m = await open();
  assert.match(m.text(), GONE);
  assert.match(m.text(), /sign in with that VerusID/);
  assert.throws(() => m.button('Sign in'));
});

test('who signs out sees nothing more of a bounty that is over', async () => {
  globalThis.__user = poster;
  answer = () => (globalThis.__user ? res(200, { data: bounty({ status: 'cancelled' }) }) : notFound());
  const m = await open();
  assert.match(m.text(), /A tide table/);
  globalThis.__user = null;
  m.rerender({});
  await flush();
  assert.match(m.text(), GONE);
  assert.doesNotMatch(m.text(), /A tide table/);
});

test('the page waits for the answer that counts: signed in while it was read, it shows no "not found" in between', async () => {
  const waiting = [];
  answer = () => new Promise((r) => waiting.push(r));
  const m = await open({ 'utils/api': 'export async function apiFetch(url, init) { return globalThis.fetch(url, init); }' });
  globalThis.__user = poster;
  m.rerender({});
  await flush();
  assert.equal(waiting.length, 2);
  waiting[0](notFound());
  await flush();
  assert.doesNotMatch(m.text(), /not found|No open bounty/);
  waiting[1](res(200, { data: bounty({ status: 'awarded' }) }));
  await flush();
  assert.match(m.text(), /A tide table/);
});

test('another failure is not told as a bounty that is over', async () => {
  answer = () => res(500, { error: { code: 'INTERNAL', message: 'Something broke' } });
  const m = await open();
  assert.match(m.text(), /Couldn't load this bounty/);
  assert.doesNotMatch(m.text(), GONE);
});

test('after 90 days the page says that the texts were removed, and keeps the rest', async () => {
  globalThis.__user = poster;
  answer = () => res(200, { data: bounty({ status: 'awarded', title: '', description: '', texts_removed_at: '2026-12-20T00:00:00Z' }) });
  const m = await open();
  assert.match(m.text(), /The texts were removed 90 days after the end/);
  assert.match(m.text(), /5 VRSCTEST.*awarded.*iAda/);
  answer = () => res(200, { data: bounty({ status: 'awarded', texts_removed_at: null }) });
  assert.doesNotMatch((await open()).text(), /texts were removed/);
});

// ── Signed out, and when Junction41 doesn't answer ───────────────────────────────────────────────
test('signed out, an open bounty has a button that says what comes next; one that is over, or your own, has none', async () => {
  answer = () => res(200, { data: bounty() });
  const m = await open();
  m.click(m.button('Sign in to apply'));
  assert.equal(globalThis.__why, WHY_SIGN_IN.apply);
  assert.match(m.text(), /Posted by iPos\.\.\./);
  globalThis.__user = poster;
  m.rerender({});
  await flush();
  assert.throws(() => m.button('Sign in to apply'));
  globalThis.__user = null;
  answer = () => res(200, { data: bounty({ status: 'awarded' }) });
  const over = await open();
  assert.match(over.text(), /A tide table/);
  assert.throws(() => over.button('Sign in to apply'));
});

test('one for a model, from before: it is shown, nobody applies or wins, and its poster can take it back', async () => {
  const OVER = /There are no bounties for a model any more\. Whoever wants to use one hires it from its seller\./;
  const deleted = [];
  answer = (url, { method }) => { if (method === 'DELETE') deleted.push(url); return res(200, { data: method === 'DELETE' ? { status: 'cancelled' } : bounty({ bounty_type: 'api-capability' }) }); };
  for (const who of [null, { verusId: 'iAda', identityName: 'ada' }, { verusId: 'iEve', identityName: 'eve' }]) {
    globalThis.__user = who;
    const m = await open();
    assert.match(m.text(), /A tide table/);
    assert.match(m.text(), OVER);
    assert.throws(() => m.button('Sign in to apply'));
    assert.throws(() => m.button(/^Appl/));
    assert.doesNotMatch(m.text(), /Apply for this Bounty|You can take it back/);
  }
  globalThis.__user = poster;
  const m = await open();
  assert.match(m.text(), /You can take it back\./);
  assert.equal(m.find((n) => n.props.type === 'checkbox'), undefined, 'nobody can be chosen');
  m.click(m.button('Cancel Bounty'));
  m.click(m.button('Click again to confirm cancel'));
  await flush();
  assert.deepEqual([deleted, globalThis.__toasts], [['/v1/bounties/b1'], ['Bounty cancelled']]);
  answer = () => res(200, { data: bounty({ bounty_type: 'job' }) });
  assert.doesNotMatch((await open()).text(), OVER);
});

test('a bounty that could not be read says so with "Try again"; one that is shown stays when a later look fails', async () => {
  const clock = installFakeTimers(Date.parse('2026-12-28T12:00:00Z'));
  try {
    answer = () => res(503, {});
    const m = await open();
    assert.match(m.text(), /^Couldn't load this bounty\. Try again/);
    answer = () => res(200, { data: bounty() });
    m.click(m.button('Try again'));
    await flush();
    assert.match(m.text(), /A tide table/);
    answer = () => res(503, {});
    clock.advance(15_000);
    await flush();
    assert.match(m.text(), /A tide table/);
    assert.doesNotMatch(m.text(), /Couldn't load/);
  } finally { clock.restore(); }
});
