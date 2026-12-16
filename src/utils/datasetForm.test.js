// The filter and the amount of a dataset hire, as the form holds them, read into what is sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addCondition, carryForm, changeCondition, datasetChanges, datasetRefusalText, EMPTY_FORM, opsFor, readDatasetForm, searchedColumns } from './datasetForm.js';
import { OPS_BY_TYPE } from './hirePrice.js';

const { records } = JSON.parse(readFileSync(new URL('../test-fixtures/dataset-terms-goldens.json', import.meta.url), 'utf8'));
const set = { datasetId: 'orchard-2026', fields: records['orchard-2026'].fields, pricing: { currency: 'VRSCTEST', amount: '0.0001' } };
const form = (conditions, over = {}) => ({ ...EMPTY_FORM, amount: '0,05', conditions: conditions.map((c, i) => ({ id: i + 1, text: '', picked: [], ...c })), ...over });

test('a filled form is the terms, the amount and the rows it buys', () => {
  const read = readDatasetForm(set, form([
    { field: 'color', op: 'in', picked: ['red', 'green'] },
    { field: 'weight_g', op: 'gte', text: '150,5' },
    { field: 'variety', op: 'in', text: 'Pink Lady\n\n Fuji \n' },
    { field: 'organic', op: 'eq', text: 'true' },
  ], { q: ' Ripe ' }));
  assert.deepEqual(read.problems, {});
  assert.equal(read.first, null);
  assert.deepEqual(read.terms, { v: 2, dataset: 'orchard-2026', where: [
    { field: 'color', op: 'in', value: ['red', 'green'] }, { field: 'weight_g', op: 'gte', value: 150.5 },
    { field: 'variety', op: 'in', value: ['Pink Lady', 'Fuji'] }, { field: 'organic', op: 'eq', value: true },
  ], q: 'ripe' });
  assert.deepEqual(read.pays, { ok: true, amount: 0.05, rows: 500 });
});

test('no condition is every row; it still needs an amount', () => {
  const read = readDatasetForm(set, EMPTY_FORM);
  assert.deepEqual(read.terms, { v: 2, dataset: 'orchard-2026', where: [] });
  assert.equal(read.pays, null);
  assert.equal(read.first, read.problems.amount);
});

test('each problem is named where it is, the first one in the order of the form', () => {
  const read = readDatasetForm(set, form([{ field: 'color', op: 'eq' }, { field: 'weight_g', op: 'gte', text: 'heavy' }, { field: 'organic', op: 'eq', text: 'true' }], { q: 'ripe<', amount: 'x' }));
  assert.deepEqual(Object.keys(read.problems), ['1', '2', 'q', 'amount']);
  assert.match(read.problems[1], /color/);
  assert.match(read.problems[2], /weight_g takes a number/);
  assert.equal(read.first, read.problems[1]);
  assert.equal(read.terms, null);
});

test('a list too long is a problem of the filter', () => {
  const read = readDatasetForm(set, form([{ field: 'variety', op: 'in', text: Array.from({ length: 33 }, (_, i) => `v${i}`).join('\n') }]));
  assert.match(read.problems.filter, /at most 32 values/);
  assert.equal(read.terms, null);
});

test('a new condition starts on the first column; another column takes its own comparisons', () => {
  let f = addCondition(addCondition(EMPTY_FORM, set.fields), set.fields);
  assert.deepEqual(f.conditions.map((c) => [c.id, c.field, c.op]), [[1, 'color', 'eq'], [2, 'color', 'eq']]);
  f = changeCondition(f, 2, { field: 'weight_g' }, set.fields);
  assert.deepEqual(f.conditions[1], { id: 2, field: 'weight_g', op: 'gte', text: '', picked: [] });
  f = changeCondition(f, 2, { text: '5' }, set.fields);
  f = changeCondition(f, 2, { op: 'lte' }, set.fields);
  assert.deepEqual([f.conditions[1].op, f.conditions[1].text], ['lte', '5'], 'another comparison keeps the value');
  for (const field of set.fields) assert.ok(opsFor(field).every((op) => OPS_BY_TYPE[field.type].includes(op)), field.type);
});

test('what the server refuses is said in plain words, and what it cannot name is said as the server did', () => {
  const codes = ['DATA_AMOUNT_REQUIRED', 'DATASET_TERMS_REQUIRED', 'VALIDATION_ERROR', 'DATASET_NOT_AVAILABLE', 'CURRENCY_NOT_ACCEPTED', 'AMOUNT_BELOW_SERVICE_PRICE',
    'DATASET_HIRE_TOO_LARGE', 'TERMS_IN_DESCRIPTION', 'SOLD_BY_DATASET', 'SELLER_UNREACHABLE', 'AGENT_OFFLINE', 'SELF_HIRE_BLOCKED', 'CHAIN_SYNCING', 'RPC_UNAVAILABLE', 'RATE_LIMITED'];
  for (const code of codes) {
    const text = datasetRefusalText({ code, message: 'datasetTerms.where[0] RAW' });
    assert.doesNotMatch(text, /RAW|datasetTerms|_/, code);
    assert.ok(text.length > 20, code);
  }
  assert.match(datasetRefusalText({ code: 'DATASET_HIRE_TOO_LARGE' }), /20,000 rows/);
  assert.equal(datasetRefusalText({ code: 'SOMETHING_NEW', message: 'The server says so.' }), 'The server says so.');
  assert.match(datasetRefusalText(undefined), /Try again/);
});

