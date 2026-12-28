// What a seller sells on websites of their own (/packs): the websites, the orders, what has to go back and who says that nothing answers.
// While packs are switched off there is no such page, and nothing of it is asked for.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { order, placement } from '../test-utils/packs.js';

const STUBS = {
  'context/AuthContext': "const user = { verusId: 'iSeller' }; export function useAuth() { return { user }; }", 'hooks/usePageTitle': 'export default function usePageTitle() {}',
  'hooks/useServer': 'export function useServer() { return globalThis.__server; }',
  'react-router-dom': "import { createElement } from 'react'; export function Link(p) { return createElement('a', { href: p.to }, p.children); }",
};
const mount = await loadForMount('pages/PacksPage.jsx', { stubs: STUBS });
const res = (status, body) => { const r = { ok: status < 400, status, headers: { get: () => null }, json: async () => body, clone: () => r }; return r; };
const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); };
let calls, open, routes, before;
beforeEach(() => {
  before = { fetch: globalThis.fetch, document: globalThis.document };
  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  globalThis.__server = { features: ['orders.v1'], rules: '1' };
  calls = []; open = [];
  routes = {
    'GET /v1/me/placements': () => res(200, { data: [placement()] }), 'GET /v1/me/orders': () => res(200, { data: [order()], nextCursor: null }),
    'GET /v1/me/services': () => res(200, { data: [{ id: 's1', name: 'Answers about boats', status: 'active', serviceType: 'agent' }, { id: 's2', name: 'Maps', status: 'active', serviceType: 'agent' }] }),
  };
  globalThis.fetch = async (url, init = {}) => {
    const [path, query] = String(url).split('?');
    calls.push([`${init.method ?? 'GET'} ${path}`, init.body ? JSON.parse(init.body) : query]);
    return routes[calls.at(-1)[0]]?.() ?? res(404, { error: { code: 'NOT_FOUND', message: 'Route not found' } });
  };
});
afterEach(() => { open.forEach((m) => m.mounted && m.unmount()); Object.assign(globalThis, before); });
async function show() {
  const m = mount({});
  open.push(m);
  await flush();
  m.press = async (name) => { m.click(m.button(name)); await flush(); };
  return m;
}
const sent = (what) => calls.filter(([w]) => w === what).map(([, body]) => body);

