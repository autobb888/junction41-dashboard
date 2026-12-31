// The hire of a dataset with a command: the order names the terms of the sale by their hash, and what is sent is what was signed.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { kindOfDataset } from '../../test-utils/datasetKinds.js';
import { fakeStorage } from '../../test-utils/fakeStorage.js';
import { loadModule } from '../../test-utils/loadModule.js';
import { loadForMount } from '../../test-utils/mountHooks.js';
import { answer, BUYER, NO_ROUTE, onChain, orderFacts, SELLER, texts } from '../../test-utils/orders.js';

const { saleTerms } = await loadModule('sovdata/shared/index.ts');
const sha256 = (b) => new Uint8Array(createHash('sha256').update(b).digest());
const ENTRY = { name: 'Orchard data', serviceType: 'dataset', price: 2, currency: 'VRSCTEST', status: 'active' };
const dataset = kindOfDataset('orchard-2026', { seller: SELLER, serviceId: 's-data', rows: 48000, pricing: { currency: 'VRSCTEST', amount: '0.001' }, wholePrice: { currency: 'VRSCTEST', amount: '4' } });
const sale = saleTerms({ v: 2, dataset: 'orchard-2026', edition: 3, editionSha256: 'ab'.repeat(32), buy: 'whole', price: '4', sale: 1001, sealTo: 'ab'.repeat(43) }, dataset, { sha256 });
assert.ok(sale.ok, sale.message);
const ORDER = { sellerVerusId: SELLER, serviceId: 's-data', description: 'Deliver the data named in this order.', amount: '4', currency: 'VRSCTEST', protocol: 'genreq', datasetTerms: sale.terms };

const mount = await loadForMount(null, {
  stubs: {
    'context/AuthContext': 'export function useAuth() { return { user: globalThis.testUser, refreshUser() {} }; }', 'react-qr-code': 'export default function Stub() { return null; }',
    'react-router-dom': 'export function Link(p) { return null; }',
  },
  source: `
    import { createElement } from 'react';
    import SaleHireStep from './components/datasets/SaleHireStep';
    import { usePromises } from './hooks/usePromises';
    import useSaleHire from './hooks/useSaleHire';
    export default function Probe({ order, dataset, ...then }) { return createElement(SaleHireStep, { order, dataset, hire: useSaleHire({ seller: order.sellerVerusId, order, ...then }), promised: usePromises({ id: order.serviceId }) }); }`,
});
const waitAll = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0)); };

let facts, offer, more, take, account, posts, open, told, sold;
beforeEach(() => {
  posts = []; open = []; told = []; sold = { ...dataset, edition: { number: 3, date: '2026-12-01', sha256: 'ab'.repeat(32), rowsRoot: null } };
  facts = () => answer(orderFacts(ENTRY)); offer = null; more = {}; account = () => answer({ code: 'NOT_FOUND' }, 404);
  take = (body) => answer({ id: 'j1', jobHash: texts.hireRef(body.line) });
  Object.assign(globalThis, {
    testUser: { verusId: BUYER, identityName: 'mia' }, sessionStorage: fakeStorage(), localStorage: fakeStorage(),
    document: { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } }, window: { location: { href: 'http://x/' }, addEventListener() {}, removeEventListener() {} },
  });
  globalThis.fetch = async (url, init = {}) => {
    const what = `${init.method ?? 'GET'} ${url}`;
    if (what === 'GET /v1/services/s-data/order') { assert.equal(init.headers?.['X-J41-Reads'], undefined); return facts(); }
    if (what === `GET /v1/accounts/${BUYER}`) return account();
    if (what === 'GET /v1/version') return { ...answer(), json: async () => ({ version: '1', rules: '0', features: ['account-sovguard.v1'] }) };
    if (what === 'GET /v1/services/s-data') return answer({ id: 's-data', serviceType: 'dataset', offer, ...more });
    if (what === `GET /v1/datasets/${SELLER}/orchard-2026`) return { ...answer(sold), clone() { return this; } };
    if (what === 'POST /v1/jobs') { posts.push({ body: JSON.parse(init.body), headers: init.headers }); return { ...await take(posts.at(-1).body), clone() { return this; } }; }
    return assert.fail(`not asked for: ${what}`);
  };
});
afterEach(() => { open.forEach((m) => m.mounted && m.unmount()); for (const name of ['sessionStorage', 'localStorage']) delete globalThis[name]; });

