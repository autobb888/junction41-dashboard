import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NATIVE_CURRENCY } from './currency.js';
import { conditionFromText, hireCurrencies, listingPriceIn, roundedNumbers, searchText } from './hirePrice.js';

// Byte-identical copy of the SDK's test/fixtures/dataset-terms-goldens.json (the backend and the dispatcher keep the same one).
const goldens = JSON.parse(readFileSync(new URL('../test-fixtures/dataset-terms-goldens.json', import.meta.url), 'utf8'));

// Byte-identical copy of the backend's test/fixtures/listing-price-vectors.json (the dispatcher keeps the same one).
const prices = JSON.parse(readFileSync(new URL('../test-fixtures/listing-price-vectors.json', import.meta.url), 'utf8'));

test('what a listing asks in one currency: the same rule as the backend, case by case', () => {
  assert.equal(prices.cases.length, 26);
  for (const { what, listing, currency, expect } of prices.cases) {
    const got = listingPriceIn({ price: listing.price, currency: listing.currency, acceptedCurrencies: listing.list }, currency);
    assert.deepEqual(got, typeof expect === 'number' ? { ok: true, price: expect } : { ok: false, why: expect }, what);
  }
});

test('the currencies of the form: each once, with its own price or why it has none', () => {
  const list = (...pairs) => pairs.map(([currency, price]) => ({ currency, price }));
  assert.deepEqual(hireCurrencies({ price: 5, currency: 'USDT', acceptedCurrencies: list(['USDT', 5], ['VRSC', 0], ['VRSCTEST', 0]) }),
    [{ currency: 'USDT', ok: true, price: 5 }, { currency: 'VRSC', ok: false, why: 'unset' }]);
  assert.deepEqual(hireCurrencies({ price: 0.5, currency: 'VRSCTEST', acceptedCurrencies: list(['VRSCTEST', 0.5], ['VRSCTEST', 0.5]) }), [{ currency: 'VRSCTEST', ok: true, price: 0.5 }]);
  assert.deepEqual(hireCurrencies({ price: 0, currency: 'VRSCTEST' }), [{ currency: 'VRSCTEST', ok: true, price: 0 }]);
  assert.deepEqual(hireCurrencies(undefined), [{ currency: NATIVE_CURRENCY, ok: true, price: 0 }]);
});

test('what you type becomes a value of the type the column has', () => {
  const [color, variety, weight, organic] = goldens.records['orchard-2026'].fields;
  assert.deepEqual(conditionFromText({ op: 'eq', text: 'red' }, color), { ok: true, condition: { field: 'color', op: 'eq', value: 'red' } });
  assert.deepEqual(conditionFromText({ op: 'contains', text: ' Pink ' }, variety).condition.value, 'Pink');
  for (const [text, value] of [['150', 150], ['151,5', 151.5], ['151.5', 151.5], ['-3', -3], ['0,25', 0.25], [',5', 0.5]]) {
    assert.deepEqual(conditionFromText({ op: 'gte', text }, weight).condition, { field: 'weight_g', op: 'gte', value }, text);
  }
  for (const text of ['', '  ', '1.000,5', '1,000,000', '12 kg', 'NaN', 'Infinity', '0x10', '1e5']) {
    const got = conditionFromText({ op: 'gte', text }, weight);
    assert.equal(got.ok, false, text);
    assert.match(got.message, /weight_g/);
  }
  assert.equal(conditionFromText({ op: 'eq', text: 'false' }, organic).condition.value, false);
  assert.equal(conditionFromText({ op: 'eq', text: '' }, organic).ok, false);
  assert.deepEqual(conditionFromText({ op: 'in', texts: ['150', '', '151,5'] }, weight).condition.value, [150, 151.5]);
  assert.equal(conditionFromText({ op: 'in', texts: ['', ' '] }, weight).ok, false);
});

// ── Fix round 1 ─────────────────────────────────────────────────────────────
const TEXT = { name: 'variety', type: 'string' };
const WEIGHT = { name: 'weight_g', type: 'number' };

