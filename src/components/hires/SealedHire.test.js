import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { hireSeller, sellerKit } from '../../test-utils/hireSeller.js';
import { hireServer, tinyLocks } from '../../test-utils/hireServer.js';
import { hireTab, verusLib } from '../../test-utils/hireTab.js';
import { fakeStorage } from '../../test-utils/fakeStorage.js';
import { loadModule } from '../../test-utils/loadModule.js';
import { installFakeTimers, loadForMount } from '../../test-utils/mountHooks.js';
import { idOf, signLink, wallet } from '../../test-utils/phone.js';
import { compute, sealedNow } from '../../test-utils/realAnswers/index.js';
import { tinyIdb } from '../../test-utils/tinyIdb.js';

const PERSON = idOf('a buyer');
const WORDS = 'Translate the marmalade contract into Portuguese.';
const SOURCE = `
  import { createElement } from 'react';
  import AlarmProvider from './components/Alarms';
  import SealedHire from './components/hires/SealedHire';
  export default function Page(props) { return createElement(AlarmProvider, null, createElement(SealedHire, props)); }`;
const nothing = 'export default function Stub() { return null; }';
const STUBS = {
  'context/AuthContext': 'export const useAuth = () => globalThis.__auth;',
  'hires/hireWorker.js': 'export const askHires = (...a) => globalThis.__ask(...a); export const hireProblem = () => null;',
  '../Toast': 'export const useToast = () => (words) => globalThis.__toasts.push(words);',
  '../AuthenticityCard': nothing, 'react-qr-code': nothing,
};

let server, seller, idb, locks, clock, mounted, looks, hired, closed, isAhead; // `isAhead`: by how many ms the clock of this device is
const realFetch = globalThis.fetch;
beforeEach(async () => {
  clock = installFakeTimers(Date.parse('2026-12-28T12:00:00Z'));
  const seconds = () => Math.floor(Date.now() / 1000);
  seller = await hireSeller('a seller', { now: seconds });
  server = hireServer({ person: PERSON, now: () => Date.now(), listings: { svc1: seller, svc2: seller } });
  globalThis.fetch = (...a) => server.fetch(...a);
  [idb, locks, mounted, looks, hired, closed, isAhead] = [tinyIdb(), tinyLocks(), [], new Set(), [], 0, 0];
  globalThis.sessionStorage = fakeStorage();
  globalThis.window = { crypto: globalThis.crypto, location: { pathname: '/sovagents/x' }, history: { state: { key: 'k1' } } };
  globalThis.document = { visibilityState: 'visible', body: { style: {} }, addEventListener: (name, fn) => name === 'visibilitychange' && looks.add(fn), removeEventListener: (_, fn) => looks.delete(fn) };
  globalThis.__auth = { user: { verusId: PERSON, identityName: 'mia' }, refreshUser() {} };
  globalThis.__toasts = [];
});
afterEach(() => {
  mounted.forEach((m) => m.mounted && m.unmount());
  clock.restore();
  globalThis.fetch = realFetch;
  for (const name of ['document', 'window', 'sessionStorage', '__auth', '__ask', '__toasts']) delete globalThis[name];
});
const settle = async () => { for (let i = 0; i < 80; i++) await new Promise((r) => { setTimeout(r, 0); }); };
const later = async (ms) => { clock.advance(ms); await settle(); };

const service = () => ({ id: 'svc1', verusId: seller.id, agentName: 'a seller', name: 'Translation', description: 'One page', serviceType: 'agent', price: 3.5, currency: 'VRSCTEST', acceptedCurrencies: [{ currency: 'VRSCTEST', price: 3.5 }], sovguard: false });
/** The hire window in a tab: what is loaded again has a worker of its own. */
async function open(props = {}, page = { source: SOURCE, stubs: STUBS }) {
  const { ask } = await hireTab({ idb, locks, now: () => Date.now() + isAhead });
  globalThis.__ask = ask;
  const given = { service: service(), agent: { name: 'a seller', id: seller.id }, onClose: () => { closed += 1; }, onSuccess: (job) => hired.push(job), ...props };
  const m = (await loadForMount(null, page))(given);
  m.again = async () => { m.rerender(given); await settle(); };
  mounted.push(m);
  await settle();
  m.field = () => m.find((n) => n.type === 'textarea');
  m.link = () => m.hosts().find((n) => n.type === 'a' && /Open in Verus Mobile/.test(m.textOf(n)))?.props.href;
  m.type = async (text) => { m.change(m.field(), text); await settle(); };
  m.press = async (name) => { m.click(m.button(name)); await settle(); };
  m.offers = (name) => { try { return Boolean(m.button(name)); } catch { return false; } };
  m.order = async () => { m.act(() => m.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} })); await settle(); };
  return m;
}
async function scanKey(m) {
  await m.press('Get your key');
  const [requestId, request] = [...server.requests].at(-1);
  server.answer(requestId, wallet(await verusLib(), 'the wallet').answer({ ...request, requestId }));
  await later(3000);
}
async function withKey(props) {
  const m = await open(props);
  await scanKey(m);
  return m;
}