async function byCommand(what = dataset) {
  const say = (what) => (...args) => told.push([what, ...args]);
  const m = mount({ order: ORDER, dataset: what, onBack: say('back'), onNewKey: say('key'), onJob: say('job'), onEarlier: say('earlier') });
  open.push(m);
  await waitAll();
  assert.ok(m.button('Continue with your wallet'), 'the phone comes first');
  m.click(m.button('Sign with a command instead'));
  await waitAll();
  m.command = () => m.hosts().filter((n) => n.type === 'code').map((n) => m.textOf(n)).find((t) => t.startsWith('signmessage')) ?? null;
  m.line = () => /'(J41-[^]*)'$/.exec(m.command())[1];
  m.send = async () => { m.change(m.find((n) => n.type === 'input' && n.props.type === 'text'), 'AbCd='); m.click(m.button('Send the hire')); await waitAll(); };
  return m;
}

test('the order names this sale, its price and its buyer; what is sent is what was signed', async () => {
  const m = await byCommand();
  const line = m.line();
  const read = texts.readHireV1(line);
  assert.deepEqual([read.saleTermsHash, read.amount, read.fee, read.from, read.to, read.termsHash], [sale.hash, '4', '0.2', BUYER, SELLER, onChain(ENTRY).termsHash]);
  assert.match(m.text(), /Once the data is ready, and before you get it, you pay 4 VRSCTEST to the seller.*You buy: .*Dataset: orchard-2026/);
  await m.send();
  assert.deepEqual(posts.map((p) => p.body), [{ line, words: ORDER.description, signature: 'AbCd=', datasetTerms: sale.terms }]);
  assert.match(posts[0].headers['X-J41-Reads'], /(^| )hire-1( |$)/);
  assert.equal(texts.wordsHash(read.hireNonce, posts[0].body.words), read.wordsHash);
  assert.deepEqual(told.map(([what, job, more]) => [what, job.id, more]), [['job', 'j1', { existing: false, datasetId: 'orchard-2026' }]]);
});

test('the text for a skill says that it is one', async () => {
  const m = await byCommand({ ...dataset, kind: 'package' });
  assert.match(m.text(), /Once the skill is ready, .*You buy: .*Skill: orchard-2026.*Buy: this edition/);
});

test('beside the text stands what the seller of that order promises', async () => {
  const listing = { v: 1, id: 'orchard', name: 'Orchard data', status: 'active', data: { catalog: 'ab'.repeat(32) }, terms: { refundPercent: 0 } };
  facts = () => answer(orderFacts(listing));
  const m = await byCommand();
  assert.match(m.text(), /What the seller promises No money back, even if nothing is delivered\./);
  assert.equal(texts.readHireV1(m.line()).termsHash, onChain(listing).termsHash);
});

