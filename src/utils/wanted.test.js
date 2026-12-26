// "Data wanted": the shared rules against the SDK's examples, what a person types, and what people read of a card.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sha256 } from '@noble/hashes/sha2.js';
import { loadModule } from '../test-utils/loadModule.js';

const EXAMPLES = JSON.parse(readFileSync(new URL('../test-fixtures/wanted-cards.json', import.meta.url), 'utf8'));
const { cardHash, checkWantedCard, fitOf, WANTED_REPORTS } = await loadModule('sovdata/shared/index.ts');
const { cardFacts, countryName, emptyCard, fitLines, readCard, REASONS } = await loadModule('utils/wanted.js');

test('a card has the same verdict, hash and fit here as in the SDK', () => {
  for (const { name, card, read, hash } of EXAMPLES.right) {
    assert.deepEqual(checkWantedCard(card), { ok: true, card: read }, name);
    assert.equal(cardHash(read, { sha256 }), hash, name);
  }
  for (const { name, card, field, message } of EXAMPLES.wrong) assert.deepEqual(checkWantedCard(card), { ok: false, field, message }, name);
  for (const { name, card, dataset, day, fit } of EXAMPLES.fits) assert.deepEqual(fitOf(checkWantedCard(card).card, dataset, { day, coin: EXAMPLES.coin }), fit, name);
});

const typed = (over = {}) => ({ ...emptyCard(), topic: 'Prices of e-bikes', columns: [{ id: 1, name: 'model', type: 'string' }], maxPrice: '0.01', rows: '1000', ...over });

test('what is typed becomes the card, with the slips of typing mended', () => {
  const { card } = readCard(typed({
    topic: '  Prices  of e-bikes ', country: 'DE', place: ' Berlin ', maxPrice: ' 00.0100 ', freshDays: '90',
    columns: [{ id: 1, name: ' model ', type: 'string' }, { id: 2, name: '', type: 'number' }, { id: 3, name: 'price_eur', type: 'number' }],
  }));
  assert.deepEqual(card, {
    topic: 'Prices of e-bikes', country: 'DE', place: 'Berlin', placeFrom5: true, freshDays: 90, maxPrice: '0.01', rows: 1000,
    columns: [{ name: 'model', type: 'string' }, { name: 'price_eur', type: 'number' }],
  });
  assert.equal(readCard(typed()).card.placeFrom5, false, 'without a place there is nothing to hide');
  assert.equal(readCard(typed({ place: 'Berlin', placeFrom5: false })).card.placeFrom5, false);
  for (const [text, is] of [['.5', '0.5'], ['10', '10'], ['1.50', '1.5'], ['2.0', '2']]) assert.equal(readCard(typed({ maxPrice: text })).card.maxPrice, is);
});

test('what is wrong is said in words for people, with its field', () => {
  for (const [over, field, says] of [
    [{ topic: ' ' }, 'topic', /1 to 80 characters/], [{ maxPrice: '' }, 'maxPrice', /^Write a price like 0\.01/], [{ maxPrice: '0,5' }, 'maxPrice', /with a point/],
    [{ maxPrice: '0' }, 'maxPrice', /0\.0001/], [{ rows: '1,000' }, 'rows', /^Write a whole number from 1 to 20,000, without/], [{ rows: '' }, 'rows', /whole number/],
    [{ freshDays: '0' }, 'freshDays', /1 to 3,650, or leave it empty/], [{ columns: [{ id: 1, name: ' ', type: 'string' }] }, 'columns', /^Name at least one column/],
    [{ columns: [{ id: 1, name: 'a b', type: 'string' }, { id: 2, name: 'A_B', type: 'string' }] }, 'columns', /twice/],
  ]) {
    const read = readCard(typed(over));
    assert.equal(read.field, field, JSON.stringify(over));
    assert.match(read.message, says);
    assert.doesNotMatch(read.message, /maxPrice|freshDays|placeFrom5/);
  }
});

test('every reason for a report has its words, in the order of the rules', () => {
  assert.deepEqual(REASONS.map(([reason]) => reason), [...WANTED_REPORTS]);
});

const card = { country: 'DE', place: null, placeHidden: true, maxPrice: '0.01', currency: 'VRSCTEST', rows: 1000, freshDays: 90, asked: 12, askedBought: 4, columns: [{ name: 'a', type: 'string' }, { name: 'b', type: 'number' }] };
const facts = (over) => Object.fromEntries(cardFacts({ ...card, ...over }));

test('a card is told in plain words', () => {
  assert.deepEqual(facts({}), {
    Where: 'Germany. The place shows once 5 of those who ask have bought here before.', Pays: 'up to 0.01 VRSCTEST for a row', Rows: '1,000', Age: 'at most 90 days',
    Asked: 'by 12 people, 4 of them have bought here before',
  });
  assert.equal(facts({ place: 'Berlin', placeHidden: false }).Where, 'Germany, Berlin');
  assert.equal(facts({ country: 'world', placeHidden: false }).Where, 'Anywhere');
  assert.equal(facts({ freshDays: null }).Age, 'any');
  assert.equal(facts({ freshDays: 1 }).Age, 'at most 1 day');
  assert.equal(facts({ asked: 1, askedBought: 0 }).Asked, 'by 1 person');
  assert.equal(facts({ asked: 1, askedBought: 1 }).Asked, 'by 1 person who has bought here before');
  assert.equal(countryName('CI'), 'Côte d’Ivoire');
});

test('how well a dataset fits is told line by line', () => {
  const fit = { columns: 2, missing: [], price: 'fits', age: 'fits', date: '2026-12-01', rows: 'fits', points: 23 };
  const lines = (over, on = card) => fitLines({ ...fit, ...over }, on).map(({ ok, text }) => `${ok ? '+' : '-'} ${text}`);
  assert.deepEqual(lines({}), ['+ Has both columns', '+ The price fits', '+ New enough: Dec 1, 2026', '+ Enough rows']);
  assert.deepEqual(lines({ columns: 1, missing: ['b'], price: 'higher', age: 'older', rows: 'fewer' }), ['- Has 1 of 2 columns, not b', '- Costs more than asked', '- Older than asked: Dec 1, 2026', '- Fewer rows than asked']);
  assert.deepEqual(lines({ price: 'other currency', age: 'unknown', date: null }).slice(1, 3), ['- Priced in another currency', '- Doesn’t say how old it is']);
  assert.deepEqual(lines({}, { ...card, freshDays: null }).slice(2, 3), ['+ From Dec 1, 2026']);
  assert.deepEqual(lines({ date: null }, { ...card, freshDays: null }).length, 3, 'no age asked for and none known: nothing to say');
  assert.deepEqual(lines({ columns: 3 }, { ...card, columns: [1, 2, 3] })[0], '+ Has all 3 columns');
  assert.deepEqual(lines({ columns: 1 }, { ...card, columns: [1] })[0], '+ Has the column');
});
