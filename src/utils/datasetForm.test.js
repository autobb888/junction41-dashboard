// The filter and the amount of a dataset hire, as the form holds them, read into what is sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addCondition, changeCondition, datasetRefusalText, EMPTY_FORM, opsFor, readDatasetForm } from './datasetForm.js';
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