test('the listing changed since this page read it: that is shown first; one that this page can\'t read is never signed here', async () => {
  more = { description: 'All our apples' };
  facts = () => answer(orderFacts({ ...ENTRY, description: 'Some of our apples' }));
  const m = await byCommand();
  assert.equal(m.command(), null);
  assert.match(m.text(), /What it says It was: All our apples It is now: Some of our apples/);
  m.click(m.button('Go on with what it is now'));
  await waitAll();
  assert.match(m.text(), /The seller's listing, as this order names it.*What it says Some of our apples/);
  facts = () => answer(orderFacts({ v: 1, id: 'orchard', name: 'Orchard data', status: 'active', data: { catalog: 'none' } }));
  const n = await byCommand();
  assert.equal(n.command(), null);
  assert.match(n.text(), /so nothing is signed here/);
});

test('SovGuard is off for a buyer whose account doesn\'t ask for it', async () => {
  const m = await byCommand();
  const side = () => texts.readHireV1(m.line()).sovguardToBuyer;
  assert.equal(side(), null);
  const box = (it) => it.find((n) => n.type === 'input' && n.props.type === 'checkbox');
  assert.equal(box(m), undefined, 'there is none, so none is offered');
});

test('a buyer whose account asks for SovGuard gets it in the order, and so does one whose word can\'t be read', async () => {
  for (const [sovguard, words] of [['junction41', /so this order has it\. It can't be left out here/], ['unreadable', /can't be read, so this order has Junction41's/]]) {
    account = () => answer({ id: BUYER, sovguard });
    const m = await byCommand();
    assert.equal(texts.readHireV1(m.line()).sovguardToBuyer, 'j41');
    assert.match(m.text(), words);
    assert.match(m.text(), /Junction41's SovGuard reads what you get from the seller/);
  }
});

test('the account began to ask for it a moment ago: Junction41\'s sentence stands there', async () => {
  const words = "Your account asks for Junction41's SovGuard on everything that comes in when it buys, and this order leaves it out. Nothing was stored.";
  take = () => answer({ code: 'ACCOUNT_ASKS_FOR_SOVGUARD', message: words }, 409);
  const m = await byCommand();
  await m.send();
  assert.ok(m.text().includes(words), m.text());
  assert.deepEqual(told.filter(([what]) => what === 'job'), []);
});

test('nothing can be ordered while nobody knows what the account says, nor from a seller who takes no such buyer', async () => {
  account = () => answer({ code: 'BUSY' }, 503);
  const m = await byCommand();
  assert.equal(m.command(), null);
  assert.match(m.text(), /can't say now what your account says about SovGuard, so nothing can be ordered/);
  account = () => answer({ code: 'NOT_FOUND' }, 404);
  m.click(m.button('Look again'));
  await waitAll();
  assert.ok(m.command());
  account = () => answer({ id: BUYER, sovguard: 'junction41' });
  more = { says: { buyerSovguard: 'not-junction41' } };
  const other = await byCommand();
  assert.equal(other.command(), null);
  assert.match(other.text(), /This seller takes no buyer for whom Junction41's SovGuard reads what comes in/);
  other.click(other.button('Approve it with your phone instead'));
  assert.equal(other.button('Continue with your wallet').props['aria-disabled'], true);
});

test('an older Junction41, or a seller whose program does not read it: the phone is the way', async () => {
  for (const reply of [NO_ROUTE, () => answer(orderFacts(ENTRY, { reads: [] }))]) {
    facts = reply;
    const m = await byCommand();
    assert.equal(m.command(), null);
    assert.match(m.text(), /Approve it with your phone/);
    m.click(m.button('Approve it with your phone instead'));
    assert.ok(m.button('Continue with your wallet'));
  }
});

test('a lost answer is no second hire: the same line is sent again', async () => {
  const m = await byCommand();
  take = () => { throw new TypeError('network'); };
  await m.send();
  assert.match(m.text(), /no clear answer.*never made twice/);
  take = (body) => answer({ id: 'j1', jobHash: texts.hireRef(body.line), existing: true });
  m.click(m.button('Send the hire'));
  await waitAll();
  assert.deepEqual(posts[1].body, posts[0].body);
  assert.deepEqual(told.map(([what, job, more]) => [what, job.id, more.existing]), [['job', 'j1', true]]);
});

test('an answer with the number of another hire is no hire of this buyer', async () => {
  take = () => answer({ id: 'j9', jobHash: 'cd'.repeat(32) });
  const m = await byCommand();
  await m.send();
  assert.deepEqual(told, []);
  assert.match(m.text(), /another hire than the one that you signed\. Don't pay/);
});

test('the dataset costs something else now: nothing is sent', async () => {
  const m = await byCommand();
  sold = { ...sold, wholePrice: { currency: 'VRSCTEST', amount: '5' } };
  await m.send();
  assert.deepEqual([posts, told.map(([what]) => what)], [[], ['back']]);
});

test('the listing changed: what is different is shown, and a new text is signed for it', async () => {
  const now = { ...ENTRY, description: 'Another orchard' };
  take = () => answer({ code: 'OFFER_CHANGED', message: 'x', now: onChain(now) }, 409);
  const m = await byCommand();
  await m.send();
  assert.match(m.text(), /What it says It was: nothing It is now: Another orchard/);
  assert.equal(m.command(), null);
  facts = () => answer(orderFacts(now));
  m.click(m.button('Go on with what it is now'));
  await waitAll();
  assert.equal(texts.readHireV1(m.line()).termsHash, onChain(now).termsHash);
});

test('a refusal of the price goes back to the price, one of the key back to the key, and one of the time makes a new text', async () => {
  for (const [code, where] of [['DATASET_AMOUNT_MISMATCH', 'back'], ['SALE_NUMBER_USED', 'key']]) {
    told = [];
    take = () => answer({ code, message: 'x' }, 409);
    const m = await byCommand();
    await m.send();
    assert.deepEqual(told.map(([what]) => what), [where], code);
    m.unmount();
  }
  take = () => answer({ code: 'INVALID_TIMESTAMP', message: 'x' }, 400);
  const m = await byCommand();
  const before = m.line();
  await m.send();
  assert.notEqual(m.line(), before);
  assert.match(m.text(), /counts for 10 minutes/);
});
