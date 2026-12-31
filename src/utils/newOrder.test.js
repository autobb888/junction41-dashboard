import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from '../test-utils/loadModule.js';
import { ENTRY, OFFER, onChain, orderFacts } from '../test-utils/orders.js';

const { listingSays, priceNow, whatChanged } = await loadModule('utils/newOrder.js');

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

test("of helpers neither the listing nor a change of it says anything: only an order that can allow some speaks of them, by itself", () => {
  const helping = (perHire, agent = OFFER.agent) => onChain({ ...OFFER, agent: { ...agent, helpers: { perHire, perDay: '10' } } });
  assert.deepEqual(whatChanged(helping('3'), helping('4')), []);
  assert.deepEqual(whatChanged(helping('3'), onChain(OFFER)), []);
  assert.deepEqual(whatChanged(helping('3'), helping('4', { length: '90m' })).map(({ what }) => what), ['Length']);
  assert.doesNotMatch(JSON.stringify(listingSays(helping('3'))), /helper/i);
  assert.match(JSON.stringify(listingSays(onChain({ ...OFFER, agent: { ...OFFER.agent, helpers: { perHire: '3' } } }))), /helpers.*perHire/, 'what is no such pair of sums stands as the seller wrote it');
});
