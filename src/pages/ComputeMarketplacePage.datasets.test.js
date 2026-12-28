// The SovData page lists datasets, not sellers (stage 2A task 9): GET /v1/datasets, 50 at a time, and a hire of one.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { FOUR_KINDS, kindOfDataset } from '../test-utils/datasetKinds.js';
import { fakeStorage } from '../test-utils/fakeStorage.js';
import { skillForSale } from '../test-utils/skills.js';

const SOURCE = `
  import { createElement } from 'react';
  import { KindMarketplacePage } from './pages/ComputeMarketplacePage';
  import { AttachContext } from './context/AttachContext';
  export default function Page() { return createElement(AttachContext.Provider, { value: globalThis.__attach }, createElement(KindMarketplacePage, { verticalKey: globalThis.__kind })); }`;
const none = 'export default function Stub() { return null; }';
const STUBS = {
  'react-router-dom': `
    import { createElement } from 'react';
    export function Link({ to, children, ...rest }) { return createElement('a', { ...rest, href: to }, children); }
    export function useNavigate() { return (to) => globalThis.__went.push(to); }
    export function useLocation() { return { pathname: '/sovdata' }; }
    export function useSearchParams() { return [new URLSearchParams(), () => {}]; }`,
  '/VerticalSwitcher': none, '/usePageTitle': none, '/AgentAvatar': none, '/AuthenticityBadge': none,
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__user, loading: globalThis.__authLoading, requireAuth: () => { globalThis.__asked += 1; } }; }',
  'context/IdentityContext': "export function useDisplayName(v) { return { iTea: 'harbour.agentplatform@' }[v] ?? 'iLon...ress'; }",
  'swam/SwamContext': 'export function useSwam() { return { hired: (job) => globalThis.__hired.push(job) }; }',
  '/HireWindow': "import { createElement } from 'react'; export default function HireModal(p) { globalThis.__modal = p; return createElement('dialog', null, 'HIRE ' + p.service.name); }",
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
let modes; // what GET /v1/config says; null: it can't be read
let mounted;
beforeEach(() => {
  calls = []; mounted = []; modes = { contractModes: [] };
  Object.assign(globalThis, { __went: [], __asked: 0, __hired: [], __modal: null, __user: { verusId: 'iMe' }, __authLoading: false, __attach: null, __kind: 'data' });
  globalThis.window = { location: { origin: 'http://localhost', pathname: '/sovdata' }, history: { state: { key: 'k1' } } };
  globalThis.sessionStorage = fakeStorage();
  globalThis.fetch = async (url) => {
    const [path, query] = String(url).split('?');
    const params = new URLSearchParams(query);
    if (path === '/v1/config') return modes ? Response.json({ data: modes }) : new Response('', { status: 500 });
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

const PASS_SAID = /Also sold as a pass: one set price for a number of days\./;
const terms = (names) => ({ contractTerms: { modes: names, unit: 'query', unitPrice: '0.001' } });
const cards = (m) => m.hosts().filter((n) => n.props['data-dataset']).map((n) => m.textOf(n).replace(/\s+/g, ' '));

test('while passes are sold, a dataset says so when its terms name a pass, and never offers a metered contract', async () => {
  modes = { contractModes: ['pass'] };
  answer = () => ({ data: [view('tides', terms(['pass'])), view('both', terms(['metered_term', 'pass'])), view('off', terms(['per_request', 'metered_term'])), view('none')], nextCursor: null });
  const m = await page();
  assert.deepEqual(cards(m).map((t) => PASS_SAID.test(t)), [true, true, false, false]);
  for (const t of cards(m)) assert.doesNotMatch(t, /metered|contract|per answered query/i);
  assert.match(m.text(), /Or buy a pass on one dataset/);
});

test('while none are sold, or that is not known, nothing on the page is about passes, and the dataset is hired as ever', async () => {
  for (const said of [{ contractModes: [] }, { contractModes: ['metered_term'] }, {}, null]) {
    modes = said;
    answer = () => ({ data: [view('tides', terms(['pass']))], nextCursor: null });
    const m = await page();
    assert.deepEqual(titles(m), ['iTea/tides']);
    assert.doesNotMatch(m.text(), /\bpass\b|contract/i, JSON.stringify(said));
    assert.ok(m.hosts().some((n) => n.type === 'button' && /Set tides/.test(n.props['aria-label'] ?? '')), 'it can be hired');
  }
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

test('new since a day: asked of the server together with the search, and taken away again', async () => {
  answer = (q) => (q.get('since') ? { data: q.get('cursor') ? [view('c')] : [view('b')], nextCursor: q.get('cursor') ? null : 'n' } : { data: [view('a'), view('b')], nextCursor: null });
  const m = await page();
  m.change(m.byLabel('New since'), '2026-12-24');
  await wait(350);
  await settle();
  assert.deepEqual([...calls.at(-1).params], [['limit', '50'], ['since', '2026-12-24']]);
  assert.deepEqual(titles(m), ['iTea/b']);
  m.click(m.button('Show more'));
  await settle();
  assert.deepEqual([...calls.at(-1).params], [['limit', '50'], ['since', '2026-12-24'], ['cursor', 'n']], 'the next page is of the same day');
  m.click(m.button('Show all'));
  await wait(350);
  await settle();
  assert.deepEqual(titles(m), ['iTea/a', 'iTea/b']);
  assert.throws(() => m.button('Show all'));
});

test('while the answer for a day is on its way, what was there before doesn\'t pass for it', async () => {
  answer = (q) => (q.get('since') ? new Promise(() => {}) : { data: [view('a')], nextCursor: null });
  const m = await page();
  m.change(m.byLabel('New since'), '2026-12-24');
  await wait(350);
  await settle();
  assert.deepEqual(titles(m), []);
});

test('new since a day, and there is none: said, with what to try', async () => {
  answer = (q) => (q.get('since') ? { data: [], nextCursor: null } : { data: [view('a')], nextCursor: null });
  const m = await page();
  m.change(m.byLabel('New since'), '2026-12-24');
  await wait(350);
  await settle();
  assert.match(m.text(), /No dataset has an edition since that day Try an earlier day\./);
});

test('a Junction41 that can\'t look since a day says so once, and the list is a press away', async () => {
  answer = (q) => (q.get('since') ? { ok: false, status: 400, json: async () => ({ error: { code: 'VALIDATION_ERROR', message: 'x' } }) } : { data: [view('a')], nextCursor: null });
  const m = await page();
  m.change(m.byLabel('New since'), '2026-12-24');
  await wait(350);
  await settle();
  assert.match(m.text(), /This Junction41 can't look for new editions yet\./);
  assert.doesNotMatch(m.text(), /Couldn't load|Try again|Show more|No dataset has/);
  m.click(m.button('Show all'));
  await wait(350);
  await settle();
  assert.deepEqual(titles(m), ['iTea/a']);
});

test('skills have no day to look since', async () => {
  globalThis.__kind = 'skills';
  answer = () => ({ data: [], nextCursor: null });
  const m = await page();
  assert.throws(() => m.byLabel('New since'));
});

test('a dataset says whether a row tells when it was seen and where it comes from', async () => {
  const col = (name, type) => ({ name, type });
  answer = () => ({ data: [
    view('both', { fields: [col('source_url', 'string'), col('observed_at', 'number')] }), view('date', { fields: [col('observed_at', 'number')] }), view('other', { fields: [col('observed_at', 'string')] }),
  ], nextCursor: null });
  const said = cards(await page()).map((t) => /A row can say[^.]*\./.exec(t)?.[0]);
  assert.deepEqual(said, ['A row can say when it was seen and where it comes from.', 'A row can say when it was seen.', undefined]);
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

test('loaded again while a hire window was open: it opens again, with the dataset as it is now, also one that is not in the list', async () => {
  const wasOpen = (over) => { sessionStorage.setItem('j41-sale-key:iMe/hire', JSON.stringify({ about: { at: '/sovdata k1', seller: 'iTea', datasetId: 'far', ...over } })); };
  let far = { data: view('far') };
  answer = () => (calls.at(-1).path === '/v1/datasets' ? { data: [view('a')], nextCursor: null } : far);
  const opened = async () => { globalThis.__modal = null; const m = await page(); const { service } = globalThis.__modal ?? {}; m.unmount(); return service?.dataset.datasetId ?? null; };
  assert.equal(await opened(), null);
  wasOpen();
  assert.equal(await opened(), 'far');
  assert.ok(calls.some((c) => c.path === '/v1/datasets/iTea/far'));
  for (const [over, why] of [[{ at: null }, 'it was closed'], [{ at: '/sovdata k0' }, 'another visit'], [{ at: '/sovagent/iTea k1' }, 'another page']]) {
    wasOpen(over);
    assert.equal(await opened(), null, why);
  }
  wasOpen();
  globalThis.__user = { verusId: 'iOther' };
  assert.equal(await opened(), null, 'somebody else');
  globalThis.__user = { verusId: 'iMe' };
  far = { ok: false, status: 404, json: async () => ({}) };
  assert.equal(await opened(), null, 'not for sale any more');
  globalThis.__user = null;
  let read;
  far = new Promise((r) => { read = () => r({ data: view('far') }); });
  const m = await page();
  const becomes = async (user) => { globalThis.__user = user; m.rerender({}); await settle(); };
  await becomes({ verusId: 'iMe' });
  await becomes({ verusId: 'iOther' });
  read();
  await settle();
  assert.doesNotMatch(m.text(), /HIRE/, 'somebody else has signed in since it was asked for');
  await becomes({ verusId: 'iMe' });
  assert.match(m.text(), /HIRE Set far/, 'as soon as it is known who you are');
});

test('loaded again, and another Hire is pressed while the dataset is read: the window that is open stays', async () => {
  sessionStorage.setItem('j41-sale-key:iMe/hire', JSON.stringify({ about: { at: '/sovdata k1', seller: 'iTea', datasetId: 'far' } }));
  let read;
  const far = new Promise((r) => { read = () => r({ data: view('far') }); });
  answer = () => (calls.at(-1).path === '/v1/datasets' ? { data: [view('a')], nextCursor: null } : far);
  const m = await page();
  m.click(m.byLabel('Hire Set a'));
  read();
  await settle();
  assert.match(m.text(), /HIRE Set a/);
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

const cardTexts = (m) => m.hosts().filter((n) => n.props['data-dataset']).map((n) => m.textOf(n).replace(/\s+/g, ' '));
test('sold by the row, whole, both ways, or as a file: each card says its price, what it holds and its edition', async () => {
  answer = () => ({ data: FOUR_KINDS.map((k) => k.dataset), nextCursor: null });
  const m = await page();
  const cards = cardTexts(m);
  assert.equal(cards.length, 4);
  FOUR_KINDS.forEach(({ says, holds }, i) => {
    assert.ok(cards[i].includes(` ${says} `), `${says}: ${cards[i]}`);
    assert.match(cards[i], holds);
    assert.match(cards[i], /Edition 3 \(/);
  });
  assert.doesNotMatch(cards[3], /rows/);
  m.click(m.byLabel('Hire Set file'));
  assert.equal(globalThis.__modal.service.dataset.datasetId, 'file');
});

test("a file's name and type are the seller's words: a hidden character in them is named, a type nobody knows is shown as it is", async () => {
  answer = () => ({ data: [kindOfDataset('odd', { kind: 'file', fields: [], fileName: 'guide\u202efdp.txt', mediaType: 'font/woff', wholePrice: { currency: 'VRSCTEST', amount: '2' }, edition: null })], nextCursor: null });
  const [card] = cardTexts(await page());
  assert.match(card, /guide\[hidden U\+202E\]fdp\.txt, font\/woff, 3\.0 MB/);
  assert.doesNotMatch(card, /Edition/);
});

test('one dataset that cannot be drawn leaves the others standing', async () => {
  answer = () => ({ data: [view('a'), view('broken', { fields: null }), view('b')], nextCursor: null });
  const m = await page();
  assert.deepEqual(titles(m), ['iTea/a', 'iTea/b']);
  assert.match(m.text(), /Set a .*This dataset can't be shown right now\. .*Set b/);
  m.click(m.byLabel('Hire Set b'));
  assert.match(m.text(), /HIRE Set b/);
});

test('columns whose names look the same are told apart on the card', async () => {
  answer = () => ({ data: [view('a', { fields: ['price', 'price​', 'price '].map((name) => ({ name, type: 'number' })) })], nextCursor: null });
  const m = await page();
  assert.deepEqual(m.hosts().filter((n) => n.type === 'li').map((n) => m.textOf(n)), ['price', 'price[hidden U+200B]', 'price[space]']);
});

test('SovSkills lists skills: what each is, what others found, and the way to its page, with nothing to buy here', async () => {
  globalThis.__kind = 'skills';
  const warned = skillForSale({ datasetId: 'moon', title: 'Moon', free: true, wholePrice: null, found: { nothing: 1, warnings: 2 } });
  answer = () => ({ data: [skillForSale({ seller: 'iTea' }), warned], nextCursor: null });
  const m = await page();
  assert.deepEqual(calls.map((c) => [c.path, [...c.params]]), [['/v1/skills', [['limit', '50']]]]);
  const [tides, moon] = m.hosts().filter((n) => n.props['data-skill']).map((n) => m.textOf(n).replace(/\s+/g, ' '));
  assert.match(tides, /Tide tables by harbour\.agentplatform@ .*tides\.zip, \d+ B Edition 2 \(.*\) Nobody has said yet what they found in it\. 0\.5 VRSCTEST Look at it/);
  assert.match(moon, /2 people warn about it\. 1 person looked at it and found nothing\. Free Look at it/);
  assert.ok(m.hosts().some((n) => n.type === 'a' && n.props.href === '/sovskills/iTea/tides'));
  assert.ok(!m.hosts().some((n) => n.type === 'button' && /Hire|Buy/.test(m.textOf(n))));
  assert.match(m.text(), /2 skills/);
  assert.doesNotMatch(m.text(), /\bdatasets?\b|\bsafe\b/i);
});
