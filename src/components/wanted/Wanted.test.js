// "Data wanted" on SovBounties: the two tabs, the list, the form, and the page of one card, with a stand-in for Junction41.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { kindOfDataset } from '../../test-utils/datasetKinds.js';
import { loadModule } from '../../test-utils/loadModule.js';
import { loadForMount } from '../../test-utils/mountHooks.js';

const { WANTED, WANTED_REPORTS } = await loadModule('sovdata/shared/index.ts');

const STUBS = {
  'context/AuthContext': "export function useAuth() { return { user: globalThis.__user, loading: false, requireAuth() { globalThis.__asked++; } }; }",
  'context/IdentityContext': 'export function useDisplayName(id) { return id; }',
  '/Toast': 'export function useToast() { return (m) => globalThis.__toasts.push(m); }',
  '/PostBountyModal': 'export default function Stub() { return null; }', '/VerticalSwitcher': 'export default function Stub() { return null; }', '/BountyCard': 'export default function Stub() { return null; }',
  '/UseInChat': 'export default function Stub() { return null; }', '/usePassesSold': 'export default () => false;',
  '/useDebounce': 'export default (value) => value;',
  'react-router-dom': `
    import { createElement } from 'react';
    export function useParams() { return { id: 'c1' }; }
    export function useSearchParams() { return [new URLSearchParams(globalThis.__search), (to) => { globalThis.__went.push(String(new URLSearchParams(to))); }]; }
    export function useNavigate() { return (to) => { globalThis.__went.push(to); }; }
    export function Link(p) { return createElement('a', { href: p.to, onClick: p.onClick, 'aria-current': p['aria-current'] }, p.children); }`,
  'lucide-react': ['AlertTriangle', 'Award', 'Plus', 'X', 'ArrowLeft', 'Check', 'Minus', 'Lock', 'LockOpen'].map((n) => `export function ${n}() { return null; }`).join('\n'),
};
const res = (status, body) => { const r = { ok: status < 400, status, headers: { get: () => null }, json: async () => body, clone: () => r }; return r; };
const card = (over = {}) => ({
  id: 'c1', topic: 'Prices of e-bikes', country: 'DE', place: null, placeHidden: false, columns: [{ name: 'model', type: 'string' }, { name: 'weight_g', type: 'number' }], freshDays: null, maxPrice: '0.01',
  currency: 'VRSCTEST', rows: 1000, asked: 3, askedBought: 1, answers: 0, postedOn: '2026-12-20', endsOn: '2027-02-20', state: 'open', ...over,
});
const page = (over = {}) => ({ ...card(), offers: [], you: globalThis.__user ? { ask: false, answers: [] } : null, ...over });
const FITS = { columns: 2, missing: [], price: 'fits', age: 'fits', date: '2026-12-01', rows: 'fits', points: 23 };
const me = { verusId: 'iMe', identityName: 'me' };