test('packs are switched off: there is no such page, and nothing is asked', async () => {
  globalThis.__server = { features: ['jobs.hire-v1'], rules: '1' };
  assert.match((await show()).text(), /This page doesn't exist/);
  globalThis.__server = null;
  const m = await show();
  assert.doesNotMatch(m.text(), /pack|not found/i, 'not known yet');
  assert.deepEqual(calls, []);
});

test('what Junction41 sees of an order is said as readers.json says it', async () => {
  const text = (await show()).text().replace(/\s+/g, ' ');
  assert.match(text, /Junction41 can read this order.*Junction41 sees which pack is bought, from whom, what is paid for it, and how much of it is used\./);
  assert.doesNotMatch(text, /doesn.t know who buys|doesn.t see what they ask/);
});

test('the websites: which listing is sold there, the line to put in, and switching one off and on', async () => {
  const m = await show();
  assert.match(m.text(), /https:\/\/shop\.example.*Answers about boats/);
  assert.ok(m.text().includes(placement().line));
  routes['PATCH /v1/me/placements/p1'] = () => { routes['GET /v1/me/placements'] = () => res(200, { data: [placement({ state: 'off' })] }); return res(200, { data: placement({ state: 'off' }) }); };
  await m.press('Stop selling there');
  assert.deepEqual(sent('PATCH /v1/me/placements/p1'), [{ state: 'off' }]);
  assert.ok(!m.text().includes(placement().line), 'a website that is off needs no line');
  await m.press('Sell there again');
  assert.deepEqual(sent('PATCH /v1/me/placements/p1').at(-1), { state: 'on' });
});

test('a line that names an older address of the chat is said to be one, and one that isn\'t there yet too', async () => {
  routes['GET /v1/me/placements'] = () => res(200, { data: [placement({ lineIsOld: true })] });
  const m = await show();
  assert.match(m.text(), /doesn’t work any more\. Put this one in its place:/);
  assert.ok(m.text().includes(placement().line));
  routes['GET /v1/me/placements'] = () => res(200, { data: [placement({ line: null, lineIsOld: false })] });
  assert.match((await show()).text(), /There is no line to put into the website yet\./);
});

test('one more website, and what Junction41 says about one it can\'t take', async () => {
  const m = await show();
  m.change(m.byLabel('Address of the website'), ' https://boats.example/ ');
  m.change(m.byLabel('Listing whose packs are sold there'), 's2');
  m.change(m.byLabel('Address where your program answers'), 'https://chat.boats.example');
  routes['POST /v1/me/placements'] = () => res(409, { error: { code: 'LISTING_HAS_SOVGUARD', message: 'This listing has SovGuard on.' } });
  await m.press('Add the website');
  assert.deepEqual(sent('POST /v1/me/placements'), [{ origin: 'https://boats.example', serviceId: 's2', chatOrigin: 'https://chat.boats.example' }]);
  assert.match(m.text(), /This listing has SovGuard on\./);
  assert.equal(m.byLabel('Address of the website').props.value, ' https://boats.example/ ', 'what was typed stays');
  routes['POST /v1/me/placements'] = () => res(201, { data: placement({ id: 'p2' }) });
  await m.press('Add the website');
  assert.equal(sent('GET /v1/me/placements').length, 2);
  assert.equal(m.byLabel('Address of the website').props.value, '');
});

test('an address with more than its name is told before it is sent', async () => {
  const m = await show();
  for (const wrong of ['', 'http://boats.example', 'https://boats.example/shop', 'boats.example']) {
    m.change(m.byLabel('Address of the website'), wrong);
    await m.press('Add the website');
    assert.match(m.text(), /starts with https:\/\/ and has nothing after the name/, wrong);
  }
  assert.deepEqual(sent('POST /v1/me/placements'), []);
});

test('the orders: what was sold, for how much and where', async () => {
  routes['GET /v1/me/orders'] = () => res(200, { data: [order(), order({ code: 'OPEN22', state: 'open', placementId: 'gone', startedAt: null, paidAt: null })], nextCursor: 'c1' });
  const m = await show();
  assert.match(m.text(), /K7M2QX.*Small.*100 answers.*30 days.*5 VRSCTEST.*Runs until .*at https:\/\/shop\.example/);
  assert.match(m.text(), /OPEN22.*Waits for the payment until/);
  await m.press('Show more orders');
  assert.match(sent('GET /v1/me/orders').at(-1), /cursor=c1/);
  await m.press('To send back');
  assert.match(sent('GET /v1/me/orders').at(-1), /state=refund_owed/);
});

test('what has to go back: how much, where to and until when, from the seller and from Junction41', async () => {
  const back = (over) => ({ from: 'seller', amount: '4.50000000', to: 'RBuyer', dueAt: '2027-01-05T10:00:00.000Z', txid: null, paidTxid: 'aa', ...over });
  routes['GET /v1/me/orders'] = () => res(200, { data: [order({ state: 'refund_owed', goesBack: [back(), back({ to: null, amount: '0.10000000' }), back({ from: 'platform', amount: '0.50000000' }), back({ amount: '0.20000000', txid: 'bb' })] })], nextCursor: null });
  const m = await show();
  assert.match(m.text(), /You send back 4\.5 VRSCTEST to RBuyer until/);
  assert.match(m.text(), /You send back 0\.1 VRSCTEST\. The buyer hasn’t said yet where to/);
  assert.match(m.text(), /Junction41 sends back 0\.5 VRSCTEST/);
  assert.match(m.text(), /You sent back 0\.2 VRSCTEST/);
  assert.match(m.text(), /refunds list/, 'how the seller does it');
});

test('a buyer who says that nothing answers stands on top of the order, with the day by which it has to', async () => {
  routes['GET /v1/me/orders'] = () => res(200, { data: [order({ claimedAt: '2027-01-04T10:00:00.000Z', claimDueAt: '2027-01-07T10:00:00.000Z' }), order({ code: 'DONE22', claimedAt: '2027-01-04T10:00:00.000Z', used: { used: 40, state: 'running', at: '2027-01-05T10:00:00.000Z', text: 't', signature: 's' } })], nextCursor: null });
  const m = await show();
  assert.match(m.text(), /The buyer says that it doesn’t answer.*until .*2027.*warning/);
  assert.equal(m.text().match(/says that it doesn’t answer/g).length, 1, 'answered with a note: over');
  assert.match(m.text(), /DONE22.*40 of 100 used/);
});

test('a part that can\'t be read says so and leaves the other', async () => {
  routes['GET /v1/me/placements'] = () => res(500, { error: { code: 'INTERNAL' } });
  const m = await show();
  assert.match(m.text(), /Junction41 didn’t answer.*K7M2QX/);
});
