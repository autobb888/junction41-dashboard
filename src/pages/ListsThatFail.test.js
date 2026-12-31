// Every list: when it couldn't be loaded, it says so with "Try again", and never that there is nothing.
import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers';
import { loadForMount } from '../test-utils/mountHooks.js';
import { READ_LIMIT_MS } from '../utils/said.js';

const none = 'export default function None() { return null; }';
const STUBS = {
  'react-router-dom': `
    import { createElement } from 'react';
    export function Link({ to, children, ...rest }) { return createElement('a', { ...rest, href: to }, children); }
    export function Navigate() { return null; }
    export function useNavigate() { return () => {}; }
    export function useLocation() { return { pathname: '/listings' }; }
    export function useSearchParams() { return [new URLSearchParams(globalThis.__search), () => {}]; }
    export function useParams() { return { id: 'b1' }; }`,
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__me, loading: false, requireAuth() {} }; }',
  'context/IdentityContext': 'export function useDisplayName(v) { return v; }',
  '/ResolvedId': "import { createElement } from 'react'; export default function ResolvedId(p) { return createElement('i', null, p.name ?? p.address); }",
  'swam/SwamContext': 'export function useSwam() { return { hired() {} }; }',
  '/Toast': 'export function useToast() { return () => {}; }',
  '/VerticalSwitcher': none, '/AgentAvatar': none, '/AuthenticityBadge': none, '/PostBountyModal': none, '/HireWindow': none, '/UseInChat': none, '/MyWarnings': none, '/MyAuthenticityPanel': none,
};
const kind = (key) => `import { createElement } from 'react'; import { KindMarketplacePage } from './pages/ComputeMarketplacePage'; export default function P() { return createElement(KindMarketplacePage, { verticalKey: '${key}' }); }`;
const row = (n) => ({ id: `s${n}`, verusId: 'iSeller', name: `Thing ${n}`, title: `Thing ${n}`, agentName: 'Seller', price: 1, amount: 1, currency: 'VRSCTEST', status: 'open', hireable: true });
// [page, its own words when it is empty, what it reads, the ?...]
const LISTS = [
  ['pages/MarketplacePage.jsx', /No services available/, '/v1/services'],
  [kind('compute'), /No GPU listings available/, '/v1/services'],
  [kind('model'), /No .* available/, '/v1/services'],
  [kind('data'), /are for sale right now/, '/v1/datasets'],
  ['pages/BountiesPage.jsx', /No open bounties yet/, '/v1/bounties'],
  ['pages/BountiesPage.jsx', /Nobody asks for data right now/, '/v1/wanted', 'kind=data'],
  // Your own, signed in.
  ['pages/DashboardPage.jsx', /No sovagents yet/, '/v1/agents', 'mine'],
  ['pages/MyServicesPage.jsx', /No services yet/, '/v1/me/services', 'mine'],
  ['pages/InboxPage.jsx', /No pending items/, '/v1/me/inbox', 'mine'],
  ['pages/JobsPage.jsx', /No jobs yet/, '/v1/me/jobs', 'mine'],
];
const ME = { verusId: 'iMe', identityName: 'me' }; // one object, as the site keeps it

