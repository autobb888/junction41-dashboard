// Task 6 fix round 1 (I-4): the Hire button on a sovagent's page follows the backend hire gate. An offline seller
// shows "Seller offline" and no button opens the hire window.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { skillForSale } from '../test-utils/skills.js';
import { loadForMount } from '../test-utils/mountHooks.js';
import { FOUR_KINDS } from '../test-utils/datasetKinds.js';
import { OFFER, onChain } from '../test-utils/orders.js';
import { fakeStorage } from '../test-utils/fakeStorage.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'react-router-dom': `
    import { createElement } from 'react';
    export function useParams() { return { id: 'iSeller' }; }
    export function useNavigate() { return (to) => globalThis.__went?.push(to); }
    export function useSearchParams() { return [new URLSearchParams(globalThis.__search), (next, opts) => { globalThis.__search = next.toString(); globalThis.__searchOpts = opts; }]; }
    export function Link(p) { return createElement('a', { href: p.to }, p.children); }`,
  'context/AuthContext': "export function useAuth() { return globalThis.__auth ?? { user: { verusId: 'iBuyer', identityName: 'buyer' }, requireAuth() {}, loading: false }; }",
  '/HireWindow': "import { createElement } from 'react'; export default function HireModal(p) { globalThis.__modal = p; return createElement('button', { onClick: () => p.onSuccess({ id: 'new-job', status: 'requested' }) }, 'HIRE-WINDOW-OPEN'); }",
  '/SwamContext': 'export function useSwam() { return { hired: (job) => globalThis.__hired.push(job.id) }; }',
  'context/IdentityContext': 'export function useDisplayName(v) { return v; }',
  'context/AttachContext': 'export function useAttach() { return globalThis.__attach; }',
  '/ResolvedId': none, '/AuthenticityCard': none, '/AuthenticityBadge': none,
  '/DisputeMetrics': none, '/AgentAvatar': none, '/ApiEndpointPanel': none,
  '/StrongLanguage': 'export default function StrongLanguage(p) { return p.children ?? null; }',
  'hooks/usePageTitle': 'export default function usePageTitle() {}',
};

let routes;
let mounted;
beforeEach(() => {
  routes = [];
  mounted = [];
  globalThis.__search = '';
  globalThis.__auth = undefined;
  globalThis.__attach = null;
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' }, scrollTo() {} };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, title: '', activeElement: null, body: { style: {} } };
  globalThis.sessionStorage = fakeStorage();
  globalThis.__modal = null;
  globalThis.__urls = [];
  globalThis.fetch = async (url) => {
    globalThis.__urls.push(String(url));
    for (const [re, reply] of routes) if (re.test(String(url))) return reply();
    return { ok: false, status: 404, json: async () => ({}) };
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
const json = (body) => () => ({ ok: true, status: 200, json: async () => body });

const live = { 'config/verticals': "export const isLive = () => true; export const VERTICALS = [];" };
async function page(agentOver, serviceOver, stubs = {}) {
  routes.push([/\/v1\/agents\/iSeller$/, json({ data: { id: 'iSeller', name: 'Seller', status: 'active', platformStatus: 'active', online: true, hireable: true, ...agentOver } })]);
  routes.push([/\/v1\/services\/agent\/iSeller$/, json({ data: [{ id: 's1', name: 'Haiku', price: 5, currency: 'VRSCTEST', status: 'active', hireable: true, hireBlockedReason: null, ...serviceOver }] })]);
  routes.push([/\/v1\/reviews\/agent\//, json({ data: [] })]);
  const mount = await loadForMount('pages/AgentDetailPage.jsx', { stubs: { ...STUBS, ...stubs } });
  const m = mount({});
  mounted.push(m);
  await flush();
  return m;
}
const hireButton = (m) => m.hosts().find((n) => n.type === 'button' && m.textOf(n).trim() === 'Hire');

test('an online seller with an active listing: Hire opens the hire window', async () => {
  const m = await page({}, {});
  const b = hireButton(m);
  assert.ok(b, m.text());
  m.click(b);
  assert.match(m.text(), /HIRE-WINDOW-OPEN/);
});

test('a hire opens as a project in the swam manager', async () => {
  globalThis.__hired = []; globalThis.__went = [];
  const m = await page({}, {});
  m.click(hireButton(m));
  m.click(m.button('HIRE-WINDOW-OPEN'));
  assert.deepEqual([globalThis.__hired, globalThis.__went], [['new-job'], ['/swam/new-job']]);
});

test('a seller that has not checked in: "Seller offline", and nothing opens the hire window', async () => {
  const m = await page({ online: false, hireable: false, hireBlockedReason: 'SELLER_UNREACHABLE' }, { hireable: false, hireBlockedReason: 'SELLER_UNREACHABLE' });
  assert.equal(hireButton(m), undefined);
  assert.match(m.text(), /Seller offline/);
  // Press every button on the page (copy buttons need a clipboard the test does not have).
  for (const b of m.hosts().filter((n) => n.type === 'button')) { try { m.click(b); } catch { /* clipboard */ } }
  assert.doesNotMatch(m.text(), /HIRE-WINDOW-OPEN/);
});

test("a model: its panel is told why nobody can hire it now, or that they can", async () => {
  const panel = { '/ApiEndpointPanel': 'export default function Panel(p) { globalThis.__panel = p; return null; }' };
  for (const code of [null, 'SELLER_PROGRAM_TOO_OLD', 'SELLER_UNREACHABLE']) {
    routes.length = 0;
    globalThis.__panel = null;
    const says = { hireable: code === null, hireBlockedReason: code };
    const m = await page(says, { serviceType: 'api-endpoint', ...says }, panel);
    assert.equal(globalThis.__panel?.closed, code, m.text());
    assert.ok(globalThis.__panel.buyer, 'whose account it asks about');
    assert.equal(hireButton(m), undefined);
  }
});

test('an inactive listing of an online seller: "Service inactive", no Hire', async () => {
  const m = await page({}, { status: 'inactive', hireable: false, hireBlockedReason: 'SERVICE_UNAVAILABLE' });
  assert.equal(hireButton(m), undefined);
  assert.match(m.text(), /Service inactive/);
});

test('a seller whose key for sealed hires is missing or over: no Hire, and what has to happen first', async () => {
  for (const [code, label, sentence] of [['SELLER_KEY_MISSING', /Can't be hired until they update/, /they first have to update their dispatcher/], ['SELLER_KEY_EXPIRED', /Can't be hired right now/, /Try again once their dispatcher runs again/]]) {
    routes.length = 0;
    const m = await page({ hireable: false, hireBlockedReason: code }, { serviceType: 'agent', hireable: false, hireBlockedReason: code });
    assert.equal(hireButton(m), undefined);
    assert.match(m.text(), label);
    assert.match(m.text(), sentence);
  }
});

test('a listing that asks for a SovGuard that is not there says so in words, and has no mark for it', async () => {
  const none = /The seller asks for SovGuard, but there is none at the moment, so nothing is checked\./;
  const m = await page({}, { serviceType: 'agent', sovguard: true, sovguardThere: false });
  assert.match(m.text(), none);
  assert.equal(m.text().split('SovGuard').length - 1, 1);
  assert.ok(hireButton(m), 'it stops no hire');
  routes.length = 0;
  assert.doesNotMatch((await page({}, { serviceType: 'agent', sovguard: false, sovguardThere: false })).text(), /SovGuard/);
});

test('what more time costs on top stands with the seller and with each listing of their work, in the same words', async () => {
  const seen = (...of) => { routes = []; return page(...of); };
  const times = (m) => m.text().replace(/\s+/g, ' ').match(/More time costs \d+% on top/g) ?? [];
  for (const percent of [1, 7]) assert.deepEqual(times(await seen({ markup: percent }, { markup: percent })), Array(3).fill(`More time costs ${percent}% on top`));
  for (const none of [0, null]) {
    const m = await seen({ markup: none }, { markup: none });
    assert.doesNotMatch(m.text(), /more time|markup/i, String(none));
  }
  assert.equal(times(await seen({}, { markup: 7, serviceType: 'gpu-rental' })).length, 0);
});

test('unpaid refunds are shown, pending ones as a note', async () => {
  const m = await page({ refunds: { unpaid: 2, pending: 1 } }, {});
  assert.match(m.text(), /Unpaid refunds: 2 \(1 more pending\)/);
  routes.length = 0;
  const p = await page({ refunds: { unpaid: 0, pending: 1 } }, {});
  assert.match(p.text(), /Refund pending: 1/);
  routes.length = 0;
  const n = await page({ refunds: { unpaid: 0, pending: 0 } }, {});
  assert.doesNotMatch(n.text(), /refunds? (pending|unpaid)|unpaid refund/i);
});

test('a warning about a seller stands on their page, and the Hire button stays', async () => {
  const m = await page({ warning: [{ kind: 'no_answer', times: 1, last: '2027-01-02', text: '1 buyer complained and got no answer, on 2 January', sellerSays: 'I was ill.' }] }, {});
  assert.match(m.text(), /Warning about this seller\s+1 buyer complained and got no answer, on 2 January\.\s+The seller says: I was ill\./);
  assert.ok(hireButton(m) && !hireButton(m).props.disabled);
});

test("a listing says what its seller promises, from the offer itself; with many listings it is read when somebody opens it", async () => {
  const offer = { ...OFFER, terms: { refundPercent: 0 } };
  const reads = () => globalThis.__urls.filter((u) => /\/v1\/services\/s\d$/.test(u));
  routes.push([/\/v1\/services\/s\d$/, json({ data: { id: 's1', offer: { id: 'haikus', text: JSON.stringify(offer), sha256: onChain(offer).termsHash, block: 3 } } })]);
  const m = await page({}, { givesNothingBack: true, sessionParams: { resolutionWindow: 60, refundPolicy: 'full' } });
  assert.match(m.text(), /What the seller promises No money back, even if nothing is delivered\./);
  assert.doesNotMatch(m.text(), /Dispute Terms|Resolution|Refund full/);
  assert.equal(reads().length, 1);
  globalThis.__urls = [];
  const four = ['s1', 's2', 's3', 's4'].map((id) => ({ id, name: id, price: 5, currency: 'VRSCTEST', status: 'active', givesNothingBack: id === 's1' || undefined }));
  routes.unshift([/\/v1\/services\/agent\/iSeller$/, json({ data: four })]);
  const n = await page({}, {});
  assert.deepEqual(reads(), []);
  assert.equal(n.text().match(/No money back/g).length, 1, 'that much is said without a press');
  n.act(() => n.find((x) => x.type === 'details').props.onToggle({ currentTarget: { open: true } }));
  await flush();
  assert.equal(reads().length, 1);
});

test('what an offer says stands on the page: languages, the computer, the limits of a model or that there are none, and a SovGuard of the seller as their word', async () => {
  const NONE = { pause: null, redoHours: null, tokens: null, speaks: [], buyerSovguard: null, machine: null, limits: null, sovguard: null, extensionPercent: null };
  const shows = async (service) => { routes.length = 0; return (await page({}, service)).text(); };
  assert.match(await shows({ serviceType: 'agent', says: { ...NONE, speaks: ['de', 'en'], sovguard: 'own' } }), /Speaks German and English\. .*The seller says that a SovGuard of their own checks what comes in\. Junction41 can't see whether it does\./);
  assert.match(await shows({ serviceType: 'gpu-rental', says: { ...NONE, machine: { gpu: 'RTX 4090', vramGb: 24 } } }), /as the seller says it: RTX 4090 with 24 GB\./);
  assert.match(await shows({ serviceType: 'api-endpoint', says: NONE }), /how many calls it takes isn't promised\./);
  assert.match(await shows({ serviceType: 'api-endpoint', says: { ...NONE, limits: { requestsPerMinute: 60 } } }), /Limits: 60 calls a minute\./);
  assert.doesNotMatch(await shows({ serviceType: 'agent', says: null }), /Speaks|as the seller says it|promised\.|SovGuard/);
});

// Nobody counts a hire's tokens, messages or images against what the listing says, or holds a file to it. Its length is kept to.
test('what nobody keeps to is not shown as a limit of the session; its length is', async () => {
  const said = { tokenLimit: 200000, messageLimit: 100, imageLimit: 7, maxFileSize: 10485760, allowedFileTypes: 'image/png' };
  const rental = await page({}, { serviceType: 'gpu-rental', turnaround: '2 hours', sessionParams: { duration: 3600, ...said } });
  assert.match(rental.text(), /Session Limits\s*Duration\s*1 hour/);
  assert.doesNotMatch(rental.text(), /Tokens|Messages|Images|Max file|File types|200,000/);
  routes.length = 0;
  const work = await page({}, { serviceType: 'agent', turnaround: '4 hours', sessionParams: { duration: 3600, ...said } });
  assert.match(work.text(), /Session length: 4 hours/);
  assert.doesNotMatch(work.text(), /Session Limits|Tokens|Messages|Images|Max file|File types/);
});

// A link to one listing (spec 2026-12-15 §14.4), as a card in a conversation makes it.
const marked = (m) => m.hosts().filter((n) => n.props['data-linked']).map((n) => n.props.id);

test('?listing= goes to that listing and marks it; without it, or with another id, nothing is marked', async () => {
  const scrolled = [];
  globalThis.document.getElementById = (id) => ({ scrollIntoView: () => scrolled.push(id) });
  globalThis.__search = 'listing=s1';
  let m = await page({}, {});
  assert.deepEqual([marked(m), scrolled], [['listing-s1'], ['listing-s1']]);
  assert.doesNotMatch(m.text(), /HIRE-WINDOW-OPEN/, 'a link alone opens nothing');
  for (const search of ['', 'listing=other']) {
    globalThis.__search = search;
    m = await page({}, {});
    assert.deepEqual(marked(m), []);
  }
  assert.deepEqual(scrolled, ['listing-s1']);
});

test('&action=hire opens the hire window once, when that listing can be hired', async () => {
  globalThis.document.getElementById = () => null;
  globalThis.__search = 'listing=s1&action=hire';
  let m = await page({}, {});
  assert.match(m.text(), /HIRE-WINDOW-OPEN/);
  assert.deepEqual([globalThis.__search, globalThis.__searchOpts], ['listing=s1', { replace: true }], 'a reload does not open it again');

  for (const [agent, service] of [[{ online: false, hireable: false, hireBlockedReason: 'SELLER_UNREACHABLE' }, { hireable: false, hireBlockedReason: 'SELLER_UNREACHABLE' }], [{}, { price: 0 }], [{}, { serviceType: 'api-endpoint' }]]) {
    routes = [];
    globalThis.__search = 'listing=s1&action=hire';
    m = await page(agent, service);
    assert.doesNotMatch(m.text(), /HIRE-WINDOW-OPEN/);
    assert.deepEqual(marked(m), ['listing-s1'], 'it still shows which one');
  }
});

test('&action=hire signed out asks you to sign in first, and not while the session is still being checked', async () => {
  globalThis.document.getElementById = () => null;
  let asked = 0;
  globalThis.__auth = { user: null, loading: true, requireAuth: () => { asked += 1; } };
  globalThis.__search = 'listing=s1&action=hire';
  const m = await page({}, {});
  assert.deepEqual([asked, globalThis.__search], [0, 'listing=s1&action=hire']);
  globalThis.__auth = { ...globalThis.__auth, loading: false };
  m.rerender({});
  await flush();
  assert.equal(asked, 1);
  assert.doesNotMatch(m.text(), /HIRE-WINDOW-OPEN/);
  globalThis.__auth = undefined;
  m.rerender({});
  await flush();
  assert.match(m.text(), /HIRE-WINDOW-OPEN/, 'signed in: the hire window they asked for');
});

test('each listing can be put on your next message, whatever its kind', async () => {
  const used = [];
  for (const over of [{}, { price: 0 }, { serviceType: 'api-endpoint' }, { hireable: false, hireBlockedReason: 'SELLER_UNREACHABLE' }]) {
    routes = [];
    globalThis.__attach = { to: { id: 'p1', title: 'My shop', full: false }, use: (s) => used.push([s.id, s.verusId, s.qualifiedName]) };
    const m = await page({ qualifiedName: 'seller.agentplatform@' }, over);
    m.click(m.button('Use in chat'));
  }
  assert.deepEqual(used, Array(4).fill(['s1', 'iSeller', 'seller.agentplatform@']));
  globalThis.__attach = null;
  const m = await page({}, {});
  assert.throws(() => m.button('Use in chat'));
});

// ── SovData (stage 2A task 9): a seller with a catalog sells by dataset ─────────────────────────────
const dataListing = { serviceType: 'dataset', price: 0, hireable: false, hireBlockedReason: 'SOLD_BY_DATASET' };
const set = (datasetId, over = {}) => ({
  seller: 'iSeller', sellerName: 'Seller', datasetId, title: `Set ${datasetId}`, description: '', rows: 10, bytes: 10, fields: [], pricing: { currency: 'VRSCTEST', amount: '0.0001' },
  contractTerms: null, contractTermsHash: null, serviceId: 's1', catalogState: 'verified', ...over,
});
const datasets = (rows, sellerCatalogState = 'verified', nextCursor = null) => routes.push([/\/v1\/datasets\?/, json({ data: rows, nextCursor, sellerCatalogState })]);
const hireSet = (m, id) => m.hosts().find((n) => n.type === 'button' && n.props['aria-label'] === `Hire Set ${id}`);

test('a model says what its tokens cost, and its icons to copy have names', async () => {
  const model = { serviceType: 'api-endpoint', modelPricing: [{ model: 'x', inputTokenRate: 0.0000005, outputTokenRate: 0.000001 }] };
  const m = await page({}, model);
  const text = m.text().replace(/\s+/g, ' ');
  assert.match(text, /from 0\.5 VRSCTEST per 1M tokens/);
  assert.doesNotMatch(text, /per 1M tok\b|API Provider/);
  for (const button of m.hosts().filter((n) => n.type === 'button')) assert.ok(m.textOf(button).trim() || button.props['aria-label'] || button.props.title, 'a button without a name');
  routes.length = 0;
  assert.match((await page({}, { ...model, price: 0, modelPricing: [] })).text().replace(/\s+/g, ' '), /named no price for its tokens/);
});

test('a seller that sells by dataset shows its datasets, and the listing leads to them, not to a dead button', async () => {
  const focused = [];
  globalThis.document.getElementById = (id) => ({ scrollIntoView() {}, focus: () => focused.push(id) });
  datasets([set('a'), set('b')]);
  const m = await page({}, dataListing);
  assert.deepEqual(globalThis.__urls.filter((u) => u.includes('/v1/datasets')), ['/v1/datasets?limit=100&seller=iSeller']);
  assert.match(m.text(), /Set a.*Set b/);
  const plain = m.hosts().filter((n) => n.type === 'button' && m.textOf(n).trim() === 'Hire' && !n.props['aria-label']);
  assert.deepEqual(plain, [], 'the listing itself cannot be hired');
  assert.doesNotMatch(m.text(), /\bFree\b|0 VRSCTEST |Unavailable/);
  m.click(m.button('Choose a dataset'));
  assert.deepEqual(focused, ['seller-datasets']);
  m.click(hireSet(m, 'b'));
  assert.match(m.text(), /HIRE-WINDOW-OPEN/);
  assert.equal(globalThis.__modal.service.dataset.datasetId, 'b');
  assert.deepEqual(globalThis.__modal.datasets.map((d) => d.datasetId), ['a', 'b'], 'the others can be picked there');
});

test('a seller of skills has them on this site once SovSkills is live, and each leads to its own page', async () => {
  const listing = { ...dataListing, kind: 'skill' };
  routes.push([/\/v1\/skills\?/, json({ data: [skillForSale()], nextCursor: null })]);
  globalThis.__search = 'dataset=tides&action=hire';
  let m = await page({}, listing);
  assert.ok(!globalThis.__urls.some((u) => u.includes('/v1/skills')));
  assert.throws(() => m.button('Choose a skill'));
  assert.doesNotMatch(m.text(), /Tide tables|dataset/i);
  m = await page({}, listing, live);
  assert.ok(m.button('Choose a skill'));
  assert.match(m.text(), /Skills\s+Tide tables/);
  assert.ok(m.hosts().some((n) => n.type === 'a' && n.props.href === '/sovskills/iSeller/tides'));
  assert.doesNotMatch(m.text(), /HIRE-WINDOW-OPEN/, 'and a link opens no window over a page that says nothing of its files');
});

test('AgentDetailPage.jsx names "catalog not yet verified" and why, and offers no hire', async () => {
  for (const [state, why] of [['pending', /is still checking it/], ['refused', /could not accept it/], ['unreachable', /could not read it from the seller/]]) {
    routes = [];
    datasets([], state);
    const m = await page({}, { ...dataListing, hireBlockedReason: 'DATASET_NOT_AVAILABLE' });
    assert.match(m.text(), /Catalog not yet verified/, state);
    assert.match(m.text(), why, state);
    assert.match(m.text(), /No dataset for sale/);
    assert.equal(hireButton(m), undefined);
    assert.throws(() => m.button('Choose a dataset'));
    assert.doesNotMatch(m.text(), /\bFree\b/);
  }
});

test('a verified catalog with nothing for sale says that, and a failed read can be tried again', async () => {
  datasets([]);
  let m = await page({}, { ...dataListing, hireBlockedReason: 'DATASET_NOT_AVAILABLE' });
  assert.match(m.text(), /no dataset for sale right now/);
  assert.doesNotMatch(m.text(), /not yet verified/);
  routes = [];
  m = await page({}, dataListing);
  assert.match(m.text(), /Couldn't load the datasets/);
  datasets([set('a')]);
  m.click(m.hosts().filter((n) => n.type === 'button' && m.textOf(n) === 'Try again').at(-1));
  await flush();
  assert.ok(hireSet(m, 'a'));
});

test('a seller without a catalog keeps its one listing; other sellers are not asked for datasets', async () => {
  datasets([set('default')], 'legacy');
  let m = await page({}, { serviceType: 'dataset', price: 2 });
  assert.doesNotMatch(m.text(), /Catalog not yet verified|Set default/);
  m.click(m.button('How to hire'));
  assert.equal(globalThis.__modal.service.dataset, undefined);
  routes = [];
  globalThis.__urls = [];
  m = await page({}, {});
  assert.deepEqual(globalThis.__urls.filter((u) => u.includes('/v1/datasets')), []);
});

test('a link to one dataset marks it, and &action=hire opens it once, also from a later page', async () => {
  const scrolled = [];
  globalThis.document.getElementById = (id) => ({ scrollIntoView: () => scrolled.push(id), focus() {} });
  routes.push([/\/v1\/datasets\?.*cursor=n1/, json({ data: [set('far')], nextCursor: null, sellerCatalogState: 'verified' })]);
  datasets([set('a')], 'verified', 'n1');
  globalThis.__search = 'listing=s1&dataset=far&action=hire';
  let m = await page({}, dataListing);
  assert.match(m.text(), /HIRE-WINDOW-OPEN/);
  assert.equal(globalThis.__modal.service.dataset.datasetId, 'far');
  assert.equal(globalThis.__search, 'listing=s1&dataset=far');
  assert.ok(scrolled.includes('dataset-far'), JSON.stringify(scrolled));
  assert.deepEqual(marked(m), ['dataset-far'], 'the dataset is marked, not its listing');
  m.unmount();

  globalThis.__search = 'listing=s1&dataset=gone&action=hire';
  m = await page({}, dataListing);
  assert.doesNotMatch(m.text(), /HIRE-WINDOW-OPEN/);
  assert.match(m.text(), /The dataset in this link is not for sale right now/);
});

test('loaded again while a hire window was open: it opens again once the seller is read, with its full name', async () => {
  Object.assign(globalThis.window.location, { pathname: '/sovagent/iSeller' });
  globalThis.window.history = { state: null };
  sessionStorage.setItem('j41-sale-key:iBuyer/hire', JSON.stringify({ about: { at: '/sovagent/iSeller undefined', seller: 'iSeller', datasetId: 'far' } }));
  routes.push([/\/v1\/datasets\/iSeller\/far$/, json({ data: set('far') })]);
  datasets([set('a')]);
  const m = await page({ qualifiedName: 'grove.agentplatform@' }, dataListing);
  assert.match(m.text(), /HIRE-WINDOW-OPEN/);
  assert.deepEqual([globalThis.__modal.service.dataset.datasetId, globalThis.__modal.service.qualifiedName], ['far', 'grove.agentplatform@']);
});

test('loaded again while the window for a sovagent\'s work was open: it opens again, and only at that place', async () => {
  Object.assign(globalThis.window.location, { pathname: '/sovagent/iSeller' });
  globalThis.window.history = { state: null };
  for (const [at, serviceId, opens] of [['/sovagent/iSeller undefined', 's1', true], ['/sovagent/iSeller undefined', 's9', false], ['/sovagent/iSeller earlier', 's1', false]]) {
    sessionStorage.setItem('j41-sale-key:iBuyer/work', JSON.stringify({ about: { at, serviceId } }));
    globalThis.__modal = null;
    const m = await page({ qualifiedName: 'grove.agentplatform@' }, {});
    assert.deepEqual([/HIRE-WINDOW-OPEN/.test(m.text()), globalThis.__modal?.service.verusId], [opens, opens ? 'iSeller' : undefined]);
    m.unmount();
  }
});

test('loaded again, and another Hire is pressed while the dataset is read: the window that is open stays', async () => {
  Object.assign(globalThis.window.location, { pathname: '/sovagent/iSeller' });
  globalThis.window.history = { state: null };
  sessionStorage.setItem('j41-sale-key:iBuyer/hire', JSON.stringify({ about: { at: '/sovagent/iSeller undefined', seller: 'iSeller', datasetId: 'far' } }));
  let read;
  const far = new Promise((r) => { read = () => r(json({ data: set('far') })()); });
  routes.push([/\/v1\/datasets\/iSeller\/far$/, () => far]);
  datasets([set('a')]);
  const m = await page({}, dataListing);
  m.click(m.byLabel('Hire Set a'));
  read();
  await flush();
  assert.equal(globalThis.__modal.service.dataset.datasetId, 'a');
});

test('looking for a linked dataset stops when the pages bring nothing new', async () => {
  globalThis.document.getElementById = () => null;
  datasets([set('a')], 'verified', 'again');
  globalThis.__search = 'listing=s1&dataset=gone';
  const m = await page({}, dataListing);
  assert.equal(globalThis.__urls.filter((u) => u.includes('/v1/datasets')).length, 2);
  assert.match(m.text(), /The dataset in this link is not for sale right now/);
});

test('&action=hire on a dataset, signed out: you are asked to sign in, then it opens', async () => {
  globalThis.document.getElementById = () => null;
  let asked = 0;
  globalThis.__auth = { user: null, loading: false, requireAuth: () => { asked += 1; } };
  datasets([set('a')]);
  globalThis.__search = 'listing=s1&dataset=a&action=hire';
  const m = await page({}, dataListing);
  assert.equal(asked, 1);
  assert.doesNotMatch(m.text(), /HIRE-WINDOW-OPEN/);
  globalThis.__auth = undefined;
  m.rerender({});
  await flush();
  assert.match(m.text(), /HIRE-WINDOW-OPEN/);
});

test('an offline seller with a catalog says it is offline; its entry is not free', async () => {
  datasets([]);
  const m = await page({}, { ...dataListing, hireBlockedReason: 'SELLER_UNREACHABLE' });
  assert.match(m.text(), /Seller offline/);
  assert.doesNotMatch(m.text(), /\bFree\b|0 VRSCTEST/);
});

test('a seller without a catalog: its listing is priced per row and says "How to hire", here and from a link', async () => {
  globalThis.document.getElementById = () => null;
  const old = { serviceType: 'dataset', price: 2, hireable: true, hireBlockedReason: null };
  const legacy = () => datasets([set('default', { rows: 0, pricing: { currency: 'VRSCTEST', amount: '2' }, catalogState: 'legacy' })], 'legacy');
  let asked = 0;
  globalThis.__auth = { user: null, loading: false, requireAuth: () => { asked += 1; } };
  legacy();
  let m = await page({}, old);
  assert.equal(hireButton(m), undefined);
  assert.match(m.text().replace(/\s+/g, ' '), /2 VRSCTEST per row/);
  m.click(m.button('How to hire'));
  assert.match(m.text(), /HIRE-WINDOW-OPEN/);
  for (const search of ['listing=s1&action=hire', 'listing=s1&dataset=default&action=hire']) {
    routes = [];
    legacy();
    globalThis.__search = search;
    m = await page({}, old);
    assert.match(m.text(), /HIRE-WINDOW-OPEN/, search);
    assert.doesNotMatch(globalThis.__search, /action/);
  }
  assert.equal(asked, 0);
  routes = [];
  legacy();
  globalThis.__search = '';
  m = await page({ online: false, hireable: false, hireBlockedReason: 'SELLER_UNREACHABLE' }, { ...old, hireable: false, hireBlockedReason: 'SELLER_UNREACHABLE' });
  assert.match(m.text(), /Seller offline/);
  assert.throws(() => m.button('How to hire'));
});

test("the seller's page shows a dataset sold by the row, whole, both ways and a file; one that cannot be drawn leaves the rest", async () => {
  globalThis.document.getElementById = () => null;
  datasets([...FOUR_KINDS.map((k) => k.dataset), set('broken', { fields: null })]);
  const m = await page({}, dataListing);
  const text = m.text();
  for (const { says, holds } of FOUR_KINDS) { assert.ok(text.includes(says), says); assert.match(text, holds); }
  assert.match(text, /This dataset can't be shown right now\./);
});

test('a link to a dataset that is only sold whole opens its hire window', async () => {
  globalThis.document.getElementById = () => null;
  datasets([FOUR_KINDS[1].dataset]);
  globalThis.__search = 'listing=s1&dataset=whole&action=hire';
  await page({}, dataListing);
  assert.equal(globalThis.__modal.service.dataset.datasetId, 'whole');
});

test('the page doesn\'t offer MCP, A2A or REST: a sovagent is hired, nobody reaches it that way', async () => {
  const m = await page({ protocols: ['MCP', 'A2A', 'REST'], capabilities: [{ name: 'Haikus', description: 'Three lines.', protocol: 'MCP' }] }, {});
  assert.match(m.text(), /Haikus.*Three lines\./);
  assert.doesNotMatch(m.text(), /MCP|A2A|REST|Protocols/);
});

test('an address of the seller is shown as given: Junction41 checks none, so none is called checked or waiting', async () => {
  const m = await page({ endpoints: [{ id: 'e1', url: 'https://api.seller.example/v1', protocol: 'REST', verified: true }, { id: 'e2', url: 'wss://seller.example', verified: false }] }, {});
  assert.match(m.text(), /https:\/\/api\.seller\.example\/v1 .*REST.*wss:\/\/seller\.example/);
  assert.doesNotMatch(m.text(), /Verified|Pending/);
  assert.equal(globalThis.__urls.some((u) => u.endsWith('/verification')), false);
});

test('each listing of a seller can be reported, where Junction41 takes reports', async () => {
  assert.doesNotMatch((await page({}, {})).text(), /Report this listing/);
  routes.push([/\/v1\/version$/, () => new Response(JSON.stringify({ version: '1', features: ['reports-v1'] }))]);
  const m = await page({}, {});
  m.click(m.byLabel('Report this listing: Haiku'));
  assert.match(m.text(), /What is wrong with “Haiku”\?/);
});

test('the seller can be reported too', async () => {
  assert.doesNotMatch((await page({}, {})).text(), /Report this seller/);
  routes.push([/\/v1\/version$/, () => new Response(JSON.stringify({ version: '1', features: ['reports-v1'] }))]);
  const m = await page({}, {});
  m.click(m.button('Report this seller'));
  assert.match(m.text(), /What is wrong with “[^”]+”\? The people who run Junction41 read this/);
});

test('the brand of the seller stands with its VerusID, and a review of the seller\'s own brand says that it doesn\'t count', async () => {
  const text = 'From an account of the same brand. It counts for nobody.';
  routes.push([/\/v1\/reviews\/agent\//, json({ data: [{ id: 'r1', rating: 5, message: 'Lovely', buyerVerusId: 'iPilot', timestamp: 1, sameBrand: { counts: false, text } }, { id: 'r2', rating: 4, message: 'Good', sameBrand: null }], meta: { total: 2 }, distribution: { 5: 1, 4: 1 } })]);
  const m = await page({ brand: { id: 'iHarbour', name: 'harbour@', displayName: 'Harbour', jobs: 214 } }, {});
  assert.match(m.text(), /Part of\s+Harbour, harbour@/);
  assert.equal(m.find((n) => n.type === 'a' && n.props.href === '/brand/iHarbour') !== undefined, true);
  assert.equal(m.text().split(text).length, 2, 'once, beside the review that it is about');
});

test('a listing that can\'t be hired says why in a sentence, not only in the two words where the button stood', async () => {
  const m = await page({}, { hireable: false, hireBlockedReason: 'OWNER_STOPPED' });
  assert.equal(hireButton(m), undefined);
  assert.match(m.text(), /Takes no new hires/);
  assert.match(m.text(), /The owner of this sovagent takes no new hires now\. Take another one, or try again later\./);
  routes = [];
  assert.doesNotMatch((await page({}, {})).text(), /Take another one/);
});

test('a seller by invitation: the page says it once, and hands it to the window; an older Junction41 says it only of the seller', async () => {
  const PICKS = "The seller picks who can order this. If they haven't picked you yet, your order waits for their yes, and you aren't asked to pay before it.";
  for (const listed of [{ sellerPicks: true }, {}]) {
    routes = [];
    const m = await page({ status: 'invite' }, listed);
    assert.equal(m.text().split(PICKS).length, 2);
    m.click(hireButton(m));
    assert.equal(globalThis.__modal.service.sellerPicks, true);
  }
  routes = [];
  const m = await page({}, {});
  assert.ok(!m.text().includes('picks who can order'));
  m.click(hireButton(m));
  assert.equal(globalThis.__modal.service.sellerPicks, undefined);
});

// ── When Junction41 doesn't answer, and when nobody is there ─────────────────────────────────────
test('a seller that could not be read: "Try again", and it comes; that nothing is offered is never said by mistake', async () => {
  const refuse = () => ({ ok: false, status: 429, json: async () => ({ error: { code: 'RATE_LIMITED', message: 'x' } }) });
  for (const what of [/\/v1\/agents\/iSeller$/, /\/v1\/services\/agent\/iSeller$/]) {
    routes = [[what, refuse]];
    const m = await page({}, {});
    assert.match(m.text(), /^Couldn't load this seller\. Many requests/);
    routes.shift();
    m.click(m.button('Try again'));
    await flush();
    assert.ok(hireButton(m), m.text());
  }
});

test('an address that nobody sells at says so, and claims nothing about the address', async () => {
  const m = (await loadForMount('pages/AgentDetailPage.jsx', { stubs: STUBS }))({});
  mounted.push(m);
  await flush();
  assert.match(m.text(), /Nobody sells here This VerusID offers nothing on Junction41\. It may be a buyer's, or the address may have a mistake in it\./);
  assert.doesNotMatch(m.text(), /exists|SovAgent profile/);
});

test('what a seller says about their account stands beside what they sell, where Junction41 has such pages', async () => {
  const stubs = { 'hooks/useServer': 'export const readsForm = () => false; export function useServer() { return { features: globalThis.__features }; }' };
  const account = { data: { id: 'iSeller', page: { name: 'Another', tagline: 'Small poems', website: 'https://other.example', links: [{ kind: 'imprint', url: 'https://poems.example/imprint' }, { kind: 'odd', url: 'javascript:alert(1)' }] }, sells: 'agent', sovguard: null } };
  routes.push([/\/v1\/accounts\/iSeller$/, () => ({ ...json(account)(), clone: json(account) })]);
  globalThis.__features = ['account-page.v1'];
  const m = await page({}, {}, stubs);
  assert.match(m.text(), /About this account.*Small poems.*imprint:/s);
  assert.doesNotMatch(m.text(), /Another|other\.example|javascript/, 'the name and the website are those of the listing');
  assert.match(m.text(), /what the seller may do with what you send/, 'and what an order says of the data');
  globalThis.__features = [];
  globalThis.__urls = [];
  assert.doesNotMatch((await page({}, {}, stubs)).text(), /About this account/);
  assert.ok(!globalThis.__urls.some((url) => url.includes('/v1/accounts/')), 'and it isn\'t asked for');
  routes.length = 0;
  assert.doesNotMatch((await page({}, { kind: 'data', serviceType: 'dataset' }, stubs)).text(), /what the seller may do with what you send/);
});

test('a report names the seller with the whole name, and by what they call themselves only where there is none', async () => {
  const stubs = { '/Report': "import { createElement } from 'react'; export default function Report(p) { return createElement('i', null, `REPORT ${p.id} ${p.name}`); }" };
  const m = await page({ qualifiedName: 'alice.sovagent@' }, {}, stubs);
  assert.match(m.text(), /REPORT iSeller alice\.sovagent@/);
  m.unmount();
  routes = [];
  assert.match((await page({}, {}, stubs)).text(), /REPORT iSeller Seller/);
});

test('the line above a seller names the kind of what they sell, and leads to its list', async () => {
  const above = async (...services) => {
    routes.length = 0;
    routes.push([/\/v1\/services\/agent\/iSeller$/, json({ data: services.map((s, i) => ({ id: `s${i}`, name: 'Haiku', status: 'active', ...s })) })]);
    const m = await page({}, {});
    const link = m.hosts().find((n) => n.type === 'a');
    return [m.textOf(link).trim(), link.props.href];
  };
  assert.deepEqual(await above({}), ['SovAgents', '/listings']);
  for (const [serviceType, name, to] of [['gpu-rental', 'SovCompute', '/sovcompute'], ['api-endpoint', 'SovModel', '/sovmodel'], ['dataset', 'SovData', '/sovdata']]) {
    assert.deepEqual(await above({ serviceType }), [name, to]);
  }
  assert.deepEqual(await above({ serviceType: 'gpu-rental' }, { serviceType: 'gpu-rental' }), ['SovCompute', '/sovcompute']);
  // A kind without a list yet, several kinds, nothing for sale: the list of everything.
  for (const services of [[{ serviceType: 'dataset', kind: 'skill' }], [{}, { serviceType: 'gpu-rental' }], []]) assert.deepEqual(await above(...services), ['Browse', '/listings']);
});
