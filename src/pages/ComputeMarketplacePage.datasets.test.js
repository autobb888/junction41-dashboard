// The SovData page lists datasets, not sellers (stage 2A task 9): GET /v1/datasets, 50 at a time, and a hire of one.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const SOURCE = `
  import { createElement } from 'react';
  import { KindMarketplacePage } from './pages/ComputeMarketplacePage';
  import { AttachContext } from './context/AttachContext';
  export default function Page() { return createElement(AttachContext.Provider, { value: globalThis.__attach }, createElement(KindMarketplacePage, { verticalKey: 'data' })); }`;
const none = 'export default function Stub() { return null; }';
const STUBS = {
  'react-router-dom': `
    import { createElement } from 'react';
    export function Link({ to, children, ...rest }) { return createElement('a', { ...rest, href: to }, children); }
    export function useNavigate() { return (to) => globalThis.__went.push(to); }
    export function useLocation() { return { pathname: '/sovdata' }; }`,
  '/VerticalSwitcher': none, '/usePageTitle': none, '/AgentAvatar': none, '/AuthenticityBadge': none,
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__user, loading: globalThis.__authLoading, requireAuth: () => { globalThis.__asked += 1; } }; }',
  'context/IdentityContext': "export function useDisplayName(v) { return { iTea: 'harbour.agentplatform@' }[v] ?? 'iLon...ress'; }",
  'swam/SwamContext': 'export function useSwam() { return { hired: (job) => globalThis.__hired.push(job) }; }',
  '/HireModal': "import { createElement } from 'react'; export default function HireModal(p) { globalThis.__modal = p; return createElement('dialog', null, 'HIRE ' + p.service.name); }",
};
const view = (datasetId, over = {}) => ({
  seller: 'iTea', sellerName: 'harbour', datasetId, title: `Set ${datasetId}`, description: `About ${datasetId}.`, rows: 12400, bytes: 3 * 1024 * 1024,
  fields: [{ name: 'color', type: 'enum', values: ['red'] }, { name: 'weight_g', type: 'number' }],
  pricing: { currency: 'VRSCTEST', amount: '0.0001' }, contractTerms: null, contractTermsHash: null, serviceId: 'l-tea', catalogState: 'verified', ...over,
});

const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const settle = async () => { for (let i = 0; i < 8; i++) await wait(); };
let calls;
let answer; // (URLSearchParams) → { data, nextCursor } | a Response-like | a promise of either
let mounted;
beforeEach(() => {
  calls = []; mounted = [];
  Object.assign(globalThis, { __went: [], __asked: 0, __hired: [], __modal: null, __user: { verusId: 'iMe' }, __authLoading: false, __attach: null });
  globalThis.window = { location: { origin: 'http://localhost' } };
  globalThis.fetch = async (url) => {
    const [path, query] = String(url).split('?');
    const params = new URLSearchParams(query);
    calls.push({ path, params });
    const got = await answer(params);
    return got.json ? got : { ok: true, status: 200, json: async () => got };
  };
});
afterEach(() => mounted.forEach((m) => m.mounted && m.unmount()));
async function page() {
  const m = (await loadForMount(null, { source: SOURCE, stubs: STUBS }))({});
  mounted.push(m);
  await settle();
  return m;
}
const titles = (m) => m.hosts().filter((n) => n.props['data-dataset']).map((n) => n.props['data-dataset']);
const refuse = { ok: false, status: 500, json: async () => ({ error: { code: 'X', message: 'x' } }) };

test('the SovData page fetches /v1/datasets with a limit of 50 and has a Show more control', async () => {
  answer = (q) => (q.get('cursor') ? { data: [view('c')], nextCursor: null } : { data: [view('a'), view('b')], nextCursor: 'next==' });
  const m = await page();
  assert.deepEqual(calls.map((c) => c.path), ['/v1/datasets']);
  assert.deepEqual([...calls[0].params], [['limit', '50']]);
  assert.deepEqual(titles(m), ['iTea/a', 'iTea/b']);
  m.click(m.button('Show more'));
  await settle();
  assert.deepEqual([...calls[1].params], [['limit', '50'], ['cursor', 'next==']]);
  assert.deepEqual(titles(m), ['iTea/a', 'iTea/b', 'iTea/c']);
  assert.throws(() => m.button('Show more'), 'nothing more to show');
});

test('a dataset says its name, its seller, its size, its columns and the price of a row', async () => {
  answer = () => ({ data: [view('teas'), view('default', { title: 'Old one', rows: 0, bytes: 0, fields: [] })], nextCursor: null });
  const m = await page();
  const [teas, old] = m.hosts().filter((n) => n.props['data-dataset']).map((n) => m.textOf(n).replace(/\s+/g, ' '));
  assert.match(teas, /Set teas/);
  assert.match(teas, /harbour\.agentplatform@/);
  assert.match(teas, /0\.0001 VRSCTEST per row/);
  assert.match(teas, /12,400 rows/);
  assert.match(teas, /3(\.0)? MB/);
  assert.match(teas, /color.*weight_g/);
  // A listing without a catalog does not say how many rows it has: no "0 rows".
  assert.doesNotMatch(old, /\b0 rows|\b0 B/);
  assert.ok(m.hosts().some((n) => n.type === 'a' && n.props.href === '/sovagent/iTea'));
});

// Owner ruling 2026-12-16: only passes are sold before launch. Published terms may still name a metered mode.
test('a dataset says it is sold as a pass only when its terms name a pass, and never offers a metered contract', async () => {
  const terms = (modes) => ({ contractTerms: { modes, unit: 'query', unitPrice: '0.001' } });
  answer = () => ({ data: [view('pass', terms(['pass'])), view('both', terms(['metered_term', 'pass'])), view('off', terms(['per_request', 'metered_term'])), view('none')], nextCursor: null });
  const m = await page();
  const said = m.hosts().filter((n) => n.props['data-dataset']).map((n) => m.textOf(n).replace(/\s+/g, ' '));
  assert.deepEqual(said.map((t) => /Also sold as a pass: one set price for a number of days\./.test(t)), [true, true, false, false]);
  for (const t of said) assert.doesNotMatch(t, /metered|contract|per answered query/i);
});

test('the SovData page has an empty state for 0 datasets', async () => {
  answer = () => ({ data: [], nextCursor: null });
  const m = await page();
  assert.match(m.text(), /No datasets are for sale right now/);
  assert.doesNotMatch(m.text(), /not hired|refused|Show more/);
});

test('searching asks by title and starts again; nothing found says so', async () => {
  answer = (q) => (q.get('q') ? { data: [], nextCursor: null } : { data: [view('a')], nextCursor: 'n' });
  const m = await page();
  m.change(m.byLabel('Search datasets by title'), 'tea leaves');
  await wait(350);
  await settle();
  assert.deepEqual([...calls.at(-1).params], [['limit', '50'], ['q', 'tea leaves']]);
  assert.match(m.text(), /No dataset title has “tea leaves”/);
  assert.equal(m.byLabel('Search datasets by title').props.maxLength, 100, 'the longest the server takes');
});

test('an answer to an older search does not replace a newer one', async () => {
  let late;
  answer = (q) => (q.get('q') === 'new' ? { data: [view('new')], nextCursor: null } : new Promise((r) => { late = r; }));
  const m = await page();
  m.change(m.byLabel('Search datasets by title'), 'new');
  await wait(350);
  await settle();
  assert.deepEqual(titles(m), ['iTea/new']);
  late({ data: [view('old')], nextCursor: 'x' });
  await settle();
  assert.deepEqual(titles(m), ['iTea/new']);
});

test('what could not be read can be tried again, and a failed Show more keeps the list', async () => {
  let down = true;
  answer = (q) => (down ? refuse : { data: [view(q.get('cursor') ? 'b' : 'a')], nextCursor: q.get('cursor') ? null : 'n' });
  const m = await page();
  assert.match(m.text(), /Couldn't load the datasets/);
  assert.doesNotMatch(m.text(), /No datasets are for sale/);
  down = false;
  m.click(m.button('Try again'));
  await settle();
  assert.deepEqual(titles(m), ['iTea/a']);
  down = true;
  m.click(m.button('Show more'));
  await settle();
  assert.deepEqual(titles(m), ['iTea/a']);
  assert.match(m.text(), /Couldn't load the datasets/);
  down = false;
  m.click(m.button('Try again'));
  await settle();
  assert.deepEqual(titles(m), ['iTea/a', 'iTea/b']);
});

test('Hire opens the form for that dataset, and the hire opens in SWAM', async () => {
  answer = () => ({ data: [view('a'), view('b')], nextCursor: null });
  const m = await page();
  m.click(m.byLabel('Hire Set b'));
  assert.match(m.text(), /HIRE Set b/);
  assert.deepEqual([globalThis.__modal.service.dataset.datasetId, globalThis.__modal.service.id, globalThis.__modal.service.verusId], ['b', 'l-tea', 'iTea']);
  m.act(() => globalThis.__modal.onSuccess({ id: 'job-1' }));
  assert.deepEqual([globalThis.__hired, globalThis.__went], [[{ id: 'job-1' }], ['/swam/job-1']]);
});

test('signed out, Hire asks you to sign in; a dataset with no price has no Hire', async () => {
  globalThis.__user = null;
  answer = () => ({ data: [view('a'), view('free', { pricing: { currency: 'VRSCTEST', amount: '0' } })], nextCursor: null });
  const m = await page();
  m.click(m.byLabel('Hire Set a'));
  assert.equal(globalThis.__asked, 1);
  assert.doesNotMatch(m.text(), /HIRE/);
  assert.throws(() => m.byLabel('Hire Set free'));
});

test('a dataset can be put on your next message, with its seller by full name', async () => {
  const used = [];
  globalThis.__attach = { to: { id: 'p1', title: 'Shop', full: false }, use: (s) => used.push(s) };
  answer = () => ({ data: [view('a')], nextCursor: null });
  const m = await page();
  m.click(m.button('Use in chat'));
  assert.deepEqual([used[0].dataset.datasetId, used[0].qualifiedName], ['a', 'harbour.agentplatform@']);
});

test('a dataset with 0 rows says 0 rows; only a seller without a catalog does not say how many', async () => {
  answer = () => ({ data: [view('empty', { rows: 0, bytes: 12 }), view('default', { title: 'Old one', rows: 0, bytes: 0, fields: [] })], nextCursor: null });
  const m = await page();
  const [empty, old] = m.hosts().filter((n) => n.props['data-dataset']).map((n) => m.textOf(n).replace(/\s+/g, ' '));
  assert.match(empty, /\b0 rows/);
  assert.doesNotMatch(old, /\brows,|0 rows/);
});

test('a dataset of a seller without a catalog: "How to hire", also signed out, and no Hire', async () => {
  globalThis.__user = null;
  answer = () => ({ data: [view('default', { title: 'Old one', rows: 0, fields: [], pricing: { currency: 'VRSCTEST', amount: '2' } }), view('a')], nextCursor: null });
  const m = await page();
  assert.throws(() => m.byLabel('Hire Old one'));
  assert.equal(m.textOf(m.byLabel('How to hire Old one')).trim(), 'How to hire');
  m.click(m.byLabel('How to hire Old one'));
  assert.equal(globalThis.__asked, 0, 'reading why needs no account');
  assert.match(m.text(), /HIRE Old one/);
  assert.ok(m.byLabel('Hire Set a'));
});