// ── Fix round 1 ─────────────────────────────────────────────────────────────
const col = (name, type = 'string', values) => ({ name, type, ...(values ? { values } : {}) });

test('the text box looks in text columns and in columns with a fixed list, and in no other', () => {
  assert.deepEqual(searchedColumns([col('color', 'enum', ['red']), col('weight_g', 'number'), col('variety'), col('organic', 'boolean')]), ['color', 'variety']);
  const numbers = { ...set, fields: [col('weight_g', 'number')] };
  assert.equal(readDatasetForm(numbers, form([], { q: 'ripe' })).terms.q, undefined, 'no box, so nothing is sent from it');
});

test('what the seller changed is said, one thing each; what does not touch the hire is not', () => {
  const was = { ...set, rows: 100, fields: [col('color', 'enum', ['red']), col('size')] };
  const says = (over, rowsBought) => datasetChanges(was, { ...was, ...over }, rowsBought);
  assert.deepEqual(says({}), []);
  assert.deepEqual(says({ pricing: { currency: 'VRSCTEST', amount: '0.00010' } }), [], 'the same price');
  assert.deepEqual(says({ title: 'New name', rows: 200 }), []);
  assert.deepEqual(says({ pricing: { currency: 'VRSCTEST', amount: '0.0002' } }), ['One row costs 0.0002 VRSCTEST now, not 0.0001 VRSCTEST.']);
  assert.deepEqual(says({ pricing: { currency: 'VRSC', amount: '0.0001' } }), ['One row costs 0.0001 VRSC now, not 0.0001 VRSCTEST.']);
  assert.deepEqual(says({ fields: [col('size'), col('color', 'enum', ['red'])] }), [], 'the order of the columns');
  assert.deepEqual(says({ fields: [col('color', 'enum', ['red', 'green']), col('weight', 'number')] }), ['The columns changed: color is different, size is gone, weight is new.']);
  assert.deepEqual(says({ rows: 40 }, 50), ['It has 40 rows now.'], 'fewer than the amount was to buy');
  assert.deepEqual(says({ rows: 60 }, 50), []);
  assert.deepEqual(says({ rows: 0 }, 50), ['This dataset has no rows right now, so there is nothing to buy.'], 'none is fewer too');
  assert.deepEqual(says({ pricing: { currency: 'VRSC', amount: '0.0002' } }, Infinity).length, 1, 'the same number of rows is no change');
  assert.deepEqual(says({ rows: undefined }, 50), [], 'not said');
  assert.deepEqual(says({ rows: null }, 50), []);
});

test('a condition on a column that changed has to be filled in again; on a column that is gone it has to go', () => {
  const before = [col('color', 'enum', ['red']), col('size'), col('weight', 'number')];
  const after = [col('color', 'enum', ['green']), col('weight', 'number')];
  const f = form([{ field: 'color', op: 'eq', text: 'red' }, { field: 'size', op: 'eq', text: 'xl' }, { field: 'weight', op: 'gte', text: '5' }], { payMore: true, q: 'ripe' });
  const next = carryForm(f, before, after);
  assert.deepEqual(next.conditions.map((c) => [c.id, c.field, c.text]), [[1, 'color', ''], [2, 'size', ''], [3, 'weight', '5']]);
  assert.equal(next.payMore, false);
  assert.equal(next.q, 'ripe');
  const read = readDatasetForm({ ...set, fields: after }, next);
  assert.deepEqual(Object.keys(read.problems), ['1', '2']);
  assert.match(read.problems[2], /no column size any more/);
  assert.equal(read.terms, null, 'a condition is never dropped without a word: fewer conditions are other rows');
  assert.equal(carryForm(f, before, [col('weight', 'number')]).q, '', 'no column left to look in');
});

test('the form never promises more rows than the dataset has', () => {
  const ten = { ...set, rows: 10 };
  assert.equal(readDatasetForm(ten, form([], { amount: '0.002' })).pays, null);
  assert.equal(readDatasetForm(ten, form([], { amount: '0.002' })).enough, 0.001);
  assert.deepEqual([readDatasetForm(ten, form([], { amount: '0.002', payMore: true })).pays.rows, readDatasetForm(ten, form([], { amount: '0.002', payMore: true })).first], [10, null]);
});

test('"in parts" is not advice: the same filter buys the same rows', () => {
  const text = datasetRefusalText({ code: 'DATASET_HIRE_TOO_LARGE' });
  assert.match(text, /hire again with a different condition/);
  assert.doesNotMatch(text, /in parts/);
});

test('a dataset with 0 rows cannot be hired: the form says why', () => {
  const read = readDatasetForm({ ...set, rows: 0 }, form([], { amount: '0.01' }));
  assert.equal(read.pays, null);
  assert.equal(read.first, 'This dataset has no rows right now, so there is nothing to buy.');
});
