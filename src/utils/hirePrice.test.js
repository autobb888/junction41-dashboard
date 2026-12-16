import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  conditionFromText, datasetAmount, datasetQuestionTerms, datasetTermsFromFields, datasetV2Terms, listedHirePrice, priceOfRows, rowsForAmount,
} from './hirePrice.js';

// Byte-identical copy of the backend's test/fixtures/dataset-terms-goldens.json (the dispatcher keeps the same one).
const goldens = JSON.parse(readFileSync(new URL('../test-fixtures/dataset-terms-goldens.json', import.meta.url), 'utf8'));
// What the server does with the terms it is sent: keys in order, then sha256. The site itself never builds these bytes.
const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical).join(',')}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`
    : JSON.stringify(v));
const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const build = ({ record, input }) => datasetV2Terms({
  datasetId: goldens.records[record].datasetId, fields: goldens.records[record].fields, conditions: input.where, q: input.q,
});

test('a currency price of 0 uses the listing price', () => {
  assert.equal(listedHirePrice({ price: 0.0001 }, { price: 0 }), 0.0001);
  assert.equal(listedHirePrice({ price: 0.001 }, { price: 0.01 }), 0.01);
  assert.equal(listedHirePrice({ price: 0 }, { price: 0 }), 0);
});

test('a dataset hire names at least one row filter', () => {
  assert.equal(datasetTermsFromFields({}).ok, false);
  assert.deepEqual(datasetTermsFromFields({ color: 'Red' }), { ok: true, terms: { color: 'red' } });
  assert.equal(datasetTermsFromFields({ color: 'red apples' }).ok, false);
});

test('a SovData question is a real sentence, not a 10 character box', () => {
  assert.deepEqual(datasetQuestionTerms('Which apples are red?'), {
    ok: true,
    terms: { q: 'which apples are red?' },
  });
  assert.deepEqual(datasetQuestionTerms('Red Delicious'), { ok: true, terms: { q: 'red delicious' } });
  const long = `a${'b'.repeat(198)}?`;
  assert.equal(long.length, 200);
  assert.equal(datasetQuestionTerms(long).ok, true);
  assert.equal(datasetQuestionTerms(`${long}x`).ok, false);
  assert.equal(datasetQuestionTerms('Paid rows from this listing.').ok, false);
});

test('hirePrice.js builds v2 terms whose canonical string and sha256 equal the golden', () => {
  assert.equal(goldens.v2.length, 10);
  for (const golden of goldens.v2) {
    const built = build(golden);
    assert.equal(built.ok, true, `${golden.name}: ${built.message}`);
    assert.equal(canonical(built.terms), golden.canonical, golden.name);
    assert.equal(sha256(canonical(built.terms)), golden.hash, golden.name);
  }
});

test('what the server refuses is refused here first, in words', () => {
  // These four cannot be written with this form: it names the dataset itself and copies only field, op and value.
  const notWritable = ['an unknown key on a condition', 'an unknown top-level key', 'a dataset other than the record', 'v1 terms on a catalog dataset'];
  const rest = goldens.v2Refused.filter((g) => !notWritable.includes(g.name));
  assert.equal(rest.length, goldens.v2Refused.length - 4);
  for (const golden of rest) {
    const built = build(golden);
    assert.equal(built.ok, false, golden.name);
    assert.ok(built.message.length > 10 && !/undefined|datasetTerms|VALIDATION/.test(built.message), `${golden.name}: ${built.message}`);
  }
});

test('terms too long for the server are refused here, not after the wallet opens', () => {
  const fields = [{ name: 'note', type: 'string' }];
  const long = (n) => ({ field: 'note', op: 'in', value: Array.from({ length: 32 }, (_, i) => `${i}`.padEnd(n, 'é')) });
  assert.equal(datasetV2Terms({ datasetId: 'x', fields, conditions: [long(100)] }).ok, true);
  assert.match(datasetV2Terms({ datasetId: 'x', fields, conditions: [long(130)] }).message, /too long/);
});

test('a legacy dataset hires with legacy terms', () => {
  assert.deepEqual(datasetQuestionTerms('Which apples are red?').terms, goldens.v1.find((g) => g.name === 'a real question').input);
});

test('what you type becomes a value of the type the column has', () => {
  const [color, variety, weight, organic] = goldens.records['orchard-2026'].fields;
  assert.deepEqual(conditionFromText({ op: 'eq', text: 'red' }, color), { ok: true, condition: { field: 'color', op: 'eq', value: 'red' } });
  assert.deepEqual(conditionFromText({ op: 'contains', text: ' Pink ' }, variety).condition.value, 'Pink');
  for (const [text, value] of [['150', 150], ['151,5', 151.5], ['151.5', 151.5], ['-3', -3], ['0,25', 0.25], [',5', 0.5]]) {
    assert.deepEqual(conditionFromText({ op: 'gte', text }, weight).condition, { field: 'weight_g', op: 'gte', value }, text);
  }
  for (const text of ['', '  ', '1.000,5', '1,000,000', '12 kg', 'NaN', 'Infinity', '0x10', '1e5', '12345678901234567890']) {
    const got = conditionFromText({ op: 'gte', text }, weight);
    assert.equal(got.ok, false, text);
    assert.match(got.message, /weight_g/);
  }
  assert.equal(conditionFromText({ op: 'eq', text: 'false' }, organic).condition.value, false);
  assert.equal(conditionFromText({ op: 'eq', text: '' }, organic).ok, false);
  assert.deepEqual(conditionFromText({ op: 'in', texts: ['150', '', '151,5'] }, weight).condition.value, [150, 151.5]);
  assert.equal(conditionFromText({ op: 'in', texts: ['', ' '] }, weight).ok, false);
});

test('an amount can be written with a comma or a point, and buys whole rows at the exact price', () => {
  const pays = (text, unit = '0.0001') => datasetAmount(text, unit);
  assert.deepEqual(pays('0,05'), { ok: true, amount: 0.05, rows: 500 });
  assert.deepEqual(pays(' 0.05 '), { ok: true, amount: 0.05, rows: 500 });
  // Binary fractions would lose a row here: 0.3 / 0.1 is 2.9999999999999996.
  assert.equal(pays('0.3', '0.1').rows, 3);
  assert.equal(pays('0.0007', '0.0001').rows, 7);
  assert.equal(pays('0.0199', '0.005').rows, 3);
  assert.equal(rowsForAmount(0.3, '0.1'), 3);
  assert.equal(rowsForAmount('0.05000000', '0.0001'), 500);
  for (const unit of [null, '', '0', 'free', -1]) assert.equal(rowsForAmount(1, unit), null, String(unit));
});

test('an amount the server would refuse is refused before anything is signed, in words', () => {
  const says = (text, unit = '0.01') => { const r = datasetAmount(text, unit, 'VRSCTEST'); assert.equal(r.ok, false, text); return r.message; };
  for (const text of ['', 'ten', '1.000,5', '-1', '1,2,3', '1e3']) assert.match(says(text), /like 0\.25 or 0,25/);
  assert.match(says('0.00015', '0.0001'), /at most 4 decimals/);
  assert.match(says('0'), /at least 0\.01 VRSCTEST, the price of one row/);
  assert.match(says('0.0099'), /at least 0\.01 VRSCTEST, the price of one row/);
  assert.equal(datasetAmount('200', '0.01').rows, 20000);
  assert.match(says('200.01'), /at most 20,000 rows.*200 VRSCTEST/);
  assert.match(says('1', 'not a price'), /no price/);
});

test('rows are priced exactly', () => {
  assert.equal(priceOfRows(12400, '0.0001'), 1.24);
  assert.equal(priceOfRows(3, '0.1'), 0.3);
  assert.equal(priceOfRows(3, 'none'), null);
});

// ── Fix round 1 ─────────────────────────────────────────────────────────────
const TEXT = { name: 'variety', type: 'string' };
const WEIGHT = { name: 'weight_g', type: 'number' };

test('a comma before exactly three digits is asked about: it can be a decimal or a thousands mark', () => {
  assert.match(conditionFromText({ op: 'gte', text: '1,234' }, WEIGHT).message, /weight_g.*1\.234 or 1234/);
  assert.match(conditionFromText({ op: 'in', texts: ['5', '-12,500'] }, WEIGHT).message, /-12\.500 or -12500/);
  assert.match(datasetAmount('1,000', '0.1', 'VRSCTEST').message, /1\.000 or 1000/);
  // These can be read in one way only.
  for (const [text, value] of [['0,125', 0.125], ['1,25', 1.25], ['1,2345', 1.2345], ['1234,567', 1234.567], ['1.234', 1.234]]) {
    assert.equal(conditionFromText({ op: 'gte', text }, WEIGHT).condition?.value, value, text);
  }
});

test('a character nobody can see is refused in typed text, and named; one that a script needs is not', () => {
  for (const bad of ['re​d', 'red‮', '﻿red', 're­d']) {
    assert.match(conditionFromText({ op: 'eq', text: bad }, TEXT).message, /variety has a hidden character/, escape(bad));
    assert.match(conditionFromText({ op: 'in', texts: ['green', bad] }, TEXT).message, /hidden character/);
    assert.match(datasetV2Terms({ datasetId: 'x', fields: [TEXT], conditions: [{ field: 'variety', op: 'eq', value: bad }] }).message, /hidden character/);
    assert.match(datasetV2Terms({ datasetId: 'x', fields: [TEXT], q: bad }).message, /hidden character/);
    assert.match(datasetQuestionTerms(bad).message, /hidden character/);
  }
  assert.equal(conditionFromText({ op: 'eq', text: 'می‌خواهم' }, TEXT).condition.value, 'می‌خواهم');
});

test('a run of spaces, or a space of another kind, is sent as one ordinary space', () => {
  assert.equal(conditionFromText({ op: 'eq', text: ' pink  lady ' }, TEXT).condition.value, 'pink lady');
  assert.equal(datasetV2Terms({ datasetId: 'x', fields: [TEXT], q: 'Pink  lady' }).terms.q, 'pink lady');
  assert.deepEqual(datasetQuestionTerms('Pink  lady').terms, { q: 'pink lady' });
});

test("a seller's value with a space at its end can be chosen as it is", () => {
  const pier = { name: 'pier', type: 'enum', values: ['lock', 'lock ', 'north  pier'] };
  assert.equal(conditionFromText({ op: 'eq', text: 'lock ' }, pier).condition.value, 'lock ');
  assert.deepEqual(conditionFromText({ op: 'in', texts: ['lock ', 'north  pier'] }, pier).condition.value, ['lock ', 'north  pier']);
  assert.equal(conditionFromText({ op: 'eq', text: '' }, pier).ok, false);
});

test('an amount never promises more rows than the dataset has, and says what is enough for all of them', () => {
  const pays = (text, over, unit = '0.0001') => datasetAmount(text, unit, 'VRSCTEST', { rows: 10, ...over });
  assert.deepEqual(pays('0.0005'), { ok: true, amount: 0.0005, rows: 5 });
  assert.deepEqual(pays('0.001'), { ok: true, amount: 0.001, rows: 10 });
  const more = pays('0.002');
  assert.equal(more.ok, false);
  assert.match(more.message, /This dataset has 10 rows, and 0\.001 VRSCTEST is enough for all of them/);
  assert.equal(more.enough, 0.001);
  assert.deepEqual(pays('0.002', { payMore: true }), { ok: true, amount: 0.002, rows: 10, enough: 0.001 });
  // An amount has 4 decimals at most, so what is enough is rounded up to them.
  assert.deepEqual(pays('0.0005', { rows: 3 }, '0.00015'), { ok: true, amount: 0.0005, rows: 3 });
  assert.equal(pays('0.0006', { rows: 3 }, '0.00015').enough, 0.0005);
  assert.deepEqual(pays('0.002', { rows: 0 }), { ok: true, amount: 0.002, rows: 20 }, 'a listing that does not say how many it has');
});

test('past 20,000 rows there is no paying more: the server refuses it', () => {
  const small = datasetAmount('3', '0.0001', 'VRSCTEST', { rows: 10, payMore: true });
  assert.match(small.message, /This dataset has 10 rows, and 0\.001 VRSCTEST is enough for all of them/);
  assert.equal(small.enough, undefined);
  const big = datasetAmount('3', '0.0001', 'VRSCTEST', { rows: 50000 });
  assert.match(big.message, /at most 20,000 rows\. Pay 2 VRSCTEST or less\. For other rows, hire again with a different condition/);
  assert.doesNotMatch(big.message, /part/);
});

test('a question that ends with a full stop is told so', () => {
  for (const r of [datasetQuestionTerms('Red apples.'), datasetV2Terms({ datasetId: 'x', fields: [TEXT], q: 'red apples.' })]) {
    assert.equal(r.ok, false);
    assert.match(r.message, /ends? with a letter, a number, \? or !, not a full stop/);
  }
});
