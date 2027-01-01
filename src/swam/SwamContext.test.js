// Your projects and which of them are tabs, held above the routes (spec 2026-12-15 §9.2a, §9.3).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const PROBE = `
  import { createElement } from 'react';
  import { SwamProvider, useSwam } from './swam/SwamContext';
  function Read() { const s = useSwam(); globalThis.__swam = s; return s.status + ' ' + s.ids.join(','); }
  export default function Probe() { return createElement(SwamProvider, null, createElement(Read)); }`;
const STUBS = {
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__user }; }',
  'utils/api': 'export async function apiFetch(url, within) { return globalThis.__api(url, within); }',
};
const LIST = '/v1/me/jobs?role=buyer&limit=100';
const job = (id, over = {}) => ({ id, jobHash: `h-${id}`, status: 'in_progress', buyerVerusId: 'iMe', sellerVerusId: 'iSeller', serviceType: 'agent', description: `Work ${id}`, amount: 1, currency: 'VRSC', payment: { txid: 't', platformFeeTxid: 'f' }, timestamps: { created: '2026-12-01T10:00:00Z' }, ...over });
const many = (n) => Array.from({ length: n }, (_, i) => job(`p${i + 1}`, { timestamps: { created: `2026-12-${String(i + 1).padStart(2, '0')}T10:00:00Z` } }));
const ok = (data) => ({ ok: true, status: 200, json: async () => ({ data }) });
const no = (status) => ({ ok: false, status, json: async () => ({}) });

let urls, list, one, listeners, stored, mounted, now, realNow;
beforeEach(() => {
  urls = []; list = []; one = {}; listeners = {}; stored = {}; mounted = [];
  globalThis.__user = { verusId: 'iMe' };
  globalThis.window = {
    addEventListener: (ev, fn) => { (listeners[ev] ||= []).push(fn); },
    removeEventListener: (ev, fn) => { listeners[ev] = (listeners[ev] || []).filter((f) => f !== fn); },
    localStorage: { getItem: (k) => stored[k] ?? null, setItem: (k, v) => { stored[k] = v; }, get length() { return Object.keys(stored).length; }, key: (i) => Object.keys(stored)[i] },
  };
  globalThis.__api = async (url) => { urls.push(url); return url === LIST ? (Array.isArray(list) ? ok(list) : list) : (one[url] ?? no(404)); };
  now = 1_000_000;
  realNow = Date.now;
  Date.now = () => now;
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); Date.now = realNow; });

const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
const swam = () => globalThis.__swam;
async function open({ load = true } = {}) {
  const m = (await loadForMount(null, { source: PROBE, stubs: STUBS }))({});
  mounted.push(m);
  m.do = async (fn) => { const r = await m.act(() => fn(swam())); await flush(); return r; };
  if (load) await m.do((s) => s.ensureLoaded());
  return m;
}
const focus = async () => { for (const f of listeners.focus || []) f(); await flush(); };

// As SwamGate does it: the sign-in is known only after the first render, and the part that asks is inside the provider.
test('your hires are read when the sign-in arrives after the page has loaded', async () => {
  list = [job('a')];
  globalThis.__user = null;
  const GATE = `
    import { createElement, useEffect } from 'react';
    import { SwamProvider, useSwam } from './swam/SwamContext';
    import { useAuth } from './context/AuthContext';
    function Gate() {
      const { user } = useAuth(); const s = useSwam(); const me = user?.verusId;
      useEffect(() => { if (me) s.ensureLoaded(); }, [me, s.ensureLoaded]);
      return s.status + ' ' + s.ids.join(',');
    }
    export default function Probe() { return createElement(SwamProvider, null, createElement(Gate)); }`;
  const m = (await loadForMount(null, { source: GATE, stubs: STUBS }))({});
  mounted.push(m);
  globalThis.__user = { verusId: 'iMe' };
  m.rerender({});
  await flush();
  assert.deepEqual(urls, [LIST]);
  assert.equal(m.text(), 'ready a');
});

test('nothing is asked for until the swam is opened, then your hires once', async () => {
  list = [job('a')];
  const m = await open({ load: false });
  await flush();
  assert.deepEqual(urls, []);
  assert.equal(swam().status, 'idle');
  await m.do((s) => s.ensureLoaded());
  await m.do((s) => s.ensureLoaded());
  assert.deepEqual(urls, [LIST]);
  assert.equal(m.text(), 'ready a');
  assert.equal(swam().projects[0].title, 'Work a');
});

test('changing identity clears the projects and loads that identity’s own tabs', async () => {
  list = [job('a'), job('b')];
  stored['j41.swam.tabs.v1:iOther'] = JSON.stringify({ opened: [], closed: ['c'] });
  const m = await open();
  await m.do((s) => s.close('a'));
  assert.deepEqual(swam().ids, ['b']);
  globalThis.__user = { verusId: 'iOther' };
  list = [job('c', { buyerVerusId: 'iOther' }), job('d', { buyerVerusId: 'iOther' })];
  m.rerender({});
  assert.deepEqual(swam().projects, []);
  await m.do((s) => s.ensureLoaded());
  assert.deepEqual(swam().ids, ['d']);
  assert.deepEqual(JSON.parse(stored['j41.swam.tabs.v1:iMe']), { opened: ['b'], closed: ['a'] }, 'the first identity’s tabs are untouched');
});

test('an answer for the previous identity is dropped', async () => {
  let answer;
  globalThis.__api = () => new Promise((r) => { answer = () => r(ok([job('a')])); });
  const m = await open({ load: false });
  m.act(() => swam().ensureLoaded());
  globalThis.__user = { verusId: 'iOther' };
  m.rerender({});
  answer();
  await flush();
  assert.deepEqual(swam().projects, []);
});

test('opening a project older than the list reads it; one that is not yours is said to be so', async () => {
  list = [job('a')];
  one = {
    '/v1/jobs/old': ok(job('old', { status: 'completed' })),
    '/v1/jobs/theirs': ok(job('theirs', { buyerVerusId: 'iX', sellerVerusId: 'iMe' })),
    '/v1/jobs/public': ok({ id: 'public', status: 'completed' }),
    '/v1/jobs/denied': no(403),
    '/v1/jobs/broken': no(500),
  };
  const m = await open();
  assert.equal(await m.do((s) => s.open('old')), 'open');
  assert.deepEqual(swam().ids, ['a', 'old']);
  assert.equal(swam().activeId, 'old');
  for (const id of ['theirs', 'public', 'denied', 'missing']) assert.equal(await m.do((s) => s.open(id)), 'not-yours', id);
  assert.equal(await m.do((s) => s.open('broken')), 'error');
  assert.deepEqual(swam().ids, ['a', 'old']);
  assert.equal(swam().activeId, 'old');
});

test('opening one already in the list asks for nothing', async () => {
  list = [job('a'), job('done', { status: 'completed' })];
  const m = await open();
  assert.deepEqual(swam().ids, ['a']);
  assert.equal(await m.do((s) => s.open('done')), 'open');
  assert.deepEqual(swam().ids, ['a', 'done']);
  assert.deepEqual(urls, [LIST]);
});

// As SwamShell does it: the project in the address is opened from an effect, in the same turn in which the list arrives and
// the hires still running get their tabs.
test('a link to a finished hire opens it, though the hires still running get their tabs in the same turn', async () => {
  list = [job('a'), job('old', { status: 'completed' })];
  const LINK = `
    import { createElement, useEffect } from 'react';
    import { SwamProvider, useSwam } from './swam/SwamContext';
    function Shell() {
      const s = useSwam(); globalThis.__swam = s; const ready = s.status === 'ready';
      useEffect(() => { s.ensureLoaded(); }, [s.ensureLoaded]);
      useEffect(() => { if (ready) s.open('old'); }, [ready, s.open]);
      return s.status + ' ' + s.ids.join(',');
    }
    export default function Probe() { return createElement(SwamProvider, null, createElement(Shell)); }`;
  const m = (await loadForMount(null, { source: LINK, stubs: STUBS }))({});
  mounted.push(m);
  await flush();
  assert.deepEqual([...swam().ids].sort(), ['a', 'old']);
  assert.equal(swam().activeId, 'old');
  assert.deepEqual(JSON.parse(stored['j41.swam.tabs.v1:iMe']).opened.sort(), ['a', 'old']);
});

test('closing the open project moves to its neighbour; closing another leaves it', async () => {
  list = many(3);
  const m = await open();
  await m.do((s) => s.open('p2'));
  assert.equal(await m.do((s) => s.close('p1')), 'p2');
  assert.equal(await m.do((s) => s.close('p2')), 'p3');
  assert.equal(swam().activeId, 'p3');
  assert.equal(await m.do((s) => s.close('p3')), null);
});

test('an eleventh hire waits for you to close one', async () => {
  list = many(10);
  const m = await open();
  const before = swam().ids;
  assert.equal(await m.do((s) => s.hired(job('new'))), 'full');
  assert.deepEqual(swam().ids, before);
  assert.equal(swam().pendingOpen, 'new');
  assert.ok(swam().hidden.includes('new'));
  await m.do((s) => s.resolvePending('p4'));
  assert.equal(swam().pendingOpen, null);
  assert.deepEqual([swam().ids.length, swam().ids.includes('p4'), swam().ids.at(-1), swam().activeId], [10, false, 'new', 'new']);
});

test('keeping all ten leaves the new project out, and it is in the list', async () => {
  list = many(10);
  const m = await open();
  await m.do((s) => s.hired(job('new')));
  await m.do((s) => s.resolvePending(null));
  assert.equal(swam().pendingOpen, null);
  assert.equal(swam().ids.includes('new'), false);
  assert.ok(swam().projects.some((p) => p.id === 'new'));
});

test('a hire with room opens at once', async () => {
  const m = await open();
  assert.equal(await m.do((s) => s.hired(job('new'))), 'open');
  assert.deepEqual([swam().ids, swam().activeId], [['new'], 'new']);
});

test('a hire of which only the number is known is left to its page, which reads it', async () => {
  list = [job('a')];
  const m = await open();
  await m.do((s) => s.hired({ id: 'new' }));
  assert.deepEqual([swam().ids, swam().projects.map((p) => p.id)], [['a'], ['a']]);
});

test('coming back to the window reads the list again, at most once in ten seconds', async () => {
  list = [job('a')];
  await open();
  now += 11_000;
  list = [job('a', { status: 'delivered' })];
  await focus();
  await focus();
  assert.equal(urls.length, 2);
  assert.equal(swam().projects[0].state, 'needs-you');
  now += 11_000;
  await focus();
  assert.equal(urls.length, 3);
});

test('while it is read again after an error the page stays: a spinner in its place would throw away what is open on it', async () => {
  list = no(503);
  const m = await open();
  let answer;
  list = [];
  const real = globalThis.__api;
  globalThis.__api = (url) => new Promise((ok) => { answer = async () => ok(await real(url)); });
  now += 11_000;
  await focus();
  assert.equal(m.text(), 'error');
  await answer(); await flush();
  assert.equal(m.text(), 'ready');
});

test('a window that never opened the swam asks for nothing on focus', async () => {
  await open({ load: false });
  await focus();
  assert.deepEqual(urls, []);
});

test('a failed read keeps what is shown; a failed first read is an error, and focus tries again', async () => {
  list = [job('a')];
  await open();
  now += 11_000;
  list = no(429);
  await focus();
  assert.equal(swam().status, 'ready');
  assert.deepEqual(swam().ids, ['a']);

  const m = await open();
  assert.equal(swam().status, 'error');
  now += 11_000;
  list = [job('b')];
  await focus();
  assert.equal(m.text(), 'ready b');
});

test('a list read does not undo a newer answer about one project', async () => {
  list = [job('a')];
  const m = await open();
  let answer;
  globalThis.__api = () => new Promise((r) => { answer = () => r(ok([job('a'), job('b')])); });
  now += 11_000;
  for (const f of listeners.focus) f();
  now += 10;
  await m.do((s) => s.setJob(job('a', { status: 'delivered' })));
  answer();
  await flush();
  assert.equal(swam().jobsById.a.status, 'delivered');
  assert.ok(swam().jobsById.b);
});

test('a list leaves out the text of the listing that a hire was made with: the one that was read with the hire stays, and everything else is new', async () => {
  const terms = { form: 'offer', sha256: 'aa', text: '7b7d', helpers: null };
  list = [job('a'), job('b', { terms: { form: 'entry', sha256: null } })];
  const m = await open();
  await m.do((s) => s.setJob(job('a', { terms })));
  now += 20_000;
  list = [job('a', { status: 'delivered', terms: { form: 'offer', sha256: 'aa' } }), job('b', { terms: { form: 'entry', sha256: null } })];
  await focus();
  assert.deepEqual([swam().jobsById.a.status, swam().jobsById.a.terms], ['delivered', terms]);
  assert.deepEqual(swam().jobsById.b.terms, { form: 'entry', sha256: null });
  now += 20_000;
  list = [job('a', { terms: { form: 'offer', sha256: 'bb' } }), job('b')];
  await focus();
  assert.deepEqual(swam().jobsById.a.terms, { form: 'offer', sha256: 'bb' }, 'no text of another listing');
  assert.equal(swam().jobsById.b.terms, undefined);
});

test('what only the chat knows marks the tab, and does not loop', async () => {
  list = [job('a')];
  const m = await open();
  await m.do((s) => s.setExtra('a', { budgetRequests: [{ id: 'b', status: 'pending', requester: 'agent' }], unread: 2 }));
  assert.deepEqual(swam().projects[0].needs, { label: 'Answer a budget request' });
  assert.equal(swam().extras.a.unread, 2);
  const renders = m.renders;
  await m.do((s) => s.setExtra('a', { budgetRequests: [{ id: 'b', status: 'pending', requester: 'agent' }], unread: 2 }));
  assert.equal(m.renders, renders);
});

test('whether a hire owes a review: known from its screen, else asked, and no answer never traps a tab', async () => {
  const done = (id) => job(id, { status: 'completed', payment: { txid: 't', platformFeeTxid: 'f', verified: true } });
  list = [done('a'), done('b'), done('c'), done('d'), job('e')];
  one['/v1/reviews/job/h-b'] = ok({ rating: 5 });
  one['/v1/reviews/job/h-c'] = no(500);
  const m = await open();
  urls.length = 0;
  assert.equal(await m.do((s) => s.owesReview('a')), true, '404: none yet');
  assert.equal(await m.do((s) => s.owesReview('b')), false, 'there is one');
  assert.equal(await m.do((s) => s.owesReview('c')), false, 'could not be read');
  assert.equal(await m.do((s) => s.owesReview('e')), false, 'still running');
  assert.deepEqual(urls, ['a', 'b', 'c'].map((id) => `/v1/reviews/job/h-${id}`));
  await m.do((s) => s.owesReview('a'));
  await m.do((s) => s.setExtra('d', { reviewed: false }));
  assert.equal(await m.do((s) => s.owesReview('d')), true);
  assert.equal(urls.length, 3, 'an answer is kept, and what the screen knows is not asked again');
});

test('a server that never answers: the list, a project and the look for a review are given up, not waited for', async () => {
  const later = globalThis.setTimeout;
  let limits = [];
  globalThis.setTimeout = (fn, ms) => { if (ms === 10_000) { limits.push(fn); return 0; } return later(fn, ms); };
  const giveUp = () => { const due = limits; limits = []; due.forEach((fn) => fn()); };
  const hangs = (url, { signal } = {}) => new Promise((resolve, reject) => signal?.addEventListener('abort', () => reject(signal.reason)));
  try {
    const answering = globalThis.__api;
    globalThis.__api = hangs;
    const m = await open();
    assert.equal(m.text(), 'loading');
    giveUp();
    await flush();
    assert.equal(m.text(), 'error');
    globalThis.__api = answering;
    list = [job('a', { status: 'completed' })];
    await m.do((s) => s.refresh({ now: true }));
    globalThis.__api = hangs;
    const results = Promise.all([swam().open('b'), swam().owesReview('a')]);
    await flush();
    giveUp();
    assert.deepEqual(await results, ['error', false]);
  } finally { globalThis.setTimeout = later; }
});

test('a rented computer whose time runs out while the page is open: that it waits for a word comes by itself, and no read is needed for it', async () => {
  const rental = (id, left) => job(id, { status: 'delivered', serviceType: 'gpu-rental', reviewWindowExpiresAt: new Date(now + left).toISOString() });
  const DAY = 24 * 3_600_000;
  list = [rental('soon', 20), rental('later', 40 * DAY), job('c')];
  const waits = [];
  const real = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...more) => { waits.push(ms ?? 0); return real(fn, ms, ...more); };
  try {
    await open();
    const needs = (id) => swam().projects.find((p) => p.id === id).needs?.label ?? null;
    assert.deepEqual([needs('soon'), needs('later')], [null, null]);
    const reads = urls.length;
    now += 21;
    for (let i = 0; i < 50 && !needs('soon'); i++) await new Promise((r) => real(r, 10));
    assert.deepEqual([needs('soon'), needs('later')], ['Confirm or dispute the delivery', null]);
    assert.equal(urls.length, reads);
    // A clock of a browser counts no further than 2^31 - 1 ms, and takes more for nothing at all.
    assert.ok(waits.some((ms) => ms > DAY) && waits.every((ms) => ms <= 2_147_483_647), waits.join());
  } finally { globalThis.setTimeout = real; }
});