test('from the first look to the hire: price first, then the key, then the words, then the phone', async () => {
  const m = await open();
  assert.match(m.text(), /To the sovagent 3\.5 VRSCTEST Junction41's fee 0\.175 VRSCTEST Together 3\.675 VRSCTEST/);
  assert.match(m.text(), /Junction41 doesn't get what you write here.*Your browser locks it for the seller\. The page that does this, and the seller's key, come from Junction41: here you trust that we don't change them\. With a dispatcher of your own you don't have to\./s);
  assert.equal(m.field(), undefined, 'no word before there is something to lock it with');
  await scanKey(m);
  await m.type(WORDS);
  await m.order();
  assert.ok(m.text().replace(/\s+/g, ' ').includes(`Beside the text to sign, your phone shows this: You hire: a seller.VRSCTEST@ (${seller.id.slice(0, 10)}…) Listing: Translation Price: 3.5 VRSCTEST, plus 0.175 VRSCTEST fee`), m.text());
  assert.match(m.text(), /You sign as: a buyer\.VRSCTEST@ \(\w{10}…\) ?If one of these lines is another one on your phone, don't approve it\./);
  assert.match(m.text(), /It can't show your words, because they are locked\. This is what you order: ?Translate the marmalade contract into Portuguese\./);
  assert.match(m.link(), /^verus:\/\/1\//);
  assert.equal(server.hires.size, 0);
  await server.phoneSigns('a buyer');
  await later(3000);
  assert.deepEqual([hired, closed], [[{ id: 'job-1' }], 1]);
  assert.ok(!Object.keys(globalThis.sessionStorage).some((name) => name.endsWith('/work')));
  assert.deepEqual(globalThis.__toasts, ["Your order is sent. Don't pay yet: the seller's program looks at it first."]);
  assert.equal(await seller.takes(server.hires.get('job-1')), WORDS);
  // What DataInOrders says in words.
  assert.match([...server.orders.values()].at(-1).text, /\|Data:Retain:none,Train:no,3rdParty:no,DelAttest:yes\|/);
});

test('whoever\'s account asks for SovGuard is told before a word is written that this page can\'t give it, and where to change that', async () => {
  const page = { source: SOURCE, stubs: { ...STUBS, 'react-router-dom': "import { createElement } from 'react'; export function Link(p) { return createElement('a', { href: p.to }, p.children); }" } };
  server.accounts[PERSON] = { sovguard: 'junction41' };
  const m = await open({}, page);
  assert.match(m.text(), /Your account asks for Junction41's SovGuard on everything that comes in when you buy\. Every order is sealed, and Junction41's SovGuard can't look into sealed ones yet, so with this you can't buy anything here for now\. Change what your account says to order this\./);
  assert.ok(m.text().indexOf('Your account asks') < m.text().indexOf('One page'), 'at the top, and not under what the listing says');
  assert.ok(!m.offers('Get your key'), 'no key for what nobody can order');
  assert.doesNotMatch(m.text(), /Who can read|doesn't get what you write here|Hiring here needs/);
  assert.doesNotMatch(m.text(), /Order with a dispatcher|on this website, only/, 'a dispatcher refuses it too');
  assert.equal(m.find((n) => n.type === 'a' && n.props.href === '/my-brand') !== undefined, true);
  assert.equal(m.field(), undefined);
  server.accounts[PERSON] = { sovguard: 'none' };
  await m.press('Look again');
  assert.match(m.text(), /To the sovagent 3\.5 VRSCTEST/);
  assert.ok(m.offers('Get your key'));
});

test('the word that was written in this tab a moment ago stops the order, though Junction41 doesn\'t have it yet', async () => {
  const { keepWrittenWord } = await loadModule('utils/accounts.js');
  keepWrittenWord(PERSON, 'junction41');
  const m = await open({}, { source: SOURCE, stubs: { ...STUBS, 'react-router-dom': 'export function Link(p) { return p.children; }' } });
  assert.match(m.text(), /with this you can't buy anything here for now/);
  server.accounts[PERSON] = { sovguard: 'junction41' };
  await m.press('Look again');
  server.accounts[PERSON] = { sovguard: 'none' }; // changed from elsewhere, once Junction41 had it
  await m.press('Look again');
  assert.match(m.text(), /To the sovagent 3\.5 VRSCTEST/);
});

test('an account that says so while somebody writes: the form goes, and what they wrote is there again once it says something else', async () => {
  const page = { source: SOURCE, stubs: { ...STUBS, 'react-router-dom': "import { createElement } from 'react'; export function Link(p) { return createElement('a', { href: p.to }, p.children); }" } };
  const m = await open({}, page);
  await scanKey(m);
  await m.type(WORDS);
  server.accounts[PERSON] = { sovguard: 'unreadable' };
  await m.order();
  assert.match(m.text(), /What your account says about SovGuard can't be read, so nobody knows what you want, and nothing can be ordered with it\. Write the word again\. ?What your account says/);
  assert.equal(m.field(), undefined);
  assert.ok(!m.offers('Order'));
  server.accounts[PERSON] = { sovguard: 'none' };
  await m.press('Look again');
  assert.equal(m.field().props.value, WORDS);
});

test('the seller stands there with the whole name, never with what they call themselves; without one, with their address', async () => {
  const whole = await open({ service: { ...service(), agentName: 'alice', qualifiedName: 'alice.sovagent@' }, agent: { name: 'alice', id: seller.id } });
  assert.match(whole.text(), /One page by alice\.sovagent@/);
  const bare = await open();
  assert.match(bare.text(), new RegExp(`One page by ${seller.id.slice(0, 4)}\\.\\.\\.${seller.id.slice(-4)}`));
});

/** The seller rents a computer, as a real one offers it. */
async function rents(more) {
  seller = await hireSeller('a seller', { now: () => Math.floor(Date.now() / 1000), kind: 'computer', ...more });
  server.listings.svc1 = seller;
  return { ...sealedNow(compute), id: 'svc1', verusId: seller.id, qualifiedName: null };
}

test('a computer is rented in the same window: no word is needed, the key for it goes along by itself, and what its owner sees is said', async () => {
  const service = await rents();
  const m = await open({ service });
  const says = () => m.text().replace(/\s+/g, ' ');
  assert.match(says(), /Rent a computer ?Small box/);
  assert.match(says(), /You rent it for 1 hour\./);
  assert.match(says(), /The computer's owner can see everything you run and store on it\. Only bring code and data you would trust them with\./);
  assert.match(says(), /You get in with SSH, from a terminal or an SSH app\. The way in stands in the hire once the seller's program has started the computer\./);
  assert.match(says(), /To the seller 2 VRSCTEST Junction41's fee 0\.1 VRSCTEST Together 2\.1 VRSCTEST You pay once the seller has taken your order, before the computer starts\./);
  assert.match(says(), /Junction41 doesn't get what you write here.*The key for it comes out of your key too, and only that one opens the computer/);
  assert.doesNotMatch(says(), /Junction41 can read this hire|What do you want done|Deadline|Helpers|sovagent's work/);
  await scanKey(m);
  assert.match(says(), /A note to the seller, if you want to write one/);
  assert.equal(m.find((n) => n.props.type === 'date'), undefined, 'the time that it is rented for is the listing\'s');
  assert.equal(m.button('Order').props.disabled, false, 'also without a word');
  await m.order();
  assert.match(says(), new RegExp(`your phone shows this: You rent a computer from: a seller\\.VRSCTEST@ \\(${seller.id.slice(0, 10)}…\\) Listing: small-box Price: 2 VRSCTEST, plus 0\\.1 VRSCTEST fee`));
  assert.match(says(), /You wrote no note\. The key for the computer goes along with the order, locked\./);
  await m.press('Change it');
  await m.type(WORDS);
  await m.order();
  assert.match(says(), /It can't show your words, because they are locked\. This is what you order: ?Translate the marmalade contract/);
  await server.phoneSigns('a buyer');
  await later(3000);
  assert.deepEqual([hired, closed], [[{ id: 'job-1' }], 1]);
  const { note, ssh } = (await sellerKit()).readOrderText('computer', await seller.takes(server.hires.get('job-1')));
  assert.equal(note, WORDS);
  assert.match(ssh, /^ssh-ed25519 /);
  assert.ok(server.asked.every(({ method, path }) => method !== 'POST' || !/^\/v1\/jobs(\/consent|$)/.test(path)), 'and never as an order that Junction41 can read');
});

test('a computer whose seller has an older program, or a Junction41 that takes none sealed yet: said with what to do, and no other way is offered', async () => {
  const old = await open({ service: await rents({ reads: ['hire-1', 'steps-1'] }) });
  assert.match(old.text(), /This seller can't take an order for this at the moment\. Try again in a few minutes, or take another one\. If it stays so, they have to update the program that takes their hires first\./);
  assert.equal(old.field(), undefined);
  const m = await open({ service: await rents() });
  await scanKey(m);
  server.change['POST /v1/jobs/sealed-consent'] = () => ({ status: 400, body: { error: { code: 'SEALED_HIRE_NOT_FOR_KIND' } } });
  await m.order();
  assert.match(m.text(), /Junction41 can't take this sealed yet, and there is no other way to order it here\. Nothing was ordered\. Try again later\./);
});

test('before the key it says what one needs; and a SovGuard that is asked for and not there is said, and stops nothing', async () => {
  const real = seller.order;
  seller.order = () => real({ sovguardToSeller: 'j41' });
  const m = await open({ service: { ...service(), sovguard: true, sovguardThere: false } });
  assert.match(m.text(), /Hiring here needs Verus Mobile\. Without it, hire with a dispatcher ?\./);
  assert.match(m.text(), /The seller asks for SovGuard, but there is none at the moment, so nothing is checked\./);
  await scanKey(m);
  assert.doesNotMatch(m.text(), /Hiring here needs Verus Mobile/);
  await m.type(WORDS);
  await m.order();
  assert.match(m.link(), /^verus:\/\/1\//);
});

test('the page that was dropped while the wallet was in front goes on with the same order, and with its words', async () => {
  const first = await withKey();
  await first.type(WORDS);
  first.change(first.find((n) => n.props.type === 'date'), '2027-01-02');
  await first.order();
  const link = first.link();
  first.unmount();
  const m = await open();
  assert.equal(m.link(), link);
  assert.match(m.text(), /This is what you order: ?Translate the marmalade contract/);
  assert.match(m.text(), /Deadline: 2027-01-0[123] \d\d:59 UTC/);
  await server.phoneSigns('a buyer');
  for (const look of looks) look();
  await settle();
  assert.deepEqual(hired, [{ id: 'job-1' }]);
});

test('what is typed comes back after a reload, lies nowhere as it is, and is gone once it is ordered', async () => {
  const first = await withKey();
  await first.type(WORDS);
  await new Promise((r) => { setTimeout(r, 500); }); // it is kept a moment after the last key
  first.unmount();
  const lies = () => JSON.stringify(Object.entries(sessionStorage));
  assert.match(lies(), /svc1/);
  for (const at of [WORDS, 'marmalade', btoa(WORDS).slice(8, 30)]) assert.ok(!lies().includes(at), at);
  const m = await open();
  assert.equal(m.field().props.value, WORDS);
  assert.equal((await open({ service: { ...service(), id: 'svc2' } })).field().props.value, '', 'and in no other window');
  const again = await open();
  await again.order();
  await server.phoneSigns('a buyer');
  await later(3000);
  assert.equal(hired.length, 1);
  assert.equal((await open()).field().props.value, '');
});

test('nobody approved it in time: nothing is ordered, the words are there, and it can be ordered again', async () => {
  const m = await withKey();
  await m.type(WORDS);
  await m.order();
  await later(10 * 60_000);
  assert.match(m.text(), /This request ran out before it was finished, so nothing came of it and nothing was paid, even if you approved it on your phone\. Start again if you still want it\. Your words are still here\./);
  assert.equal(m.field().props.value, WORDS);
  assert.equal(m.link(), undefined);
  await m.order();
  assert.ok(m.link());
  assert.doesNotMatch(m.text(), /ran out/);
});

test('the seller has a new key by then: nothing was ordered, the words are there, and the next press orders for the new key; after a signature it says that it takes one more', async () => {
  const m = await withKey();
  await m.type(WORDS);
  const changed = () => ({ status: 409, body: { error: { code: 'SELLER_KEY_CHANGED' } } });
  server.change['POST /v1/jobs/sealed-consent/challenge'] = changed;
  await m.order();
  assert.match(m.text(), /The seller has a new key since this page was opened, so nothing was ordered and nothing was paid\. Order again\./);
  assert.doesNotMatch(m.text(), /one more signature|Check the price/);
  assert.deepEqual([m.field().props.value, m.offers('Order again')], [WORDS, true]);

  server.change = { 'POST /v1/jobs/sealed-consent/confirm': changed };
  await m.order();
  assert.doesNotMatch(m.text(), /new key since/);
  await seller.newKey();
  await server.phoneSigns('a buyer');
  await later(3000);
  assert.match(m.text(), /nothing was paid\. Order again\. It takes one more signature on your phone: what you signed was locked for the old key\./);
  assert.deepEqual([m.field().props.value, m.offers('Order again'), m.link(), hired], [WORDS, true, undefined, []]);

  server.change = {};
  await m.order();
  await server.phoneSigns('a buyer');
  await later(3000);
  assert.equal(hired.length, 1);
  assert.equal(await seller.takes(server.hires.get(hired[0].id)), WORDS);
});

test('why the request is not there any more stands at the top of the window: what loads below it can\'t push it out of view', async () => {
  const m = await withKey();
  const isFirst = (words) => { const text = m.text(); assert.ok(text.indexOf(words) > 0 && text.indexOf(words) < text.indexOf('Session length'), text.slice(0, 400)); };
  await m.type(WORDS);
  await m.order();
  m.click(m.byLabel('Close'));
  await later(0);
  isFirst('The request to your phone is taken back');
  await m.order();
  await later(10 * 60_000);
  isFirst('This request ran out before it was finished');
});

test('a request that is not there any more: the page does not say that nothing was ordered', async () => {
  const m = await withKey();
  await m.type(WORDS);
  await m.order();
  server.change['GET /v1/jobs/sealed-consent/status'] = () => ({ status: 404, body: { error: { code: 'CHALLENGE_NOT_FOUND' } } });
  await later(3000);
  assert.match(m.text(), /this page can't say what came of it\. Look at your jobs first\. Start again if it isn't there\. Your words are still here\./);
  assert.doesNotMatch(m.text(), /nothing (came|was)/i);
});

test('"Change it" brings the words back, and what the phone does afterwards orders nothing', async () => {
  const m = await withKey();
  await m.type(WORDS);
  await m.order();
  await m.press('Change it');
  assert.equal(m.field().props.value, WORDS);
  assert.match(m.text(), /The request to your phone is taken back, so nothing was ordered\. Your words are still here\./);
  await server.phoneSigns('a buyer');
  await later(10_000);
  assert.deepEqual([server.hires.size, hired], [0, []]);
});

test('the phone was faster than "Change it": the hire is there, and the page says so, also if the window is closed already', async () => {
  for (const isClosed of [false, true]) {
    let pressed = 0;
    const m = isClosed ? await open() : await withKey();
    await m.type(WORDS);
    await m.order();
    await server.phoneSigns('a buyer');
    server.change['POST /v1/jobs/sealed-consent/confirm'] = async () => { // the order is on its way to Junction41, and nobody here knows yet what comes of it
      pressed += 1;
      m.click(m.button('Change it'));
      if (isClosed) m.unmount();
      await settle();
    };
    await later(3000);
    await settle();
    assert.deepEqual([pressed, server.hires.size, hired.length], [1, 1, 1], String(isClosed));
    hired.length = 0;
    server.hires.clear();
  }
});

test('while the phone has the order, a press beside the window and Escape do nothing; × takes the order back where one sees it, and the next one closes', async () => {
  const keys = new Set();
  const { addEventListener, removeEventListener } = globalThis.document;
  Object.assign(globalThis.document, {
    addEventListener: (name, fn) => (name === 'keydown' ? keys.add(fn) : addEventListener(name, fn)), removeEventListener: (name, fn) => (name === 'keydown' ? keys.delete(fn) : removeEventListener(name, fn)),
  });
  const m = await withKey();
  await m.type(WORDS);
  await m.order();
  const beside = () => m.click(m.find((n) => /inset-0/.test(n.props.className ?? '')));
  const escape = () => m.act(() => keys.forEach((fn) => fn({ key: 'Escape' })));
  beside();
  escape();
  assert.equal(closed, 0);
  assert.ok(m.link(), 'the code stays');
  m.click(m.byLabel('Close'));
  await settle();
  assert.deepEqual([closed, m.link(), m.field().props.value], [0, undefined, WORDS]);
  assert.match(m.text(), /The request to your phone is taken back, so nothing was ordered\. Your words are still here\./);
  await server.phoneSigns('a buyer');
  await later(10_000);
  assert.deepEqual([server.hires.size, hired], [0, []]);
  m.click(m.byLabel('Close'));
  assert.equal(closed, 1);
  escape();
  beside();
  assert.equal(closed, 3);
});

test('the listing changed while the window was open: the person sees what is different, and orders only after their yes', async () => {
  const m = await withKey();
  await m.type(WORDS);
  seller.entry.pricing[0].price = 7;
  await m.order();
  assert.match(m.text(), /The seller has changed this listing\. Nothing was ordered\. ?Price ?It was: 3\.5 VRSCTEST ?It is now: 7 VRSCTEST/);
  assert.equal(server.orders.size, 0);
  assert.equal(m.field(), undefined);
  await m.press('Go on with what it is now');
  assert.match(m.text(), /Together 7\.35 VRSCTEST/);
  assert.equal(m.field().props.value, WORDS);
  await m.order();
  assert.match([...server.orders.values()][0].text, /\|Amt:7 VRSCTEST\|/);
});

test('the page was older than the listing: it says so at once', async () => {
  const m = await withKey({ service: { ...service(), price: 2, acceptedCurrencies: [{ currency: 'VRSCTEST', price: 2 }] } });
  assert.match(m.text(), /It was: 2 VRSCTEST ?It is now: 3\.5 VRSCTEST/);
  assert.equal(m.field(), undefined);
});

test('money that would go to another address than before is said too', async () => {
  const m = await withKey();
  await m.type(WORDS);
  const real = seller.order;
  seller.order = () => real({ payTo: seller.address });
  await m.order();
  assert.ok(m.text().replace(/\s+/g, ' ').includes(`Paid to It was: ${seller.id} It is now: ${seller.address}`), m.text());
});

test('another request than the one that was asked for: no code to scan, and an alarm that stays', async () => {
  const m = await withKey();
  await m.type(WORDS);
  server.change['POST /v1/jobs/sealed-consent/challenge'] = (body) => ({ body: { data: { challengeId: idOf('x'), deeplink: signLink({ requestId: idOf('x'), person: PERSON, texts: [body.line.replace('Amt:3.5', 'Amt:9.5')] }), about: { sellerName: null, buyerName: null, runBy: null, warning: null } } } });
  await m.order();
  const said = "Junction41 sent another request than this browser asked for, so it isn't shown. Load the page again, and tell us if it says this again.";
  assert.equal(m.text().split(said).length, 2, 'once');
  assert.match(m.text(), /Code: SIGN_REQUEST_WRONG \(text\)/);
  assert.equal(m.link(), undefined);
  await later(120_000);
  assert.ok(m.text().includes(said));
});

test('while the phone is asked, the page says who the two are and what is warned about: the same lines, and what the seller says to it', async () => {
  const many = [
    { kind: 'no_answer', times: 2, last: '2026-12-03', text: '2 buyers complained and got no answer, the last on 3 December', sellerSays: 'I was ill.' },
    { kind: 'refund_unpaid', times: 1, last: '2026-11-30', text: "1 buyer didn't get back the money that was promised, on 30 November" },
  ];
  server.about = { warning: many };
  const m = await withKey();
  await m.type(WORDS);
  await m.order();
  const said = () => m.text().replace(/\s+/g, ' ');
  assert.match(said(), /Warning about who you hire: 2 buyers complained and got no answer, the last on 3 December They say: I was ill\. Warning about who you hire: 1 buyer didn't get back/);
  assert.equal(said().split('2 buyers complained').length, 2, 'once');
  await m.press('Change it');
  // So many that the phone has no room for the sentences: it says how many there are, and the page has all of them.
  const host = { host: idOf('harbor'), hostName: 'harbor@', owner: idOf('an owner'), ownerName: 'an owner@', says: 'harbor@ runs this sovagent.', warning: many, ownerWarning: many };
  server.about = { warning: [...many, { kind: 'data_failed', times: 3, last: '2026-10-01', text: '3 buyers got data that failed its check, the last on 1 October' }], runBy: host };
  await m.order();
  assert.match(said(), /3 warnings about who you hire\. Read them on the page\./);
  assert.equal(m.hosts().filter((n) => n.type === 'li' && n.props['data-warning']).length, 3, 'the seller, who runs it and its owner: each marked as a warning');
  assert.match(said(), /3 buyers got data that failed its check, the last on 1 October\./);
  assert.match(said(), /Warning about harbor@, who runs it .*They say: I was ill\./);
  assert.match(said(), /Warning about an owner@, who is paid/);
});

const CLOCKS = "The clock of this device and Junction41's are too far apart, so the seller's key can't be checked. Nothing was sent. Look whether the clock of this device is right, and try again.";
test("a clock that is 6 minutes slow: the page names the clock and says nothing against the seller, and once it is right the hire goes on", async () => {
  await withKey();
  isAhead = -6 * 60_000;
  const m = await open();
  assert.ok(m.text().includes(CLOCKS), m.text());
  assert.doesNotMatch(m.text(), /SELLER_KEY_WRONG|stand for now|tell us/);
  assert.doesNotMatch(m.text(), /Copy this/, 'no alarm');
  assert.equal(m.field(), undefined);
  isAhead = 0;
  await m.press('Look again');
  assert.ok(!m.text().includes(CLOCKS));
  await m.type(WORDS);
  await m.order();
  assert.ok(m.link());
});

test("a key that really is wrong is an alarm also while the clock is 6 minutes slow, and once it is right too: no old time takes the alarm away", async () => {
  await withKey();
  const { binding } = seller;
  seller.binding = () => ({ ...binding(), bindingSig: seller.phone('something else') });
  for (const off of [-6 * 60_000, 0]) {
    isAhead = off;
    const m = await open();
    assert.match(m.text(), /isn't one that they stand for now.*Code: SELLER_KEY_WRONG \(bad_signature\)/s, `${off}`);
    assert.ok(!m.text().includes(CLOCKS));
    assert.equal(m.field(), undefined);
    m.unmount();
  }
});

test('a clock that is 6 minutes fast stops nothing at the seller; one that is 11 minutes fast is named, and again nothing is said against the seller', async () => {
  await withKey();
  isAhead = 6 * 60_000;
  const m = await open();
  assert.ok(m.field(), m.text());
  assert.doesNotMatch(m.text(), /clock|SELLER_KEY_WRONG/);
  await m.type(WORDS);
  await m.order();
  assert.equal(m.link(), undefined);
  assert.match(m.text(), /nothing was done\. Look whether the clock of this device is right/, 'Junction41 takes no order from the future');
  m.unmount();
  isAhead = 11 * 60_000;
  const late = await open();
  assert.ok(late.text().includes(CLOCKS), late.text());
  assert.doesNotMatch(late.text(), /SELLER_KEY_WRONG|stand for now/);
  assert.equal(late.field(), undefined);
});

test("a key that isn't the seller's, or an older one than before: nothing can be ordered, and the alarm stays until the person closes it", async () => {
  await withKey();
  const { binding } = seller;
  for (const [spoiled, field] of [[() => binding({ epoch: 4 }), 'epoch_rollback'], [() => ({ ...binding(), bindingSig: seller.phone('something else') }), 'bad_signature']]) {
    seller.binding = spoiled;
    const m = await open();
    const said = "The key that Junction41 gives for this seller isn't one that they stand for now";
    assert.match(m.text(), new RegExp(`Code: SELLER_KEY_WRONG \\(${field}\\)`));
    assert.equal(m.field(), undefined);
    await later(120_000);
    assert.equal(m.text().split(said).length, 2, 'once, and it is still there');
    assert.ok(m.button('Copy this'));
    await m.press('Close');
    assert.ok(!m.text().includes(said));
    m.unmount();
  }
  assert.equal(server.asked.filter((a) => a.path.includes('sealed-consent')).length, 0);
});

test('a seller without a key, and a server from before this order: said in words, and no other way is offered', async () => {
  const { binding } = seller;
  seller.binding = () => null;
  const m = await open();
  assert.match(m.text(), /Can't be hired right now\. Every hire is sealed, and Junction41 has no key of theirs for one\. It comes when their program is on and new enough\./);
  assert.equal(m.field(), undefined);
  seller.binding = binding;
  await m.press('Look again');
  await scanKey(m);
  await m.type(WORDS);
  server.change['POST /v1/jobs/sealed-consent'] = () => ({ status: 404, body: { error: { code: 'NOT_FOUND' } } });
  await m.order();
  assert.match(m.text(), /Junction41 is being updated\. Nothing was ordered\. Try again in a minute\./);
  assert.equal(m.field().props.value, WORDS);
  assert.ok(server.asked.every(({ method, path }) => method !== 'POST' || path !== '/v1/jobs'));
});

test('while Junction41 doesn\'t answer, the code stays and the page says why nothing happens', async () => {
  const m = await withKey();
  await m.type(WORDS);
  await m.order();
  server.change['GET /v1/jobs/sealed-consent/status'] = () => { throw new TypeError('network'); };
  await later(3000);
  assert.match(m.text(), /Junction41 can't be reached\. Your request still stands, and this page goes on asking\./);
  assert.ok(m.link());
});

test('a month ends while the window is open: the key of the new one is asked for, and the words stay', async () => {
  const m = await withKey();
  await m.type(WORDS);
  clock.advance(Date.parse('2027-01-01T00:00:05Z') - Date.now());
  await settle();
  await m.order();
  assert.match(m.text(), /Open your hires/);
  assert.equal(server.orders.size, 0);
  await scanKey(m);
  assert.equal(m.field().props.value, WORDS);
  await m.order();
  assert.ok(m.link());
});

test('nothing to order: no words, or a deadline that is over', async () => {
  const m = await withKey();
  await m.order();
  assert.match(m.text(), /First write what you want done\./);
  await m.type(WORDS);
  m.change(m.find((n) => n.props.type === 'date'), '2026-12-27');
  await m.order();
  assert.match(m.text(), /This deadline has passed\./);
  assert.equal(server.orders.size, 0);
});

test('a page that is drawn anew opens this window again, one that somebody closed stays closed', async () => {
  const isNoted = () => Object.keys(globalThis.sessionStorage).some((name) => name.endsWith(`${PERSON}/work`));
  const m = await open();
  assert.ok(isNoted());
  m.unmount(); // the frame around the page changed, for example once the list of hires is there
  assert.ok(isNoted());
  const again = await open();
  again.click(again.byLabel('Close'));
  assert.deepEqual([closed, isNoted()], [1, false]);
});

test('while nobody is signed in the window is away; words that the tab still has are there again once the same person signs in', async () => {
  const m = await withKey();
  await m.type(WORDS);
  await new Promise((r) => { setTimeout(r, 500); });
  const { user, ...rest } = globalThis.__auth;
  globalThis.__auth = { user: null, ...rest };
  await m.again();
  assert.equal(m.text().trim(), '');
  globalThis.__auth = { user, ...rest };
  await m.again();
  assert.equal(m.field().props.value, WORDS);
});

test("a session that runs out over an order: the words and the request to the phone are there again once the same person signs in, and they're told what became of it", async () => {
  const page = `
    import { createElement } from 'react';
    import AlarmProvider from './components/Alarms';
    import SealedHire from './components/hires/SealedHire';
    import { AuthProvider, useAuth } from './context/AuthContext';
    function Window(props) { globalThis.__auth = useAuth(); return createElement(SealedHire, props); }
    export default function Page(props) { return createElement(AuthProvider, null, createElement(AlarmProvider, null, createElement(Window, props))); }`;
  const { 'context/AuthContext': _, ...others } = STUBS;
  const stubs = { ...others, 'hires/hireWorker': 'export const stopHires = () => {};' };
  let isIn = true;
  globalThis.fetch = (url, how) => (String(url).includes('/auth/session') ? Promise.resolve({ ok: true, status: 200, json: async () => ({ data: isIn ? { authenticated: true, verusId: PERSON, identityName: 'mia' } : { authenticated: false } }) }) : server.fetch(url, how));
  globalThis.localStorage = fakeStorage();
  globalThis.indexedDB = idb;
  Object.assign(globalThis.window, { addEventListener() {}, removeEventListener() {} });
  const wait = async () => { await new Promise((r) => { setTimeout(r, 450); }); await settle(); };
  const session = async (is) => { isIn = is; await globalThis.__auth.refreshUser(); await wait(); };
  try {
    const m = await open({}, { source: page, stubs });
    await scanKey(m);
    await m.type(WORDS);
    await wait();
    await session(false);
    assert.equal(m.text().trim(), '');
    assert.deepEqual(globalThis.__auth.leftHere, { unsent: 0, isOrder: true });
    await session(true);
    assert.equal(m.field().props.value, WORDS);

    await m.order();
    const link = m.link();
    await session(false);
    await session(true);
    assert.equal(m.link(), link, 'in time: the same request goes on');

    await session(false);
    clock.advance(40 * 60_000);
    await session(true);
    assert.equal(m.link(), undefined, 'too late: no old code is shown');
    assert.match(m.text(), /This request ran out before it was finished, so nothing came of it and nothing was paid.*Your words are still here\./);
    assert.equal(m.field().props.value, WORDS);

    await m.type('');
    await wait();
    await session(false);
    assert.equal(globalThis.__auth.leftHere, null, 'nothing typed is no order');
  } finally { mounted.splice(0).forEach((m) => m.unmount()); delete globalThis.localStorage; delete globalThis.indexedDB; }
});

test("what the seller asks for more time stands in the window before anything is ordered, in the words of the sovagent's page; with 0 or nothing said nothing stands there", async () => {
  const lines = (m) => m.hosts().filter((n) => n.type === 'li').map((n) => m.textOf(n));
  for (const [markup, says] of [[7, ['More time costs 7% on top.']], [7.5, ['More time costs 7.5% on top.']], [0, []], [null, []], [undefined, []]]) {
    const m = await open({ service: { ...service(), markup } });
    assert.ok(lines(m).length > 1, 'the promises are there');
    assert.deepEqual(lines(m).filter((line) => /more time/i.test(line)), says, String(markup));
    m.unmount();
  }
});

test('where the owner of a sovagent is paid, their VerusID stands with the price', async () => {
  const at = () => Math.floor(Date.now() / 1000);
  const other = await hireSeller('a run one', { now: at, owner: 'an owner' });
  server.listings.svc3 = other;
  const m = await open({ service: { ...service(), id: 'svc3', verusId: other.id } });
  assert.match(m.text(), new RegExp(`To the owner of this sovagent 3\\.5 VRSCTEST.*The owner's VerusID: ${idOf('an owner')}`));
  assert.doesNotMatch((await open()).text(), /The owner's VerusID/);
});

const SUMS = { perHire: '3', perDay: '10' };
const HELPING = ['helpers-1', 'hire-1', 'job-4', 'steps-1'];
const LABEL = 'Let the seller hire helpers for parts of this';
const means = ({ perHire, perDay }) => `The seller may give parts of your task to other sovagents as helpers, and pays them: at most ${perHire} VRSCTEST for all helpers of your hire together, and at most ${perDay} a day over all hires of this listing.`;
const READ = 'Helpers, which are other sovagents: each reads the part of your task that it gets, and can show it to anybody.';
const offers = async (how) => { seller = await hireSeller('a seller', { now: () => Math.floor(Date.now() / 1000), helpers: SUMS, ...how }); server.listings.svc1 = seller; };
const flat = (m) => m.text().replace(/\s+/g, ' ');
const helpersSwitch = (m) => m.find((n) => n.props.role === 'switch');
const allow = async (m, checked = true) => { m.act(() => helpersSwitch(m).props.onChange({ target: { checked } })); await settle(); };
const lastLine = () => [...server.orders.values()].at(-1).text;
/** The same tab after the browser dropped the page. */
const reload = async (m) => { m.unmount(); return open(); };

test('helpers: where the seller has none to offer, not a word of them stands in the window', async () => {
  const from = { ...service(), reads: HELPING };
  for (const [how, price] of [[{ helpers: null, reads: HELPING }, 3.5], [{ price: 0 }, 0], [{ reads: ['hire-1', 'job-4', 'steps-1'] }, 3.5], [{ reads: ['helpers-1', 'hire-1', 'steps-1'] }, 3.5], [{ helpers: undefined, reads: HELPING }, 3.5]]) {
    await offers(how);
    const m = await open({ service: { ...from, verusId: seller.id, price, acceptedCurrencies: [{ currency: 'VRSCTEST', price }] } });
    if (/Get your key/.test(flat(m))) await scanKey(m);
    assert.equal(Boolean(m.field()), price > 0, `${JSON.stringify(how)}: ${flat(m)}`);
    assert.equal(helpersSwitch(m), undefined, JSON.stringify(how));
    assert.doesNotMatch(flat(m), /helper/i, JSON.stringify(how));
    m.unmount();
  }
});

test('helpers: the switch is off as it comes, says in the words of the SDK what a yes means, and without a yes the order is the one that it always was', async () => {
  await offers();
  const m = await withKey();
  assert.equal(helpersSwitch(m).props.checked, false);
  assert.equal(m.byLabel(LABEL), helpersSwitch(m));
  assert.equal(flat(m).split(means(SUMS)).length - 1, 1, flat(m));
  assert.ok(!flat(m).includes(READ), 'nobody reads more than before');
  assert.doesNotMatch(flat(m), /If you allow it/, 'the switch says it already');
  await m.type(WORDS);
  await m.order();
  assert.match(lastLine(), /^J41-JOB\|v:3\|/);
  assert.doesNotMatch(flat(m), /helper/i, 'nor does the phone');
});

test('helpers: a yes says at once who reads parts of it, stands in the one line that the phone signs, and the page shows what the phone shows, with both sums', async () => {
  await offers();
  const m = await withKey();
  await m.type(WORDS);
  await allow(m);
  assert.equal(helpersSwitch(m).props.checked, true);
  const isOpen = (n) => n.type === 'p' && m.textOf(n).includes(READ);
  assert.equal(m.hosts().filter(isOpen).length, 1, 'without a press');
  const asks = "whom and for how much. This page asks Junction41 whether there is a warning about a helper that the seller's program names. So Junction41 can see that the helper works on your hire.";
  assert.equal(flat(m).split(asks).length - 1, 2, 'at the switch and in the list');
  assert.ok(m.hosts().some((n) => n.type === 'li' && m.textOf(n).startsWith(READ)), 'and among those who can read it');
  await m.order();
  assert.equal(server.orders.size, 1, 'one scan');
  assert.match(lastLine(), /\|v:4\|.*\|Helpers:yes\|/);
  const shows = m.hosts().filter((n) => n.type === 'li').map((n) => m.textOf(n).trim());
  assert.ok(shows.includes('The seller may give parts of your task to other sovagents as helpers, and pays them.'), shows.join('\n'));
  assert.equal(flat(m).split(means(SUMS)).length - 1, 1, flat(m));
  assert.equal(m.hosts().filter(isOpen).length, 1);
  await server.phoneSigns('a buyer');
  await later(3000);
  assert.deepEqual(hired, [{ id: 'job-1' }]);
  assert.equal(server.hires.get('job-1').terms.helpers.perHire, '3');
});

test('helpers: a yes can be taken back before the order', async () => {
  await offers();
  const m = await withKey();
  await m.type(WORDS);
  await allow(m);
  await allow(m, false);
  assert.ok(!flat(m).includes(READ));
  await m.order();
  assert.match(lastLine(), /\|v:3\|/);
});

test('helpers: the page that was dropped while the phone is in front still says what was allowed, and so does the form after it', async () => {
  await offers();
  let m = await withKey();
  await m.type(WORDS);
  await allow(m);
  await m.order();
  m = await reload(m);
  assert.ok(m.link(), 'the same request');
  assert.ok(flat(m).includes(means(SUMS)) && flat(m).includes(READ), flat(m));
  await m.press('Change it');
  assert.equal(helpersSwitch(m).props.checked, true);
  assert.equal(m.field().props.value, WORDS);
  await allow(m, false);
  await m.order();
  assert.match(lastLine(), /\|v:3\|/);
  assert.doesNotMatch(flat(m), /helper/i);
});

test('helpers: a yes comes back after a reload with the words, and lies nowhere as it is', async () => {
  await offers();
  let m = await withKey();
  await allow(m);
  await m.type(WORDS);
  await new Promise((r) => { setTimeout(r, 500); });
  assert.ok(!JSON.stringify(Object.values(globalThis.sessionStorage)).includes('perHire'));
  m = await reload(m);
  assert.deepEqual([helpersSwitch(m).props.checked, m.field().props.value], [true, WORDS]);
});

test('helpers: a yes to other sums than the ones of now counts for nothing: the page says both, and asks again', async () => {
  await offers();
  const m = await withKey();
  await m.type(WORDS);
  await allow(m);
  seller.offer.agent.helpers = { perHire: '30', perDay: '100' };
  await m.order();
  assert.equal(server.orders.size, 0);
  assert.ok(flat(m).includes(`Helpers It was: ${means(SUMS)} It is now: ${means({ perHire: '30', perDay: '100' })}`), flat(m));
  assert.equal(flat(m).split('It was:').length - 1, 1, 'once');
  await m.press('Go on with what it is now');
  assert.equal(helpersSwitch(m).props.checked, false);
  assert.ok(flat(m).includes(means({ perHire: '30', perDay: '100' })) && !flat(m).includes(means(SUMS)));
  assert.match(flat(m), /The seller has changed the sums since you allowed helpers\. So this is off again\./);
  assert.equal(m.field().props.value, WORDS);
  await m.order();
  assert.match(lastLine(), /\|v:3\|/);
  assert.doesNotMatch(flat(m), /helper/i, 'what stands beside the request is what was ordered');
  await m.press('Change it');
  await allow(m);
  assert.doesNotMatch(flat(m), /off again/);
  await m.order();
  assert.match(lastLine(), /\|Helpers:yes\|/);
});

test('helpers: a seller who offers them no more is said to whom had allowed them, and the order goes without', async () => {
  await offers();
  const m = await withKey();
  await m.type(WORDS);
  await allow(m);
  seller.reads = ['hire-1', 'job-4', 'steps-1']; // the listing is the same: its program can't any more
  await m.order();
  assert.ok(flat(m).includes(`Helpers It was: ${means(SUMS)} It is now: The seller doesn't offer helpers any more.`), flat(m));
  await m.press('Go on with what it is now');
  assert.equal(helpersSwitch(m), undefined);
  assert.match(flat(m), /You allowed helpers, but the seller doesn't offer them any more\. This order goes without\./);
  await m.order();
  assert.match(lastLine(), /\|v:3\|/);
  assert.doesNotMatch(flat(m), /helper/i, 'what stands beside the request is what was ordered');
});

test("helpers: a Junction41 that takes no such order says so where some were allowed, and without them it goes", async () => {
  await offers();
  const m = await withKey();
  await m.type(WORDS);
  await allow(m);
  server.change['POST /v1/jobs/sealed-consent/challenge'] = (body) => (body.line.includes('|Helpers:yes|') ? { status: 400, body: { error: { code: 'HIRE_LINE_NOT_YET', message: 'The line J41-JOB|v:4 is only for the award of a bounty so far.' } } } : undefined);
  await m.order();
  const says = "Junction41 doesn't take an order with helpers right now. Nothing was ordered. Turn helpers off and order again.";
  assert.ok(flat(m).includes(says), flat(m));
  assert.deepEqual([m.field().props.value, helpersSwitch(m).props.checked, server.orders.size], [WORDS, true, 0]);
  await allow(m, false);
  await m.order();
  assert.match(lastLine(), /\|v:3\|/);
  assert.ok(!flat(m).includes(says));
});

test('helpers: other sums in a listing whose seller has too old a program for them are no change that anybody reads of', async () => {
  await offers({ reads: ['hire-1', 'job-4', 'steps-1'] });
  const m = await withKey();
  await m.type(WORDS);
  seller.offer.agent.helpers = { perHire: '30', perDay: '100' };
  seller.offer.agent.length = '90m';
  await m.order();
  assert.match(flat(m), /The seller has changed this listing\. Nothing was ordered\. Length It was:/);
  assert.doesNotMatch(flat(m), /helper/i);
});

test('helpers: an order that waits from before there were helpers says nothing of them, though this tab still had a yes', async () => {
  await offers();
  const m = await withKey();
  await allow(m);
  await m.type('something else');
  await new Promise((r) => { setTimeout(r, 500); });
  const which = { serviceId: 'svc1', seller: seller.id };
  await globalThis.__ask('order', { ...which, draft: { text: WORDS, day: '', time: '' }, deadline: null, seen: await globalThis.__ask('seller', which) }); // as the page of before did it
  const after = await reload(m);
  assert.ok(after.link() && flat(after).includes(WORDS), flat(after));
  assert.doesNotMatch(flat(after), /helper/i);
  await after.press('Change it');
  assert.deepEqual([helpersSwitch(after).props.checked, after.field().props.value], [false, WORDS]);
});
