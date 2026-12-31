// The bell opens a list (it used to link to the dashboard). Opening it marks nothing read: MCP clients signed in as the
// same identity read the same rows (spec 2026-12-15 §9.4).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount, installFakeTimers } from '../../test-utils/mountHooks.js';
import { testId } from '../../test-utils/payCodes.js';

const STUBS = {
  'react-router-dom': `
    import { createElement } from 'react';
    export function Link(p) { return createElement('a', { href: p.to, onClick: p.onClick }, p.children); }
    export function useLocation() { return { pathname: '/x' }; }`,
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__bellUser }; }',
  'utils/api': 'export async function apiFetch(url, init) { return globalThis.__bellApi(url, init); }',
  '/SwamContext': 'export function useSwam() { return globalThis.__bellSwam; }',
};
const U = (n) => `00000000-0000-4000-8000-00000000000${n}`;
const row = (n, over = {}) => ({ id: U(n), type: 'job.delivered', title: `Title ${n}`, body: `Body ${n}`, jobId: `j${n}`, read: false, createdAt: '2026-12-15 10:00:00+00', ...over });

let calls, rows, clock, mounted;
beforeEach(() => {
  calls = []; rows = [row(1), row(2, { jobId: null })]; mounted = [];
  globalThis.__bellUser = { verusId: 'iMe' };
  globalThis.__bellSwam = { jobsById: {}, refresh() {} };
  globalThis.document = { addEventListener() {}, removeEventListener() {} };
  clock = installFakeTimers(Date.parse('2026-12-15T10:05:00Z'));
  globalThis.fetch = (url, init) => globalThis.__bellApi(url, init);
  globalThis.__bellApi = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : undefined });
    if (init.method === 'POST') { const { ids } = JSON.parse(init.body); rows = rows.filter((r) => !ids.includes(r.id)); return { ok: true, status: 200, json: async () => ({}) }; }
    return { ok: true, status: 200, json: async () => ({ data: rows, meta: { unreadCount: String(rows.length) } }) };
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); clock.restore(); });

const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
const posts = () => calls.filter((c) => c.method === 'POST');
async function bell() {
  const m = (await loadForMount('components/nav/BellMenu.jsx', { stubs: STUBS }))({});
  mounted.push(m);
  await flush();
  return m;
}

test('the count is polled every 30 s and named for a screen reader', async () => {
  const m = await bell();
  assert.ok(m.byLabel('Notifications, 2 unread'));
  clock.advance(30_000);
  await flush();
  assert.equal(calls.filter((c) => c.url.includes('limit=1')).length, 2);
});

test('opening it lists what is new and marks nothing read', async () => {
  const m = await bell();
  m.click(m.byLabel('Notifications, 2 unread'));
  await flush();
  assert.match(m.text(), /Title 1 Body 1 .*Title 2 Body 2/);
  assert.deepEqual(posts(), []);
});

test('pressing one marks that one read and goes to its job', async () => {
  const m = await bell();
  m.click(m.byLabel('Notifications, 2 unread'));
  await flush();
  const link = m.find((n) => n.type === 'a');
  assert.equal(link.props.href, '/jobs/j1');
  m.click(link);
  await flush();
  assert.deepEqual(posts().map((c) => [c.url, c.body]), [['/v1/me/notifications/ack', { ids: [U(1)] }]]);
  assert.doesNotMatch(m.text(), /Title 1/);
  assert.ok(m.byLabel('Notifications, 1 unread'));
});

test('one with no job is still pressed to mark it read', async () => {
  const m = await bell();
  m.click(m.byLabel('Notifications, 2 unread'));
  await flush();
  m.click(m.button('Title 2'));
  await flush();
  assert.deepEqual(posts().map((c) => c.body), [{ ids: [U(2)] }]);
});

test('"Mark all read" sends every one listed', async () => {
  const m = await bell();
  m.click(m.byLabel('Notifications, 2 unread'));
  await flush();
  m.click(m.button('Mark all read'));
  await flush();
  assert.deepEqual(posts().map((c) => c.body), [{ ids: [U(1), U(2)] }]);
  assert.match(m.text(), /Nothing new/);
});