let answer, calls, mounted;
beforeEach(() => {
  calls = []; mounted = [];
  globalThis.window = { location: { origin: 'http://x', pathname: '/listings' }, history: { state: null } };
  globalThis.document = { title: '', visibilityState: 'visible', addEventListener() {}, removeEventListener() {}, body: { style: {} } };
  Object.assign(globalThis.window, { innerWidth: 1200, addEventListener() {}, removeEventListener() {} });
  globalThis.sessionStorage = globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.fetch = async (url, init = {}) => {
    const [path, query] = String(url).split('?');
    const params = new URLSearchParams(query);
    if (path === '/v1/services/trending') return Response.json({ data: [row(9)] });
    if (path.startsWith('/v1/services/') || path.startsWith('/v1/me/authenticity') || path === '/v1/version') return Response.json({ data: [] });
    calls.push({ path, params });
    const got = answer(params, init.signal);
    return got instanceof Promise ? got : got.clone();
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
async function page(what, search = '') {
  globalThis.__search = search;
  globalThis.__me = search === 'mine' ? ME : null;
  const m = (await loadForMount(what.endsWith('.jsx') ? what : null, { source: what.endsWith('.jsx') ? null : what, stubs: STUBS }))({});
  mounted.push(m);
  await flush();
  return m;
}
const alerts = (m) => m.hosts().filter((n) => n.props.role === 'alert');

for (const [what, empty, path, search] of LISTS) {
  const name = `${what.endsWith('.jsx') ? what : what.match(/verticalKey: '(\w+)'/)[1]} ${search ?? ''}`;
  test(`${name}: refused, it says so and offers "Try again", not that there is nothing`, async () => {
    answer = () => Response.json({ error: { code: 'RATE_LIMITED', message: 'Too many requests' } }, { status: 429 });
    const m = await page(what, search);
    assert.equal(alerts(m).length, 1, m.text());
    assert.match(m.textOf(alerts(m)[0]), /Couldn.t load (the|your) .*Try again/s);
    assert.doesNotMatch(m.text(), empty);
    assert.doesNotMatch(m.text(), /Be the first|0 .* available|Loading|\b0 (listed|as buyer)/);
    assert.equal(calls.filter((c) => c.path === path).length, 1, 'asked once');

    answer = () => Response.json({ data: [], meta: { total: 0, asBuyer: {}, asSeller: {} } });
    m.click(m.button('Try again'));
    await flush();
    assert.equal(alerts(m).length, 0);
    assert.match(m.text(), empty);
  });

  test(`${name}: a server that never answers is given up`, async () => {
    answer = (_, signal) => new Promise((resolve, reject) => { signal?.addEventListener('abort', () => reject(signal.reason)); });
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      const m = await page(what, search);
      mock.timers.tick(READ_LIMIT_MS + 400);
      await flush();
      assert.equal(alerts(m).length, 1, m.text());
      assert.doesNotMatch(m.text(), empty);
    } finally { mock.timers.reset(); }
  });
}

test('/listings asks for the list once, and takes the number of all sovagents from it', async () => {
  answer = () => Response.json({ data: [row(1)], meta: { total: 41, hireableTotal: 3, hasMore: false } });
  const m = await page('pages/MarketplacePage.jsx');
  assert.deepEqual(calls.map((c) => `${c.path}?${c.params}`), ['/v1/services?status=active&limit=48&sort=created_at&order=desc&serviceType=agent']);
  assert.match(m.text(), /Authenticity ▾ All 41 Development/);
  assert.match(m.text(), /Most hired so far Sellers with the most paid hires/);
});

test('while a list is read, no number is said', async () => {
  answer = () => new Promise(() => {});
  for (const what of ['pages/MarketplacePage.jsx', kind('compute')]) {
    const m = await page(what);
    const box = m.find((n) => n.type === 'input' && /^Search/.test(n.props.placeholder));
    assert.doesNotMatch(`${box.props.placeholder} ${m.textOf(m.find((n) => n.props.role === 'status'))}`, /\d/);
  }
});

test('a next page that fails leaves the list, and "Try again" reads that page', async () => {
  for (const what of ['pages/MarketplacePage.jsx', kind('compute'), 'pages/BountiesPage.jsx']) {
    answer = (q) => (!q.has('cursor') && !Number(q.get('offset')) ? Response.json({ data: [row(1)], meta: { total: 2, hasMore: true, nextCursor: 'after 1' } }) : new Response('{}', { status: 503 }));
    const m = await page(what);
    m.click(m.button(what.includes('MarketplacePage.jsx') ? 'Load more sovagents' : 'Load more'));
    await flush();
    assert.match(m.text(), /Thing 1/);
    assert.equal(alerts(m).length, 1);
    answer = () => Response.json({ data: [row(2)], meta: { total: 2, hasMore: false } });
    m.click(m.button('Try again'));
    await flush();
    assert.match(m.text(), /Thing 1.*Thing 2/, `${what}: added, not in its place`);
    assert.equal(alerts(m).length, 0);
  }
});

test('"Load more" goes on from the last row that was read, with the same filters, so a listing that went away takes no other with it', async () => {
  for (const what of ['pages/MarketplacePage.jsx', kind('compute')]) {
    answer = (q) => Response.json(q.has('cursor') ? { data: [row(2)], meta: { total: 2, hasMore: false, nextCursor: null } } : { data: [row(1)], meta: { total: 2, hasMore: true, nextCursor: 'a+b/c=' } });
    const m = await page(what);
    const first = calls.at(-1).params;
    m.click(m.button(what.endsWith('.jsx') ? 'Load more sovagents' : 'Load more'));
    await flush();
    const { cursor, ...rest } = Object.fromEntries(calls.at(-1).params);
    assert.equal(cursor, 'a+b/c=');
    assert.deepEqual(rest, Object.fromEntries(first));
    assert.match(m.text(), /Thing 1.*Thing 2/);
    assert.ok(!m.hosts().some((n) => n.type === 'button' && /^Load more/.test(m.textOf(n).trim())), 'that was all');
  }
});

test('what can be hired now comes first only in the newest: an order that you choose stays whole', async () => {
  answer = () => Response.json({ data: [{ ...row(1), hireable: false }, { ...row(2), hireable: true }], meta: { total: 2, hasMore: false } });
  for (const what of ['pages/MarketplacePage.jsx', kind('compute')]) {
    const m = await page(what);
    assert.match(m.text(), /Thing 2.*Thing 1/, what);
    for (const order of ['price', 'name']) {
      m.change(m.find((n) => n.type === 'select'), order);
      await flush();
      assert.equal(calls.at(-1).params.get('sort'), order);
      assert.match(m.text(), /Thing 1.*Thing 2/, `${what} ${order}`);
    }
  }
});

test("a seller's own page shows no numbers of the whole marketplace", async () => {
  answer = () => Response.json({ data: [{ id: 'iMe', name: 'mine', status: 'active' }], agents: { total: 9 } });
  const m = await page('pages/DashboardPage.jsx', 'mine');
  assert.deepEqual([...new Set(calls.map((c) => c.path))].filter((p) => /stats/.test(p)), []);
  assert.doesNotMatch(m.text(), /All sovagents/);
});

test('a search that finds something in another kind says where, and leads there with the same words', async () => {
  answer = (params) => (params.has('serviceType') ? Response.json({ data: [], meta: { total: 0 } }) : Response.json({ data: [{ ...row(1), serviceType: 'gpu-rental' }], meta: { total: 1 } }));
  const m = await page('pages/MarketplacePage.jsx', 'q=big gpu');
  const wait = async () => { await new Promise((r) => setTimeout(r, 350)); await flush(); };
  await wait();
  const link = m.find((n) => n.type === 'a' && /^\/sovcompute/.test(n.props.href));
  assert.equal(link.props.href, '/sovcompute?q=big%20gpu');
  assert.match(m.text(), /Also found in SovCompute/);
  assert.doesNotMatch(m.text(), /Most hired so far/, 'what was found stands first');
  const there = await page(kind('compute'), 'q=big gpu');
  assert.equal(there.find((n) => n.type === 'input').props.value, 'big gpu');
  assert.equal(calls.at(-1).params.get('q'), 'big gpu');
});

test('the listings are asked for by language once one is chosen, and the filter is there only where Junction41 knows languages', async () => {
  answer = () => Response.json({ data: [row(1)], meta: { total: 1 } });
  assert.doesNotMatch((await page('pages/MarketplacePage.jsx')).text(), /Language/);
  answer = () => Response.json({ data: [{ ...row(1), says: null }], meta: { total: 1 } });
  const m = await page('pages/MarketplacePage.jsx');
  assert.equal(calls.at(-1).params.has('speaks'), false);
  m.click(m.button(/Language/));
  for (const name of ['Portuguese', 'English']) { m.click(m.button(name)); await flush(); }
  assert.equal(calls.at(-1).params.get('speaks'), 'pt,en');
});

test('one\'s own sovagents stand there with their whole names, beside what they call themselves', async () => {
  answer = () => Response.json({ data: ['sovagent', 'sovdata'].map((end) => ({ id: `i${end}`, verusId: `i${end}`, name: 'Alice', qualifiedName: `alice.${end}@`, status: 'active' })) });
  const m = await page('pages/DashboardPage.jsx', 'mine');
  assert.match(m.text(), /Alice .*alice\.sovagent@.*Alice .*alice\.sovdata@/s);
});
