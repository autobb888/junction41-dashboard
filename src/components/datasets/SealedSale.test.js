// Buying data or a skill from its window, with the worker as it is: the price that is asked sealed, the one scan of the order, and what lies where meanwhile.
// The form and its question: DatasetHire.test.js.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { dataSeller } from '../../test-utils/dataSeller.js';
import { fakeStorage } from '../../test-utils/fakeStorage.js';
import { hireServer, tinyLocks } from '../../test-utils/hireServer.js';
import { hireTab, verusLib } from '../../test-utils/hireTab.js';
import { holds } from '../../test-utils/holds.js';
import { installFakeTimers, loadForMount } from '../../test-utils/mountHooks.js';
import { idOf, signLink, wallet } from '../../test-utils/phone.js';
import { tinyIdb } from '../../test-utils/tinyIdb.js';
import { datasetListing } from '../../utils/listing.js';

const PERSON = idOf('a buyer');
const SOURCE = `
  import { createElement } from 'react';
  import AlarmProvider from './components/Alarms';
  import DatasetHire from './components/datasets/DatasetHire';
  export default function Page(props) { return createElement(AlarmProvider, null, createElement(DatasetHire, props)); }`;
const nothing = 'export default function Stub() { return null; }';
const STUBS = {
  'context/AuthContext': 'export const useAuth = () => globalThis.__auth;',
  'hires/hireWorker.js': 'export const askHires = (...a) => globalThis.__ask(...a); export const hireProblem = () => globalThis.__lacks ?? null;',
  '../Toast': 'export const useToast = () => (words) => globalThis.__toasts.push(words);',
  '../AuthenticityCard': nothing, 'react-qr-code': nothing,
  'react-router-dom': "import { createElement } from 'react'; export function Link(p) { return createElement('a', { href: p.to }, p.children); }",
};
const mountPage = await loadForMount(null, { source: SOURCE, stubs: STUBS });

let server, seller, idb, locks, clock, mounted, looks, bought, closed;
const realFetch = globalThis.fetch;
beforeEach(async () => {
  clock = installFakeTimers(Date.parse('2026-12-31T12:00:00Z'));
  await sells();
  globalThis.fetch = (...a) => server.fetch(...a);
  [idb, locks, mounted, looks, bought, closed] = [tinyIdb(), tinyLocks(), [], new Set(), [], 0];
  globalThis.sessionStorage = fakeStorage();
  globalThis.window = { crypto: globalThis.crypto, location: { pathname: '/data' }, history: { state: { key: 'k1' } } };
  globalThis.document = { visibilityState: 'visible', body: { style: {} }, addEventListener: (name, fn) => name === 'visibilitychange' && looks.add(fn), removeEventListener: (_, fn) => looks.delete(fn) };
  globalThis.__auth = { user: { verusId: PERSON, identityName: 'mia' }, refreshUser() {}, requireAuth() {} };
  globalThis.__toasts = [];
});
afterEach(() => {
  mounted.forEach((m) => m.mounted && m.unmount());
  clock.restore();
  globalThis.fetch = realFetch;
  for (const name of ['document', 'window', 'sessionStorage', '__auth', '__ask', '__toasts', '__lacks']) delete globalThis[name];
});
async function sells(more) {
  seller = await dataSeller('a seller', { now: () => Math.floor(Date.now() / 1000), ...more });
  server = hireServer({ person: PERSON, now: () => Date.now(), listings: { svc1: seller } });
}
const settle = async () => { for (let i = 0; i < 80; i++) await new Promise((r) => { setTimeout(r, 0); }); };
const later = async (ms) => { clock.advance(ms); await settle(); };

const isKept = async () => { await new Promise((r) => { setTimeout(r, 500); }); await settle(); }; // it is kept a moment after the last key