test('nothing new says so; a failed read says so and can be tried again', async () => {
  rows = [];
  const m = await bell();
  m.click(m.byLabel('Notifications'));
  await flush();
  assert.match(m.text(), /Nothing new/);
  assert.doesNotMatch(m.text(), /Mark all read/);

  const good = globalThis.__bellApi;
  globalThis.__bellApi = async () => ({ ok: false, status: 500, json: async () => ({}) });
  const m2 = await bell();
  m2.click(m2.byLabel('Notifications'));
  await flush();
  assert.match(m2.text(), /Couldn't load your notifications/);
  globalThis.__bellApi = good;
  rows = [row(3)];
  m2.click(m2.button('Try again'));
  await flush();
  assert.match(m2.text(), /Title 3/);
});

test('about something you hired it opens that project directly; anything else opens the job page', async () => {
  // Going round by /jobs/:id leaves the swam manager, and with it every half-typed message and open payment.
  rows = [row(1), row(2)];
  globalThis.__bellSwam.jobsById = { j1: {} };
  const m = await bell();
  m.click(m.byLabel('Notifications, 2 unread'));
  await flush();
  assert.deepEqual(m.hosts().filter((n) => n.type === 'a').map((n) => n.props.href), ['/swam/j1', '/jobs/j2']);
});

test('a message that ran out and a refund that is still unpaid open their hire', async () => {
  rows = [row(1, { type: 'job.message_expired' }), row(2, { type: 'job.dispute.refund_unpaid', data: { cycle: 1 } })];
  globalThis.__bellSwam.jobsById = { j1: {} };
  const m = await bell();
  m.click(m.byLabel('Notifications, 2 unread'));
  await flush();
  assert.deepEqual(m.hosts().filter((n) => n.type === 'a').map((n) => n.props.href), ['/swam/j1', '/jobs/j2']);
});

test('something new also reads your hires again, once', async () => {
  let read = 0;
  globalThis.__bellSwam.refresh = () => { read += 1; };
  await bell();
  assert.equal(read, 0, 'what was already there is no news');
  rows = [...rows, row(3)];
  clock.advance(30_000);
  await flush();
  clock.advance(30_000);
  await flush();
  assert.equal(read, 1);
});

test('a notice about a dataset goes to the dataset, one about an order for it to the order, one about an answered card to the card', async () => {
  rows = [
    row(1, { jobId: null, title: 'New edition', data: { sellerVerusId: 'iSeller', datasetId: 'orchard-2026' } }),
    row(2, { title: 'Deleted soon', data: { sellerVerusId: 'iSeller', datasetId: 'orchard-2026' } }),
    row(3, { jobId: null, title: 'Half a notice', data: { sellerVerusId: 'iSeller' } }),
    row(4, { jobId: null, title: 'Odd names', data: { sellerVerusId: 'i/x?', datasetId: 'a&b' } }),
    row(5, { jobId: null, type: 'wanted.answered', title: 'An answer', data: { cardId: 'c1', topic: 'Tides', seller: 'iSeller', answers: 2 } }),
  ];
  const m = await bell();
  m.click(m.byLabel('Notifications, 5 unread'));
  await flush();
  const links = [];
  m.find((n) => { if (n.type === 'a') links.push([m.textOf(n).split(' Body')[0], n.props.href]); return false; });
  assert.deepEqual(links, [['New edition', '/sovagent/iSeller?dataset=orchard-2026'], ['Deleted soon', '/jobs/j2'], ['Odd names', '/sovagent/i%2Fx%3F?dataset=a%26b'], ['An answer', '/wanted/c1']]);
  assert.ok(m.button('Half a notice'), 'nowhere to go: it is only marked read');
  m.click(m.find((n) => n.type === 'a'));
  await flush();
  assert.deepEqual(posts().map((c) => c.body), [{ ids: [U(1)] }]);
});

test('the owner of a sovagent that somebody runs for them finds it on their page, because its hires don\'t open for them', async () => {
  rows = [
    row(1, { type: 'guest.complaint', data: { guestId: 'g1' } }), row(2, { type: 'guest.asked', jobId: null, data: { guestId: 'g2' } }),
    row(3, { type: 'guest.agreed', jobId: null, title: 'For a host', data: { guestId: 'g3' } }),
  ];
  const m = await bell();
  m.click(m.byLabel('Notifications, 3 unread'));
  await flush();
  assert.deepEqual(m.hosts().filter((n) => n.type === 'a').map((n) => n.props.href), ['/hosted', '/hosted']);
  assert.match(m.text(), /For a host/);
});

test('a notice about a brand goes to one\'s own brand', async () => {
  rows = [row(1, { type: 'brand.link_offered', jobId: null, data: { brand: 'iHarbour', offerId: 'o1' } })];
  const m = await bell();
  m.click(m.byLabel('Notifications, 1 unread'));
  await flush();
  assert.equal(m.find((n) => n.type === 'a').props.href, '/my-brand');
});

test('a notice that has the address of an account shows the mark right after its name, and pressing the mark opens nothing', async () => {
  const [host, brand, buyer, me] = ['bell host', 'bell brand', 'bell buyer', 'bell me'].map((n) => testId(n));
  globalThis.__bellUser = { verusId: me };
  rows = [
    row(1, { type: 'guest.asked', jobId: null, title: 'harbor.agentplatform@ offers to run a sovagent for you', body: 'haikus.agentplatform@ would be yours.', data: { guestId: 'g1', host, name: 'haikus.agentplatform@' } }),
    row(2, { type: 'brand.linked', jobId: null, title: `Your account belongs to the brand of ${brand} now`, body: null, data: { brand } }),
    row(3, { title: 'New Job Request', body: `The buyer, ${buyer}, wants to hire you for 5 VRSCTEST.` }),
    row(4, { type: 'wanted.answered', jobId: null, title: 'A seller answered your card: Tides', body: null, data: { cardId: 'c1', sellerVerusId: host } }),
    row(5, { title: 'Job Accepted', body: `${me} was accepted`, data: { sellerVerusId: me } }),
  ];
  const api = globalThis.__bellApi;
  const asked = [];
  globalThis.fetch = async (url, init) => {
    if (!String(url).includes('/v1/warnings')) return api(url, init);
    asked.push(...new URLSearchParams(String(url).split('?')[1]).get('accounts').split(','));
    return new Response(JSON.stringify({ data: [host, brand, buyer].map((account) => ({ account, warning: [{ kind: 'no_answer', times: 1, last: '2027-01-02', text: '1 buyer got no answer', sellerSays: null }] })) }), { status: 200 });
  };
  const m = await bell();
  m.click(m.byLabel('Notifications, 5 unread'));
  await flush();
  await flush();
  assert.deepEqual(asked.sort(), [host, brand, buyer].sort(), 'each once, and not oneself');
  const pieces = (id) => { const out = []; const walk = (n) => { if (typeof n === 'string') out.push(n); else if (Array.isArray(n)) n.forEach(walk); else if (n?.props) { if (n.props['data-warning']) out.push('▲'); else walk(n.props.children); } }; walk(m.hosts().find((n) => n.type === 'a' && m.textOf(n).includes(id))); return out.join('').replace(/\s+/g, ' '); };
  assert.match(pieces('offers to run'), /^harbor\.agentplatform@ ▲ offers to run a sovagent for you ?haikus\.agentplatform@ would be yours\./);
  assert.match(pieces('the brand of'), new RegExp(`the brand of ${brand} ▲ now`));
  assert.match(pieces('New Job Request'), new RegExp(`The buyer, ${buyer} ▲, wants to hire you`));
  assert.match(pieces('answered your card'), /^A seller answered your card: Tides ▲/);
  assert.doesNotMatch(pieces('was accepted'), /▲/);
});

test('a notice that something on the VerusID isn\'t right goes to the profile, which says what', async () => {
  rows = [row(1, { type: 'listing.profile_refused', jobId: null, data: {} })];
  const m = await bell();
  m.click(m.byLabel('Notifications, 1 unread'));
  await flush();
  assert.equal(m.find((n) => n.type === 'a').props.href, '/profile');
});
