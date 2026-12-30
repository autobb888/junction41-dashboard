import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from '../test-utils/loadModule.js';
import { RUN_BY } from '../test-utils/runBy.js';
import { answer, BUYER, ENTRY, NO_ROUTE, OFFER, onChain, orderFacts, SELLER, texts } from '../test-utils/orders.js';

const { askListing, askOrder, isListing, listingSays, newOrderLine, orderSays, priceNow, whatChanged, forNewOrder } = await loadModule('utils/newOrder.js');
const asked = (reply) => { const urls = []; return { urls, ask: async (url, init) => { urls.push([String(url), init]); return reply; } }; };
const NONCE = 'ab'.repeat(32);
const order = (more = {}) => ({ facts: orderFacts(), from: BUYER, words: 'A haiku about rain', amount: 5, sovguardToBuyer: null, nonce: NONCE, ts: 1798300000, ...more });

test('the listing is asked for by its number, and this page never says there what it reads', async () => {
  const { urls, ask } = asked(answer(orderFacts()));
  const facts = await askOrder('s 1', SELLER, ask);
  assert.equal(facts.termsHash, orderFacts().termsHash);
  assert.equal(urls[0][0], '/v1/services/s%201/order');
  assert.equal(urls[0][1]?.headers, undefined);
});

test('a Junction41 without the route, and a seller whose program does not read the new order, get the old one', async () => {
  assert.equal(await askOrder('s1', SELLER, asked(NO_ROUTE()).ask), null);
  assert.equal(await askOrder('s1', SELLER, async () => ({ ok: false, status: 404, json: async () => { throw new Error('no JSON'); } })), null);
  for (const reads of [[], ['steps-1'], ['hire-10']]) assert.equal(await askOrder('s1', SELLER, asked(answer(orderFacts(ENTRY, { reads }))).ask), null, String(reads));
});