let answer, calls, mounted;
beforeEach(() => {
  globalThis.__user = null; globalThis.__asked = 0; globalThis.__toasts = []; globalThis.__went = []; globalThis.__search = '';
  calls = []; mounted = [];
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' } };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } };
  globalThis.fetch = async (url, init = {}) => {
    const call = [init.method ?? 'GET', String(url), init.body && JSON.parse(init.body)];
    calls.push(call);
    return answer(...call);
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
async function open(path, props = {}) {
  const m = (await loadForMount(path, { stubs: STUBS }))(props);
  mounted.push(m);
  await flush();
  return m;
}
const press = async (m, button) => { m.click(m.button(button)); await flush(); };
const links = (m) => m.hosts().filter((n) => n.type === 'a').map((n) => n.props.href);

test('SovBounties has two tabs, and only the one that is open asks for anything', async () => {
  answer = (_, url) => res(200, { data: url.startsWith('/v1/wanted') ? [card()] : [], nextCursor: null });
  const work = await open('pages/BountiesPage.jsx');
  assert.ok(links(work).includes('/sovbounties?kind=data'));
  assert.ok(calls.every(([, url]) => !url.includes('wanted')));
  calls = []; globalThis.__search = 'kind=data';
  const data = await open('pages/BountiesPage.jsx');
  assert.ok(links(data).includes('/sovbounties'));
  assert.ok(links(data).includes('/wanted/c1'));
  assert.deepEqual(calls.map(([, url]) => url), ['/v1/wanted?sort=new&limit=20']);
  assert.match(data.text(), /Prices of e-bikes.*Germany.*up to 0\.01 VRSCTEST for a row.*by 3 people, 1 of them has bought here before/);
});

test('the list: search, country, order, the next page, and your own cards', async () => {
  globalThis.__user = me;
  answer = (_, url) => res(200, { data: [card({ id: url.includes('cursor') ? 'c2' : 'c1' })], nextCursor: url.includes('cursor') ? null : 'more+1' });
  const m = await open('components/wanted/WantedBoard.jsx');
  await press(m, 'Show more');
  assert.equal(calls.at(-1)[1], '/v1/wanted?sort=new&limit=20&cursor=more%2B1');
  assert.deepEqual(links(m), ['/wanted/c1', '/wanted/c2']);
  m.change(m.byLabel('Search'), 'bikes');
  m.change(m.byLabel('Country'), 'DE');
  m.change(m.byLabel('Order'), 'asked');
  await flush();
  assert.equal(calls.at(-1)[1], '/v1/wanted?sort=asked&limit=20&q=bikes&country=DE');
  assert.match(m.text(), /Other people don’t see that it is you who asks; Junction41 does/);
  answer = () => res(200, { data: [], nextCursor: null });
  await press(m, 'Yours');
  assert.equal(calls.at(-1)[1], '/v1/me/wanted?limit=50');
  assert.ok(m.text().includes(`until ${WANTED.keptDays} days after they are over`));
});

test('a list that can’t be read says so, and an older server has no cards', async () => {
  answer = () => res(500, {});
  const m = await open('components/wanted/WantedBoard.jsx');
  assert.match(m.text(), /Couldn't load the cards/);
  answer = () => res(200, { data: [card()], nextCursor: null });
  await press(m, 'Try again');
  assert.deepEqual(links(m), ['/wanted/c1']);
  answer = () => res(404, { error: { code: 'NOT_FOUND', message: 'Route not found' } });
  assert.match((await open('components/wanted/WantedBoard.jsx')).text(), /This server has no wanted cards yet/);
});

test('the form: cards like yours while you type, what is wrong at its field, and the card that is sent', async () => {
  globalThis.__user = me;
  answer = (method) => (method === 'POST' ? res(201, { data: page({ id: 'new' }) }) : res(200, { data: [card()], nextCursor: null }));
  let closed = 0;
  const m = await open('components/wanted/PostWanted.jsx', { onClose: () => { closed++; } });
  assert.equal(calls.length, 0);
  // Who reads it: an open lock, and one press says the rest.
  const [readers] = m.hosts().filter((n) => n.type === 'details');
  assert.deepEqual([readers.props['data-readers'], readers.props['data-lock']], ['junction41', 'open']);
  assert.match(m.text(), /Everybody can read this card, Junction41's server too.*sees who buys.*keeps your VerusID with the card/);
  assert.match(m.text(), /They don’t see who\. Only Junction41 knows that/);
  assert.match(m.text(), /from the next full hour/);
  m.change(m.byLabel('Which data?'), 'e-bikes');
  await flush();
  assert.equal(calls.at(-1)[1], '/v1/wanted?q=e-bikes&limit=3');
  assert.deepEqual(links(m).filter((to) => to.startsWith('/')), ['/wanted/c1']);
  await press(m, 'Put it up');
  assert.ok(m.byLabel('Column 1').props['aria-invalid']);
  assert.match(m.text(), /Name at least one column/);
  assert.ok(calls.every(([method]) => method === 'GET'));

  m.change(m.byLabel('Column 1'), 'model');
  await press(m, 'Add a column');
  m.change(m.byLabel('Column 2'), 'weight_g');
  m.change(m.byLabel('Type of column 2'), 'number');
  m.change(m.byLabel('Place (optional)'), 'Berlin');
  assert.equal(m.byLabel('wanted-place-hidden').props.checked, true);
  assert.match(m.text(), /Hide the place until 5 people ask who have bought here before\..*can still find it out.*leave it out/);
  m.change(m.byLabel('Country'), 'DE');
  m.change(m.byLabel('The most you would pay for one row, in VRSCTEST'), '0.010');
  m.change(m.byLabel('How many rows you want'), '1000');
  await press(m, 'Put it up');
  assert.deepEqual(calls.at(-1), ['POST', '/v1/wanted', {
    topic: 'e-bikes', country: 'DE', place: 'Berlin', placeFrom5: true, columns: [{ name: 'model', type: 'string' }, { name: 'weight_g', type: 'number' }], freshDays: null, maxPrice: '0.01', rows: 1000,
  }]);
  assert.deepEqual([globalThis.__went, closed], [['/wanted/new'], 1]);

  answer = (method) => (method === 'POST' ? res(429, { error: { code: 'CARDS_TODAY', message: 'You can put up 5 new cards a day.' } }) : res(200, { data: [], nextCursor: null }));
  await press(m, 'Put it up');
  assert.match(m.text(), /You can put up 5 new cards a day/);
  assert.equal(calls.filter(([method]) => method === 'POST').length, 2, 'what a day allows is not asked for again');
});

test('the page of a card: its datasets with how they fit, and the button to buy goes to the dataset', async () => {
  answer = () => res(200, { data: page({ answers: 1, offers: [{ fit: { ...FITS, missing: ['weight_g'], columns: 1 }, dataset: kindOfDataset('bikes', { pricing: { currency: 'VRSCTEST', amount: '0.001' } }) }] }) });
  const m = await open('pages/WantedPage.jsx');
  assert.match(m.text(), /Prices of e-bikes.*Set bikes.*Has 1 of 2 columns, not weight_g.*The price fits/);
  await press(m, /^Hire|^Buy/);
  assert.deepEqual(globalThis.__went, ['/sovagent/iSeller?dataset=bikes']);
  await press(m, 'I want this too');
  assert.equal(globalThis.__asked, 1);
  assert.equal(calls.length, 1, 'nobody is signed in: nothing is sent');
});

test('"I want this too" and back, and the last one who leaves ends the card', async () => {
  globalThis.__user = me;
  let mine = false;
  answer = (method, url) => {
    if (method === 'POST') mine = true;
    if (method === 'DELETE') { mine = false; return res(200, { data: { left: true } }); }
    assert.ok(url.startsWith('/v1/wanted/c1'));
    return res(200, { data: page({ asked: mine ? 4 : 3, you: { ask: mine, answers: [] } }) });
  };
  const m = await open('pages/WantedPage.jsx');
  await press(m, 'I want this too');
  assert.deepEqual(calls.at(-1).slice(0, 2), ['POST', '/v1/wanted/c1/me-too']);
  assert.match(m.text(), /by 4 people/);
  assert.match(m.text(), /You ask for this\. Other people don’t see that, only Junction41 does/);
  assert.throws(() => m.button('I have this data'), 'who asks does not answer');
  await press(m, 'Take me off');
  assert.deepEqual(calls.at(-2).slice(0, 2), ['DELETE', '/v1/wanted/c1/me-too']);
  assert.match(m.text(), /by 3 people/);
  assert.match(m.text(), /You are off it\. Others see that from the next full hour/);

  await press(m, 'I want this too');
  answer = (method) => (method === 'DELETE' ? res(200, { data: { left: true } }) : res(404, { error: { code: 'CARD_NOT_FOUND', message: 'There is no such card, or it is over.' } }));
  await press(m, 'Take me off');
  assert.match(m.text(), /There is no such card, or it is over/);
});

test('a report: one of four reasons, about the card or about one answer, and nobody signed out sends one', async () => {
  const dataset = kindOfDataset('bikes', { pricing: { currency: 'VRSCTEST', amount: '0.001' } });
  answer = (method) => (method === 'POST' ? res(200, { data: { reported: true } }) : res(200, { data: page({ answers: 1, offers: [{ fit: FITS, dataset }] }) }));
  const out = await open('pages/WantedPage.jsx');
  await press(out, 'Report this card');
  assert.deepEqual([globalThis.__asked, calls.length], [1, 1]);

  globalThis.__user = me;
  const m = await open('pages/WantedPage.jsx');
  await press(m, 'Report this card');
  assert.match(m.text(), /Nobody else learns that it was you/);
  assert.equal(m.hosts().filter((n) => n.props.name === 'report-reason').length, WANTED_REPORTS.length);
  calls = [];
  await press(m, 'Send the report');
  assert.deepEqual(calls, [], 'without a reason nothing is sent');
  assert.match(m.text(), /Choose a reason/);
  m.byLabel('It is about a private person').props.onChange({ target: { checked: true } });
  await flush();
  await press(m, 'Send the report');
  assert.deepEqual(calls, [['POST', '/v1/wanted/c1/report', { reason: 'private_person' }]]);
  assert.match(m.text(), /Junction41 has your report/);
  m.click(m.byLabel('Close'));
  await flush();
  m.click(m.byLabel('Report this answer: Set bikes'));
  await flush();
  m.byLabel('It isn’t honest').props.onChange({ target: { checked: true } });
  await flush();
  answer = () => res(429, { error: { code: 'REPORTS_TODAY', message: 'You can report 10 times a day.' } });
  await press(m, 'Send the report');
  assert.deepEqual(calls.at(-1), ['POST', '/v1/wanted/c1/report', { reason: 'dishonest', seller: dataset.seller, datasetId: 'bikes' }]);
  assert.match(m.text(), /You can report 10 times a day/);
});

test('the operator reads what was reported, and hides a card or shows it again', async () => {
  const row = (over) => ({ cardId: 'c1', topic: 'Prices of e-bikes', place: 'Hidden Lane 5', columns: ['model', 'price'], hidden: false, seller: null, datasetId: null, reason: 'private_person', reports: 3, lastOn: '2026-12-26', ...over });
  answer = (method) => res(200, { data: { id: 'c1', hidden: method === 'POST' } });
  let read = 0;
  const m = await open('components/wanted/WantedReports.jsx', { reports: [row(), row({ cardId: 'c2', hidden: true, reason: 'dishonest', reports: 1, seller: 'iSeller', datasetId: 'bikes' })], onChanged: () => { read++; } });
  assert.match(m.text(), /Prices of e-bikes.*It is about a private person.*3 reports.*Hidden Lane 5.*model, price/);
  assert.match(m.text(), /It isn’t honest.*1 report\b.*iSeller.*bikes/);
  await press(m, 'Hide the card');
  await press(m, 'Show it again');
  assert.deepEqual(calls.map((c) => c.slice(0, 2)), [['POST', '/v1/admin/wanted/c1/hide'], ['DELETE', '/v1/admin/wanted/c2/hide']]);
  assert.equal(read, 2);
  assert.match((await open('components/wanted/WantedReports.jsx', { reports: [] })).text(), /Nobody has reported a card/);
});

test('a seller answers: their datasets of rows, the best fit first, and can take one back', async () => {
  globalThis.__user = me;
  let own = [];
  const price = { currency: 'VRSCTEST', amount: '0.001' };
  const sets = [
    kindOfDataset('other', { pricing: price }), kindOfDataset('book', { kind: 'file', rows: 0, fields: [], wholePrice: price }),
    kindOfDataset('bikes', { pricing: price, fields: [{ name: 'Model', type: 'string' }, { name: 'weight g', type: 'number' }] }),
  ].map((d) => ({ ...d, seller: 'iMe' }));
  answer = (method, url, body) => {
    if (url.startsWith('/v1/datasets')) return res(200, { data: sets, nextCursor: null, sellerCatalogState: 'verified' });
    if (method === 'POST') own = [body.datasetId];
    if (method === 'DELETE') { own = []; return res(200, { data: { left: true } }); }
    return res(200, { data: page({ you: { ask: false, answers: own } }) });
  };
  const m = await open('pages/WantedPage.jsx');
  await press(m, 'I have this data');
  assert.ok(calls.at(-1)[1].startsWith('/v1/datasets?limit=50&seller=iMe'));
  const text = m.text();
  assert.ok(text.indexOf('Set bikes') < text.indexOf('Set other') && !text.includes('Set book'), text);
  assert.match(text, /Has both columns/);
  await press(m, 'Answer with this');
  assert.deepEqual(calls.at(-1), ['POST', '/v1/wanted/c1/answers', { datasetId: 'bikes' }]);
  assert.match(m.text(), /You answered with bikes/);
  assert.throws(() => m.button('I want this too'), 'who answers does not ask');
  await press(m, 'Take it back');
  assert.deepEqual(calls.at(-2).slice(0, 2), ['DELETE', '/v1/wanted/c1/answers/bikes']);
  assert.ok(m.button('I have this data'));
});

test('a card that is over or hidden says so and has nothing to press; one that is gone offers the others', async () => {
  globalThis.__user = me;
  for (const [state, says] of [['ended', /This card is over/], ['hidden', /Junction41 has hidden this card/]]) {
    answer = () => res(200, { data: page({ state, you: { ask: true, answers: [] } }) });
    const m = await open('pages/WantedPage.jsx');
    assert.match(m.text(), says);
    assert.throws(() => m.button('Take me off'));
  }
  answer = () => res(404, { error: { code: 'CARD_NOT_FOUND', message: 'There is no such card, or it is over.' } });
  const gone = await open('pages/WantedPage.jsx');
  assert.match(gone.text(), /There is no such card, or it is over/);
  assert.ok(links(gone).includes('/sovbounties?kind=data'));
});
