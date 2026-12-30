// The sign-in window for somebody who was away for more than an hour: one scan, only by the same VerusID, and nothing else to press.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';

const MIA = { verusId: 'iMiaMiaMiaMiaMiaMiaMiaMiaMiaMiaMia1', identityName: 'mia' };
const ANN = { verusId: 'iAnnAnnAnnAnnAnnAnnAnnAnnAnnAnnAnn1', identityName: 'ann' };
const WHY = 'You were away for a while. Scan once to go on.';
const STUBS = {
  'context/AuthContext': 'export const useAuth = () => globalThis.__auth;',
  'react-router-dom': 'export function useNavigate() { return () => {}; }',
};
let clock, mounted, codes, confirmed, signed, refuses, done, logins, scannedAt;
beforeEach(() => {
  clock = installFakeTimers(Date.parse('2026-12-30T12:00:00Z'));
  [mounted, codes, confirmed, signed, refuses, done, logins] = [null, 0, [], new Map(), null, 0, []];
  const kept = new Map([['j41_had_hire_key', '1'], ['j41_recent_ids', '["ann@"]']]); // this browser had the key of hires before
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/', host: 'x' } };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } };
  globalThis.__auth = { user: MIA, leftHere: null, forgetHere() {}, login: async (...a) => { logins.push(a); return {}; } };
  globalThis.fetch = async (url, options = {}) => {
    const [, status] = /consent\/status\/(.+)$/.exec(url) ?? [];
    const [, confirm] = /consent\/confirm\/(.+)$/.exec(url) ?? [];
    if (status) return new Response(JSON.stringify({ data: signed.has(status) ? { status: 'awaiting_confirm', ...signed.get(status) } : { status: 'pending' } }));
    if (confirm) {
      confirmed.push(confirm);
      return refuses ? new Response(JSON.stringify({ error: { message: refuses } }), { status: 503 }) : new Response('{"data":{}}');
    }
    assert.match(String(url), /consent\/challenge\?protocol=genreq$/);
    assert.equal(options.method, undefined, 'a sign-in only, without the key');
    codes += 1;
    return new Response(JSON.stringify({ data: { challengeId: `c${codes}`, protocol: 'genreq', challengeHash: 'a'.repeat(64), requestSignature: 's', deeplink: `i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/c${codes}`, qrDataUrl: 'data:image/png;base64,AAAA', expiresAt: '2099-01-01T00:00:00Z' } }));
  };
});
afterEach(() => { if (mounted?.mounted) mounted.unmount(); clock.restore(); });
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => { setTimeout(r, 0); }); };
const poll = async () => { clock.advance(2000); await flush(); };
async function open(only = MIA) {
  mounted = (await loadForMount('components/AuthModal.jsx', { stubs: STUBS }))({ isOpen: true, why: WHY, only, onClose() {}, onSuccess: (at) => { done += 1; scannedAt = at; } });
  await flush();
  return mounted;
}

test('it says why it is there and who can go on, and offers nothing that belongs to a first sign-in', async () => {
  const m = await open();
  assert.match(m.text(), /You were away for a while\. Scan once to go on\. ?Sign in as mia ?\./);
  assert.doesNotMatch(m.text(), /No VerusID yet|free VerusID|key that reads your hires/);
});

test('their phone has signed: that is all, there is nothing more to press', async () => {
  await open();
  signed.set('c1', MIA);
  await poll();
  assert.deepEqual([confirmed, done], [['c1'], 1]);
});

test('somebody else has signed: they don\'t get in, and the window says who it was and shows a new code', async () => {
  const m = await open();
  signed.set('c1', ANN);
  await poll();
  assert.deepEqual([confirmed, done, codes], [[], 0, 2]);
  assert.match(m.text(), /Only mia can go on here.*Expires/, 'above the code: the window can be too high for the screen, and below it nobody would see that');
  const problem = m.find((n) => n.props?.role === 'alert');
  let shown = null;
  problem.props.ref({ scrollIntoView: (how) => { shown = how; } });
  assert.deepEqual(shown, { block: 'nearest' });
  assert.match(m.textOf(problem), /^That was ann\. Only mia can go on here\. Scan the new code with mia\.$/);
  signed.set('c2', MIA);
  await poll();
  assert.deepEqual([confirmed, done], [['c2'], 1]);
});

test('the server didn\'t answer the confirmation: they can press for it, and need no second scan', async () => {
  refuses = 'Try again in a moment.';
  const m = await open();
  signed.set('c1', MIA);
  await poll();
  assert.equal(done, 0);
  assert.match(m.text(), /Try again in a moment\./);
  refuses = null;
  m.click(m.button('Continue as mia'));
  await flush();
  assert.deepEqual([confirmed, done], [['c1', 'c1'], 1]);
});

test('with a command it is the same VerusID too: the field can\'t be changed', async () => {
  const m = await open();
  m.click(m.button('Advanced (CLI)'));
  const field = m.find((n) => n.type === 'input');
  assert.deepEqual([field.props.value, field.props.readOnly], ['mia', true]);
  assert.match(m.text(), new RegExp(`signmessage '${MIA.verusId}' 'a{64}'`));
  assert.doesNotMatch(m.text(), /ann@/);
  m.act(() => m.find((n) => n.type === 'textarea').props.onChange({ target: { value: 'sig' } }));
  m.act(() => m.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} }));
  await flush();
  assert.deepEqual([logins, done], [[['c1', MIA.verusId, 'sig']], 1]);
  assert.equal(scannedAt, Date.now());
});

test('who has no name is called by their address; at a first sign-in everything is as it was', async () => {
  assert.match((await open({ verusId: MIA.verusId, identityName: null })).text(), new RegExp(`Sign in as ${MIA.verusId} ?\\.`));
  mounted.unmount();
  localStorage.removeItem('j41_had_hire_key');
  const m = await open(null);
  assert.match(m.text(), /No VerusID yet\?/);
  signed.set(`c${codes}`, ANN);
  await poll();
  assert.deepEqual([confirmed, done], [[], 0]);
  assert.match(m.text(), /Continue as ann/);
});