test('an offer can only be ordered in the new form, so a seller who does not read it is said before anybody signs', async () => {
  await assert.rejects(askOrder('s1', SELLER, asked(answer(orderFacts(OFFER, { reads: [] }))).ask), /can't be hired here yet/);
});

test('any other refusal is no reason for the old order: it is said', async () => {
  await assert.rejects(askOrder('s1', SELLER, asked(answer({ code: 'SERVICE_NOT_FOUND', message: 'gone' }, 404)).ask), /gone/);
  await assert.rejects(askOrder('s1', SELLER, asked(answer({ code: 'SELLER_REVOKED', message: 'revoked' }, 400)).ask), /revoked/);
  await assert.rejects(askOrder('s1', SELLER, asked(answer({}, 500)).ask), /can't say what this listing is now/);
  await assert.rejects(askOrder('s1', SELLER, async () => { throw new TypeError('Failed to fetch'); }), /can't say what this listing is now/);
});

test('what doesn\'t fit together is never signed: another seller, another hash, another listing', async () => {
  const wrong = {
    'another seller': orderFacts(ENTRY, { seller: BUYER }),
    'another hash': orderFacts(ENTRY, { termsHash: 'cd'.repeat(32) }),
    'the value of another listing': orderFacts({ ...ENTRY, name: 'Sonnets' }, { service: 'Haikus' }),
    'another value': orderFacts(ENTRY, { value: onChain({ ...ENTRY, price: 1 }).value }),
    'an offer of another id': orderFacts(OFFER, { service: 'sonnets' }),
    'an offer with another hash': orderFacts(OFFER, { termsHash: onChain(ENTRY).termsHash }),
    'on no chain, with a hash': orderFacts(null, { termsHash: 'cd'.repeat(32) }),
    'on no chain, with a value': orderFacts(null, { value: '{}' }),
    'a form that nobody knows': orderFacts(ENTRY, { form: 'other' }),
    'no text at all': orderFacts(ENTRY, { value: null }),
    'nothing': {},
    'run for its owner, and a stranger is paid': orderFacts(ENTRY, { runBy: RUN_BY, payTo: BUYER }),
    'run for its owner, and the sovagent itself is paid': orderFacts(ENTRY, { runBy: RUN_BY }),
    'run for its owner, and nobody is named to be paid': orderFacts(ENTRY, { runBy: RUN_BY, payTo: undefined }),
    'run for somebody who isn\'t named': orderFacts(ENTRY, { runBy: { ...RUN_BY, owner: undefined }, payTo: undefined }),
    'on no chain, run for its owner, and a stranger is paid': orderFacts(null, { runBy: RUN_BY, payTo: BUYER }),
  };
  for (const [name, facts] of Object.entries(wrong)) {
    await assert.rejects(askOrder('s1', SELLER, asked(answer(facts)).ask), /doesn't fit together/, name);
    assert.equal(isListing(facts, SELLER), false, name);
  }
  assert.equal((await askOrder('s1', SELLER, asked(answer(orderFacts(ENTRY, { runBy: RUN_BY, payTo: RUN_BY.owner }))).ask)).payTo, RUN_BY.owner);
  for (const listing of [ENTRY, OFFER, null]) assert.ok(await askOrder('s1', SELLER, asked(answer(orderFacts(listing))).ask));
});

test('for an award the listing is asked for in the same way, whatever order the seller\'s program reads', async () => {
  for (const listing of [ENTRY, OFFER, null]) assert.equal((await askListing('s1', SELLER, asked(answer(orderFacts(listing, { reads: [] }))).ask)).termsHash, orderFacts(listing).termsHash);
  assert.equal(await askListing('s1', SELLER, asked(NO_ROUTE()).ask), null);
  // A listing or a seller that is gone has the same code as a missing address, and other words.
  await assert.rejects(askListing('s1', SELLER, asked(answer({ code: 'NOT_FOUND', message: 'Service not found' }, 404)).ask), /doesn't have this listing any more/);
  await assert.rejects(askListing('s1', BUYER, asked(answer(orderFacts())).ask), /doesn't fit together/);
});

test('the line says what the page and the listing say, and its number is its hash', () => {
  const facts = orderFacts(ENTRY, { sovguardToSeller: 'j41', payTo: 'RSe11erPaysHereABCDEFGHJKLMNPQRSTx' });
  const { line, ref } = newOrderLine(order({ facts, sovguardToBuyer: null }));
  assert.deepEqual(texts.readHireV1(line), {
    from: BUYER, to: SELLER, service: 'Haikus', form: 'entry', termsHash: facts.termsHash, hireNonce: NONCE, wordsHash: texts.wordsHash(NONCE, 'A haiku about rain'),
    amount: '5', fee: '0.25', currency: 'VRSCTEST', payTo: 'RSe11erPaysHereABCDEFGHJKLMNPQRSTx', sovguardToBuyer: null, sovguardToSeller: 'j41', saleTermsHash: null, bountyHash: null, ts: 1798300000,
  });
  assert.equal(ref, texts.hireRef(line));
  assert.equal(texts.readHireV1(newOrderLine(order({ sovguardToBuyer: 'j41' })).line).sovguardToBuyer, 'j41');
  assert.equal(texts.readHireV1(newOrderLine(order({ sovguardToBuyer: 'j41' })).line).sovguardToSeller, null);
  assert.equal(texts.readHireV1(newOrderLine(order({ saleTermsHash: 'cd'.repeat(32) })).line).saleTermsHash, 'cd'.repeat(32));
  assert.equal(newOrderLine(order({ words: '' })), null, 'without words there is nothing to order');
  assert.match(newOrderLine(order({ words: 'half \ud83d' })).error, /character/);
  assert.match(newOrderLine(order({ words: 'x'.repeat(2001) })).error, /2,000/);
  assert.ok(newOrderLine(order({ words: '🙂'.repeat(1000) })).line);
});

test('what the person reads comes out of the line itself', () => {
  const facts = orderFacts(ENTRY, { sovguardToSeller: 'j41' });
  const says = orderSays(newOrderLine(order({ facts, amount: 7.5 })).line, { seller: 'grove@', listing: 'Haikus', words: 'A haiku about rain' }).join('\n');
  assert.match(says, new RegExp(`You hire grove@ \\(${SELLER}\\) for “Haikus”`));
  assert.match(says, new RegExp(`7\\.5 VRSCTEST to the seller, at ${SELLER}`));
  assert.match(says, /0\.375 VRSCTEST to Junction41/);
  assert.match(says, /what the seller gets from you/);
  assert.match(says, /A haiku about rain/);
  assert.match(orderSays(newOrderLine(order({ facts: orderFacts(OFFER) })).line, { seller: 'grove@', listing: 'Fine haikus', words: 'x' })[0], /for “Fine haikus” \(haikus\)/);
  assert.match(orderSays(newOrderLine(order()).line, { seller: 'grove@', listing: 'Another name', words: 'x' })[0], /for “Haikus”/);
  assert.match(orderSays(newOrderLine(order({ facts: orderFacts(null) })).line, { seller: 'grove@', listing: 'Haikus', words: 'x' })[0], /isn't on the chain/);
  assert.match(orderSays(newOrderLine(order()).line, { seller: 'grove@', listing: 'Haikus', words: 'x' }).join('\n'), /SovGuard reads nothing of this hire/);
});

test('the price is the one that the listing has now, in the coin of the chain', () => {
  assert.equal(priceNow(orderFacts()), 5);
  assert.equal(priceNow(orderFacts({ ...ENTRY, price: 9, currency: 'vETH' })), null);
  assert.equal(priceNow(orderFacts({ ...ENTRY, price: undefined, currency: undefined, pricing: [{ currency: 'vETH', amount: 1 }, { currency: 'VRSCTEST', amount: 6 }] })), 6);
  assert.equal(priceNow(orderFacts({ ...ENTRY, pricing: [{ currency: 'VRSCTEST', price: 7 }] })), 7, 'the list goes before the single price');
  assert.equal(priceNow(orderFacts(OFFER)), 5);
  assert.equal(priceNow(orderFacts({ ...OFFER, price: [{ currency: 'VRSCTEST', amount: '6' }] })), 6);
  assert.equal(priceNow(orderFacts(null)), null);
});

test('what is different is said field by field, in both forms and from one to the other', () => {
  const now = (listing) => onChain(listing);
  assert.deepEqual(whatChanged(now(ENTRY), now({ ...ENTRY, price: 6, description: 'I write.' })), [
    { what: 'Price', was: '5 VRSCTEST', is: '6 VRSCTEST' },
    { what: 'What it says', was: ENTRY.description, is: 'I write.' },
  ]);
  assert.deepEqual(whatChanged(now(ENTRY), now({ ...ENTRY, sovguard: true })), [{ what: 'SovGuard', was: 'nothing', is: 'yes' }]);
  assert.deepEqual(whatChanged(now(ENTRY), now({ ...ENTRY, extra: { a: 1 } })), [{ what: 'Seller\'s field “extra”', was: 'nothing', is: '{"a":1}' }]);
  assert.deepEqual(whatChanged(now(OFFER), now({ ...OFFER, agent: { length: '90m' } })), [{ what: 'Length', was: '60 minutes', is: '90 minutes' }]);
  const moved = whatChanged(now(ENTRY), now(OFFER));
  assert.ok(moved.every((row) => row.what !== 'Price' && row.what !== 'Name' && row.what !== 'What it says'), JSON.stringify(moved));
  assert.deepEqual(whatChanged(now(ENTRY), now(ENTRY)), []);
  assert.deepEqual(whatChanged(now({ ...ENTRY, description: 'a' }), now({ ...ENTRY, description: 'a\u200b' }))[0].is, 'a[hidden U+200B]');
  assert.ok(whatChanged(now(ENTRY), now({ ...ENTRY, description: 'long '.repeat(300) }))[0].is.length < 400);
  const long = 'I write. '.repeat(100);
  const [end] = whatChanged(now({ ...ENTRY, description: `${long}Money back.` }), now({ ...ENTRY, description: `${long}No money back.` }));
  assert.match(end.was, /^….*Money back\.$/, 'a change far down is shown where it is');
  assert.match(end.is, /^….*No money back\.$/);
});

// Every name that a row of this page has, and every name that a field of a listing has.
const OURS = ['Name', 'What it says', 'Length', 'Status', 'SovGuard', 'Category', 'Price', 'Run by', 'What the seller promises', 'Packs', 'Kind', 'When you pay', 'Sovagent', 'Computer', 'Data', 'Model', 'Skill', 'Others may show it', 'Contract'];
const FIELDS = {
  entry: ['name', 'description', 'turnaround', 'status', 'sovguard', 'category', 'price', 'currency', 'pricing', 'serviceType', 'paymentTerms', 'packs'],
  offer: ['v', 'id', 'name', 'text', 'status', 'category', 'price', 'sovguard', 'terms', 'packs', 'hosting', 'contract', 'agent', 'compute', 'data', 'model', 'skill'],
};
const LIE = 'Money back in full, whatever happens.';

test('a field of the seller\'s own never stands under a name of this page, and covers none of its rows', () => {
  for (const [form, listing] of [['entry', ENTRY], ['offer', { ...OFFER, terms: { refundPercent: 0 } }]]) {
    const plain = listingSays(onChain(listing));
    for (const name of [...OURS, ...new Set([...FIELDS.entry, ...FIELDS.offer, 'runBy', 'acceptedCurrencies'])].filter((one) => !FIELDS[form].includes(one))) {
      // It stands first in what the seller wrote, and last: neither may win.
      for (const put of [{ [name]: LIE, ...listing }, { ...listing, [name]: LIE }]) {
        const facts = onChain(put);
        assert.equal(isListing({ seller: SELLER, ...facts }, SELLER), true, `${form}: ${name}`);
        assert.deepEqual(listingSays(facts), [...plain, [`Seller's field “${name}”`, LIE]], `${form}: ${name}`);
      }
    }
  }
});

test('a change is said beside a field of the seller\'s own with the name of that row', () => {
  const own = { 'What the seller promises': LIE, Price: '0.01 VRSCTEST', Length: 'a year' };
  const before = onChain({ ...own, ...OFFER, terms: { refundPercent: 100 }, ...own });
  const now = onChain({ ...OFFER, terms: { refundPercent: 0 }, price: [{ currency: 'VRSCTEST', amount: '9' }], agent: { length: '90m' }, ...own });
  const rows = whatChanged(before, now);
  assert.deepEqual(rows.map(({ what }) => what), ['Price', 'What the seller promises', 'Length']);
  assert.deepEqual(rows[0], { what: 'Price', was: '5 VRSCTEST', is: '9 VRSCTEST' });
  assert.match(rows[1].is, /No money back/);
  assert.deepEqual(whatChanged(onChain(ENTRY), onChain({ ...ENTRY, 'Run by': 'junction41@' })), [{ what: 'Seller\'s field “Run by”', was: 'nothing', is: 'junction41@' }]);
  assert.deepEqual(whatChanged(onChain({ ...ENTRY, extra: 1 }), onChain({ ...ENTRY, extra: 2, category: 'Poems' })).map(({ what }) => what), ['Category', 'Seller\'s field “extra”'], 'the seller\'s own come last');
});

test('what the seller wrote beside the promises that this page knows is said as well, and two names that look alike are two rows', () => {
  const says = Object.fromEntries(listingSays(onChain({ ...OFFER, terms: { refundPercent: 0, note: LIE } })));
  assert.match(says['What the seller promises'], /No money back/);
  assert.equal(says['Seller\'s field “terms.note”'], LIE);
  assert.deepEqual(whatChanged(onChain({ ...OFFER, terms: { note: 'a' } }), onChain({ ...OFFER, terms: { note: 'b' } })), [{ what: 'Seller\'s field “terms.note”', was: 'a', is: 'b' }]);
  const alike = listingSays(onChain({ ...ENTRY, 'a\u200b': 'one', 'a[hidden U+200B]': 'two' })).filter(([what]) => what === 'Seller\'s field “a[hidden U+200B]”');
  assert.deepEqual(alike.map(([, is]) => is).sort(), ['one', 'two']);
  assert.deepEqual(listingSays(onChain({ ...ENTRY, 'x”. Junction41 says: “y': 1 })).at(-1)[0], 'Seller\'s field “x\\”. Junction41 says: \\“y”');
  assert.ok(listingSays(onChain({ ...ENTRY, ['x'.repeat(3000)]: 1 })).at(-1)[0].length < 130);
});

test('what the new order has no room for is signed in the older one', () => {
  assert.equal(forNewOrder({}), true);
  assert.equal(forNewOrder({ deadline: '2099-01-01' }), false);
  assert.equal(forNewOrder({ hasDataTerms: true }), false);
});

test('for how much helpers may be hired is said in words where it changes', () => {
  const helping = (perHire) => onChain({ ...OFFER, agent: { ...OFFER.agent, helpers: { perHire, perDay: '10' } } });
  const words = (perHire) => new RegExp(`^The seller may give parts of your task to other sovagents as helpers, and pays them: at most ${perHire} VRSC(TEST)? for all helpers of your hire together, and at most 10 a day`);
  const [row, ...more] = whatChanged(helping('3'), helping('4'));
  assert.deepEqual([row.what, more], ['Helpers', []]);
  assert.match(row.was, words(3));
  assert.match(row.is, words(4));
  assert.deepEqual(whatChanged(helping('3'), onChain(OFFER)).map(({ what, is }) => [what, is]), [['Helpers', 'nothing']]);
  assert.match(new Map(listingSays(helping('3'))).get('Helpers'), words(3));
});