const CHECK = 'Check the price';
const FIND = 'Text to find in the rows (optional)';
/** The window in a tab: what is loaded again has a worker of its own. */
async function open(id = 'movies', props = {}, options) {
  const { ask } = await hireTab({ idb, locks, now: () => Date.now() });
  globalThis.__ask = ask;
  const given = { service: datasetListing(seller.page(id)), datasets: [], onClose: () => { closed += 1; }, onSuccess: (job) => bought.push(job), ...props };
  const m = mountPage(given, options);
  mounted.push(m);
  await settle();
  m.again = async () => { m.rerender(given); await settle(); };
  m.says = () => m.text().replace(/\s+/g, ' ').replace(/ (?=[:,.])/g, '');
  m.offers = (text) => { try { return Boolean(m.button(text)); } catch { return false; } };
  m.has = (label) => { try { return Boolean(m.byLabel(label)); } catch { return false; } };
  m.link = () => m.hosts().find((n) => n.type === 'a' && /Open in Verus Mobile/.test(m.textOf(n)))?.props.href;
  m.press = async (name) => { m.click(m.button(name)); await settle(); };
  m.find_ = async (text) => { m.change(m.byLabel(FIND), text); await settle(); };
  m.problems = () => m.hosts().filter((n) => n.props.role === 'alert').map((n) => m.textOf(n).replace(/\s+/g, ' ').trim()).join(' | ');
  return m;
}
async function scanKey(m) {
  await m.press('Get your key');
  const [requestId, request] = [...server.requests].at(-1);
  server.answer(requestId, wallet(await verusLib(), 'the wallet').answer({ ...request, requestId }));
  await later(3000);
}
/** Up to the order: the price is there, and so is the key. */
async function withPrice(id, props) {
  const m = await open(id, props);
  if (id === 'movies' || !id) await m.find_('Film 1');
  await m.press(CHECK);
  await scanKey(m);
  return m;
}
async function asked(id, props) {
  const m = await withPrice(id, props);
  await m.press('Order');
  assert.match(m.link(), /^verus:\/\/1\//);
  return m;
}
const orders = () => server.asked.filter((a) => /sealed-consent\/challenge$/.test(a.path)).length;

test('some rows, from the price to the hire: the price first, then the key, then one scan; and the seller alone learns what is bought', async () => {
  const m = await open();
  await m.find_('Film 1');
  await m.press(CHECK);
  assert.match(m.says(), /11 rows, 328 B: 0\.011 VRSCTEST, plus 0\.0005+ fee Total: 0\.0115+ VRSCTEST/);
  assert.match(m.says(), /You pay once the seller has your data ready: first the fee, then the seller\. Once that is confirmed, you open the data here\. No other scan is needed for that\./);
  assert.match(m.says(), /What the seller promises/);
  assert.equal(m.offers('Order'), false, 'there is nothing to lock it with yet');
  await scanKey(m);
  await m.press('Order');
  assert.match(m.says(), /Beside the text to sign, your phone shows this: You buy data or a skill from: a seller\.VRSCTEST@ /);
  assert.match(m.says(), /It can't show what you buy, because that is locked\. This is what you order: About movies Dataset: movies Edition: 3 Rows: 11 Size: \d+ bytes Price: 0\.001 per row Question: film 1/);
  assert.equal(m.offers(CHECK) || m.offers('Order') || m.has(FIND), false, 'nothing can be changed while the phone has it');
  await server.phoneSigns('a buyer');
  await later(3000);
  assert.deepEqual([bought, closed, orders()], [[{ id: 'job-1' }], 1, 1]);
  assert.deepEqual(globalThis.__toasts, ['Your order is sent. You pay once your data is ready.']);
  const terms = await seller.sells(server.hires.get('job-1'));
  assert.deepEqual([terms.dataset, terms.rows, terms.q], ['movies', 11, 'film 1']);
  const sent = server.asked.map(({ path, body }) => [path, body]);
  assert.ok(!holds(sent, 'movies') && !holds(sent, 'film 1'), 'no request names it');
  assert.deepEqual(Object.keys(globalThis.sessionStorage).filter((name) => /\/(hire|draft)$/.test(name)), [], 'and nothing of it is left in the tab');
});

test('a skill is bought in the same window, and every word says that it is one', async () => {
  const m = await asked('tidy-notes');
  assert.match(m.says(), /Buy a skill/);
  assert.match(m.says(), /This is what you order: About tidy-notes Skill: tidy-notes Edition: 3 Buy: this edition Price: 2\.5/);
  assert.match(m.says(), /From that it can nearly always tell which skill it was\. It also sees which skills you look at here\./);
  assert.doesNotMatch(m.says().replace(/You buy data or a skill from/, ''), /\bdata(set)?\b/i);
  await server.phoneSigns('a buyer');
  await later(3000);
  assert.deepEqual(globalThis.__toasts, ['Your order is sent. You pay once your skill is ready.']);
});

test('what the page of before could do is gone: no command, no readable order, no second key', async () => {
  const m = await withPrice('guide');
  assert.doesNotMatch(m.says(), /command|j41-dispatcher|Sign Your|1\. Get|2\. Approve/);
  await m.press('Order');
  assert.ok(server.asked.every((a) => !/\/v1\/(jobs\/consent|sales|datasets\/\w+\/[\w-]+\/price)/.test(a.path)), JSON.stringify(server.asked.map((a) => a.path)));
});

test('the page that was dropped while the wallet was in front goes on with the same order and says what it is; the question is there too', async () => {
  const m = await asked();
  const link = m.link();
  m.unmount();
  const again = await open();
  assert.equal(again.link(), link);
  assert.match(again.says(), /This is what you order: About movies Dataset: movies .* Question: film 1/);
  assert.equal(orders(), 1);
  await again.press('Change it');
  assert.equal(again.byLabel(FIND).props.value, 'Film 1');
  await again.press(CHECK);
  assert.ok(again.offers('Order'));
});

test('an order of another dataset of the same seller is not this one: this window is empty', async () => {
  const m = await asked('guide');
  m.unmount();
  const other = await open();
  assert.equal(other.link(), undefined);
  assert.ok(other.offers(CHECK));
  other.unmount();
  assert.match((await open('guide')).link(), /^verus:/);
});

test('a question comes back after a reload, for its own dataset, and lies nowhere as it is', async () => {
  const datasets = [seller.page('movies'), { ...seller.page('movies'), datasetId: 'plays', title: 'Plays' }];
  const m = await open('movies', { datasets });
  await m.find_('marmalade');
  m.change(m.byLabel('Dataset'), 'plays');
  assert.equal(m.byLabel(FIND).props.value, '');
  await m.find_('quince');
  await isKept();
  assert.ok(!holds(Object.entries({ ...globalThis.sessionStorage }), 'marmalade') && !holds(Object.entries({ ...globalThis.sessionStorage }), 'quince'));
  m.unmount();
  const again = await open('movies', { datasets });
  assert.equal(again.byLabel(FIND).props.value, 'marmalade');
  again.change(again.byLabel('Dataset'), 'plays');
  assert.equal(again.byLabel(FIND).props.value, 'quince');
  await again.find_('');
  again.change(again.byLabel('Dataset'), 'movies');
  await again.find_('');
  await isKept();
  assert.deepEqual(Object.keys(globalThis.sessionStorage).filter((name) => /\/draft$/.test(name)), [], 'a question that is taken back keeps nothing');
});

test('what is typed while the question of before is on its way back stays', async () => {
  const m = await open();
  await m.find_('marmalade');
  await isKept();
  m.unmount();
  const { ask } = await hireTab({ idb, locks, now: () => Date.now() });
  let back;
  globalThis.__ask = (type, ...more) => (type === 'unlock' ? new Promise((r) => { back = async () => r(await ask(type, ...more)); }) : ask(type, ...more));
  const last = mountPage({ service: datasetListing(seller.page('movies')), datasets: [], onClose() {}, onSuccess() {} });
  mounted.push(last);
  await settle();
  last.change(last.byLabel(FIND), 'quince');
  await back();
  await settle();
  assert.equal(last.byLabel(FIND).props.value, 'quince');
});

test('somebody looks without being signed in: what they asked goes along when they sign in, and to nobody else after them', async () => {
  const { user } = globalThis.__auth;
  globalThis.__auth = { ...globalThis.__auth, user: null };
  const m = await open();
  assert.match(m.says(), /Sign in to see the price\./);
  await m.find_('marmalade');
  assert.equal(server.asked.filter((a) => /question/.test(a.path)).length, 0);
  globalThis.__auth = { ...globalThis.__auth, user };
  await m.again();
  assert.equal(m.byLabel(FIND).props.value, 'marmalade');
  await isKept();
  assert.ok(Object.keys(globalThis.sessionStorage).some((name) => name.endsWith(`${PERSON}/draft`)), 'and it is kept for them');
  globalThis.__auth = { ...globalThis.__auth, user: null };
  await m.again();
  assert.equal(m.byLabel(FIND).props.value, '', 'signed out: their question is not on the screen for the next one');
  globalThis.__auth = { ...globalThis.__auth, user: { verusId: idOf('somebody else'), identityName: 'tom' } };
  await m.again();
  assert.equal(m.byLabel(FIND).props.value, '');
});

test('while the phone has the order, Escape and a press beside the window do nothing; × takes it back where one sees it, and the next one closes', async () => {
  const m = await asked('guide');
  const backdrop = m.hosts()[0];
  m.act(() => backdrop.props.onMouseDown({ target: backdrop.props, currentTarget: backdrop.props }));
  m.act(() => backdrop.props.onClick({ target: backdrop.props, currentTarget: backdrop.props }));
  await settle();
  assert.ok(m.link());
  assert.equal(closed, 0);
  m.click(m.byLabel('Close'));
  await settle();
  assert.equal(m.link(), undefined);
  assert.match(m.says(), /The request to your phone is taken back, so nothing was ordered\. Your question is still here\./);
  assert.equal(closed, 0);
  m.click(m.byLabel('Close'));
  assert.equal(closed, 1);
  await server.phoneSigns('a buyer').catch(() => {});
  await later(5000);
  assert.deepEqual([bought, server.hires.size], [[], 0]);
});

test('the focus never leaves the window: from "Order" to the request, and back to the price once it is taken back', async () => {
  const doc = globalThis.document;
  const opener = { focus() { doc.activeElement = opener; } };
  opener.focus();
  const m = await open('guide', {}, { focus: true });
  await m.press(CHECK);
  await scanKey(m);
  m.focusOn(m.button('Order'));
  await m.press('Order');
  assert.equal(m.focused()?.props['aria-label'], 'Approve it on your phone');
  m.focusOn(m.button('Change it'));
  await m.press('Change it');
  assert.match(m.textOf(m.focused()), /^The file, 10 B *: *2\.5 VRSCTEST/);
});

test('nobody approved it in time: nothing is ordered, that is said, and it can be ordered again at the same price', async () => {
  const m = await asked('guide');
  await later(31 * 60_000);
  assert.match(m.problems(), /This request ran out before it was finished, so nothing came of it and nothing was paid.* Your question is still here\./);
  await m.press('Order again');
  assert.ok(m.link());
  assert.equal(orders(), 2);
});

test('the seller has a new edition by the time of the order: nothing goes to the phone, the window shows it, and the price is asked anew', async () => {
  const m = await withPrice();
  seller.catalog.movies = { edition: { ...seller.page('movies').edition, number: 4, date: '2026-12-31' } };
  await m.press('Order');
  assert.equal(orders(), 0);
  assert.match(m.problems(), /This is Edition 4 \(Dec 31, 2026\) now\./);
  assert.equal(m.byLabel(FIND).props.value, 'Film 1', 'the question stays');
  assert.equal(m.offers('Order'), false);
  await m.press(CHECK);
  await m.press('Order');
  assert.match(m.says(), /This is what you order: About movies Dataset: movies Edition: 4 /);
});

test('the price in the catalog changed by the time of the order: the same', async () => {
  const m = await withPrice('guide');
  seller.catalog.guide = { wholePrice: { currency: 'VRSCTEST', amount: '3' } };
  await m.press('Order');
  assert.equal(orders(), 0);
  assert.match(m.problems(), /Everything costs 3 VRSCTEST now, not 2\.5 VRSCTEST\./);
  await m.press(CHECK);
  assert.match(m.says(), /: 3 VRSCTEST, plus 0\.15 fee/);
  await m.press('Order');
  assert.equal(orders(), 1);
});

test('not for sale any more by the time of the order: that is said, and the price and the button to order go with it', async () => {
  const m = await withPrice('guide');
  seller.catalog.guide = { catalogState: 'pending' };
  await m.press('Order');
  assert.match(m.problems(), /The seller doesn't sell this now, or Junction41 is still checking what they changed\. Nothing was ordered\./);
  assert.deepEqual([orders(), m.offers('Order'), m.offers(CHECK)], [0, false, true]);
  assert.doesNotMatch(m.says(), /plus 0\.125 fee/);
});

test('no row fits, the seller is away, or asked too often: said in words, and nothing is ordered', async () => {
  for (const [door, code, words] of [
    [null, 'DATASET_NO_ROWS', /No row fits your question\. Change it, and ask again\./],
    [() => ({ status: 502, body: { error: { code: 'SELLER_UNREACHABLE' } } }), null, /The seller's computer doesn't answer\. Try again later\./],
    [() => ({ status: 429, body: { error: { code: 'TOO_MANY_QUESTIONS' } } }), null, /You asked this seller for many prices in a short time\. Wait a few minutes and try again\./],
  ]) {
    [seller.door, seller.saysCode] = [door, code];
    const m = await open();
    await m.press(CHECK);
    assert.match(m.problems(), words);
    assert.ok(m.offers(CHECK));
    m.unmount();
  }
});

test('an order that Junction41 refuses: a buyer with too many open ones is told what to do, and the price stays', async () => {
  const m = await withPrice('guide');
  const { fetch } = globalThis;
  globalThis.fetch = (url, init) => (/sealed-consent\/challenge$/.test(url) ? Promise.resolve(new Response(JSON.stringify({ error: { code: 'TOO_MANY_UNPAID_SALES', message: 'x' } }), { status: 409 })) : fetch(url, init));
  await m.press('Order');
  assert.match(m.problems(), /You have too many orders that aren't paid or not confirmed yet\. Nothing was ordered\. Pay one of them or cancel it, then order again\. Go to your open jobs/);
  assert.ok(m.offers('Order'));
  globalThis.fetch = fetch;
  await m.press('Order');
  assert.doesNotMatch(m.problems(), /too many orders/);
  assert.ok(m.link());
});

test('the seller has a new key by the time of the order: nothing was ordered, the question and its price stay, and the next press orders for the new key', async () => {
  const m = await withPrice('movies');
  const changed = () => ({ status: 409, body: { error: { code: 'SELLER_KEY_CHANGED' } } });
  server.change['POST /v1/jobs/sealed-consent/challenge'] = changed;
  await m.press('Order');
  assert.match(m.problems(), /^The seller has a new key since this page was opened, so nothing was ordered and nothing was paid\. Order again\.$/);
  assert.match(m.says(), /11 rows, 328 B: 0\.011 VRSCTEST/);
  server.change = { 'POST /v1/jobs/sealed-consent/confirm': changed };
  await m.press('Order again');
  await seller.newKey();
  await server.phoneSigns('a buyer');
  await later(3000);
  assert.match(m.problems(), /Order again\. It takes one more signature on your phone: what you signed was locked for the old key\.$/);
  assert.equal(m.byLabel(FIND).props.value, 'Film 1');
  server.change = {};
  await m.press('Order again');
  await server.phoneSigns('a buyer');
  await later(3000);
  const terms = await seller.sells(server.hires.get(bought[0].id));
  assert.deepEqual([terms.dataset, terms.rows], ['movies', 11]);
});

test('whoever\'s account asks for SovGuard is told so at the top, for data and for a skill, and there is no form under it', async () => {
  server.accounts[PERSON] = { sovguard: 'junction41' };
  for (const id of ['movies', 'tidy-notes']) {
    const m = await open(id);
    assert.match(m.problems(), /with this you can't buy anything here for now\. Change what your account says to order this\. What your account says/);
    assert.ok(m.says().indexOf('Your account asks') < m.says().indexOf(seller.page(id).title), 'at the top');
    assert.ok(!m.offers(CHECK) && !m.has(FIND) && !m.offers('Get your key'), 'and no form under it');
    assert.doesNotMatch(m.says(), /Who can read/);
    assert.equal(server.asked.filter((a) => /question/.test(a.path)).length, 0);
    assert.ok(m.find((n) => n.type === 'a' && n.props.href === '/my-brand'));
    server.accounts[PERSON] = { sovguard: 'none' };
    await m.press('Look again');
    assert.equal(m.problems(), '');
    assert.ok(m.offers(CHECK));
    m.unmount();
    server.accounts[PERSON] = { sovguard: 'junction41' };
  }
});

test('the account says so only after the price is there: the order doesn\'t go, and what was asked is there again once it says something else', async () => {
  const m = await withPrice();
  server.accounts[PERSON] = { sovguard: 'junction41' };
  await m.press('Order');
  assert.match(m.problems(), /^Your account asks for Junction41's SovGuard/);
  assert.ok(!m.offers('Order') && !m.offers(CHECK) && !m.has(FIND));
  server.accounts[PERSON] = { sovguard: 'none' };
  await m.press('Look again');
  assert.equal(m.byLabel(FIND).props.value, 'Film 1');
  assert.ok(m.offers(CHECK));
});

test('Junction41 doesn\'t say what the account says: the form is there, and the order asks once more and doesn\'t go without an answer', async () => {
  server.change[`GET /v1/accounts/${PERSON}`] = () => ({ status: 503, body: { error: { code: 'BUSY', message: 'later' } } });
  const m = await open();
  assert.ok(m.offers(CHECK));
  await m.press(CHECK);
  assert.notEqual(m.problems(), '');
  assert.equal(server.asked.filter((a) => /question/.test(a.path)).length, 0);
});

test('a seller whose program doesn\'t take data sealed yet: said with what to do, and no other way is offered', async () => {
  await sells({ listing: 'agent' });
  const m = await open('guide');
  await m.press(CHECK);
  assert.match(m.problems(), /program|listing/);
  assert.equal(m.offers('Order'), false);
  assert.doesNotMatch(m.says(), /command|Sign Your Request/);
});

test('a browser that can\'t lock anything says so in place of the form', async () => {
  globalThis.__lacks = 'no-locks';
  const m = await open();
  assert.match(m.says(), /This browser is too old to lock what you write\. Use a newer browser\./);
  assert.equal(m.offers(CHECK), false);
});

test('another request than the one that was asked for: no code to scan, and an alarm that stays', async () => {
  const m = await withPrice('guide');
  server.change['POST /v1/jobs/sealed-consent/challenge'] = (body) => ({ body: { data: { challengeId: idOf('x'), deeplink: signLink({ requestId: idOf('x'), person: PERSON, texts: [body.line.replace('Amt:2.5', 'Amt:9.5')] }), about: { sellerName: null, buyerName: null, runBy: null, warning: null } } } });
  await m.press('Order');
  assert.equal(m.link(), undefined);
  assert.match(m.says(), /Junction41 sent another request than this browser asked for, so it isn't shown\./);
});

test('while Junction41 doesn\'t answer, the code stays and the page says why nothing happens', async () => {
  const m = await asked('guide');
  const { fetch } = globalThis;
  globalThis.fetch = async (url, init) => { if (/sealed-consent/.test(url)) throw new TypeError('offline'); return fetch(url, init); };
  await later(3000);
  assert.ok(m.link());
  assert.match(m.says(), /can't be reached|not reach|doesn't answer|connection/i);
  globalThis.fetch = fetch;
  await server.phoneSigns('a buyer');
  await later(3000);
  assert.deepEqual(bought, [{ id: 'job-1' }]);
});

test('the window that was open when the page was dropped is known to the page; one that somebody closed isn\'t', async () => {
  const kept = () => Object.keys(globalThis.sessionStorage).filter((name) => name.endsWith('/hire'));
  const m = await open('guide');
  assert.equal(kept().length, 1);
  m.click(m.byLabel('Close'));
  assert.deepEqual([kept(), closed], [[], 1]);
});