test('a comma before exactly three digits is asked about: it can be a decimal or a thousands mark', () => {
  assert.match(conditionFromText({ op: 'gte', text: '1,234' }, WEIGHT).message, /weight_g.*1\.234 or 1234/);
  assert.match(conditionFromText({ op: 'in', texts: ['5', '-12,500'] }, WEIGHT).message, /-12\.500 or -12500/);
  // These can be read in one way only.
  for (const [text, value] of [['0,125', 0.125], ['1,25', 1.25], ['1,2345', 1.2345], ['1234,567', 1234.567], ['1.234', 1.234]]) {
    assert.equal(conditionFromText({ op: 'gte', text }, WEIGHT).condition?.value, value, text);
  }
});

test('a character nobody can see is refused in typed text, and named; one that a script needs is not', () => {
  for (const bad of ['re​d', 'red‮', '﻿red', 're­d']) {
    assert.match(conditionFromText({ op: 'eq', text: bad }, TEXT).message, /variety has a hidden character/, escape(bad));
    assert.match(conditionFromText({ op: 'in', texts: ['green', bad] }, TEXT).message, /hidden character/);
    assert.match(searchText(bad).message, /hidden character/);
  }
  assert.equal(conditionFromText({ op: 'eq', text: 'می‌خواهم' }, TEXT).condition.value, 'می‌خواهم');
});

test('a run of spaces, or a space of another kind, is sent as one ordinary space', () => {
  assert.equal(conditionFromText({ op: 'eq', text: ' pink  lady ' }, TEXT).condition.value, 'pink lady');
  assert.deepEqual(searchText('Pink  lady'), { ok: true, text: 'pink lady' });
});

test("a seller's value with a space at its end can be chosen as it is", () => {
  const pier = { name: 'pier', type: 'enum', values: ['lock', 'lock ', 'north  pier'] };
  assert.equal(conditionFromText({ op: 'eq', text: 'lock ' }, pier).condition.value, 'lock ');
  assert.deepEqual(conditionFromText({ op: 'in', texts: ['lock ', 'north  pier'] }, pier).condition.value, ['lock ', 'north  pier']);
  assert.equal(conditionFromText({ op: 'eq', text: '' }, pier).ok, false);
});

test('a question that ends with a full stop is told so', () => {
  const r = searchText('red apples.');
  assert.equal(r.ok, false);
  assert.match(r.message, /ends with a letter, a number, \? or !, not a full stop/);
});

// ── Fix round 2 ─────────────────────────────────────────────────────────────
test("an empty value in a seller's fixed list is not a choice: it looks like nothing was chosen", () => {
  const pier = { name: 'pier', type: 'enum', values: ['', 'lock'] };
  for (const c of [{ op: 'eq', text: '' }, { op: 'in', texts: [''] }, { op: 'in', texts: ['lock', ''] }]) {
    const got = conditionFromText(c, pier);
    assert.equal(got.ok, false, JSON.stringify(c));
    assert.match(got.message, /value.*pier/);
  }
  assert.equal(conditionFromText({ op: 'in', texts: ['lock'] }, pier).ok, true);
});

test('a number with more digits than can be kept is named, with the number it is read as', () => {
  const says = (text, op = 'gte') => roundedNumbers({ op, text }, WEIGHT);
  assert.deepEqual(says('12345678901234567890'), [{ typed: '12345678901234567890', read: '12345678901234567000' }]);
  assert.deepEqual(says('9007199254740993'), [{ typed: '9007199254740993', read: '9007199254740992' }]);
  assert.deepEqual(says('0,12345678901234567890'), [{ typed: '0,12345678901234567890', read: '0.12345678901234568' }]);
  assert.deepEqual(says('150\n-9007199254740993\n\n2,5', 'in'), [{ typed: '-9007199254740993', read: '-9007199254740992' }]);
  for (const text of ['150', '-3', '2,50', '007', ',5', '0.1', '9007199254740992', `1${'0'.repeat(30)}`, `0.${'0'.repeat(20)}1`, '-0', '0.00', '', 'heavy', '9'.repeat(400)]) assert.deepEqual(says(text), [], text);
  assert.deepEqual(roundedNumbers({ op: 'eq', text: '12345678901234567890' }, TEXT), [], 'a text is kept as it is');
  assert.deepEqual(roundedNumbers({ op: 'eq', text: '12345678901234567890' }, undefined), [], 'a column that is gone');
  assert.equal(conditionFromText({ op: 'eq', text: '12345678901234567890' }, WEIGHT).condition.value, Number('12345678901234567890'));
  assert.match(conditionFromText({ op: 'eq', text: '9'.repeat(400) }, WEIGHT).message, /weight_g.*too large/);
});
