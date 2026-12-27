// What to buy of a dataset, as the form holds it, read into the question that is priced. The rules are the shared ones
// (src/sovdata/shared/question.ts); the cases are the SDK's, byte for byte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { FOUR_KINDS, kindOfDataset } from '../test-utils/datasetKinds.js';
import { loadModule } from '../test-utils/loadModule.js';
import { OPS_BY_TYPE } from './hirePrice.js';

const { addCondition, askedBefore, carryForm, changeCondition, datasetChanges, datasetRefusalText, emptyForm, hasSeen, isFilled, isSoldAs, keptQuestion, opsFor, questionLines, readDatasetForm, searchedColumns, sortableColumns, takenOut } = await loadModule('utils/datasetForm.js');
const { checkQuestion, questionHash } = await loadModule('sovdata/shared/index.ts');
const read = (name) => JSON.parse(readFileSync(new URL(`../test-fixtures/${name}`, import.meta.url), 'utf8'));
const goldens = read('dataset-terms-goldens.json');
const vectors = read('sovdata-question-vectors.json');
const hashes = { sha256: (b) => new Uint8Array(createHash('sha256').update(b).digest()) };

const col = (name, type = 'string', values) => ({ name, type, ...(values ? { values } : {}) });
const price = (amount, currency = 'VRSCTEST') => ({ currency, amount });
const set = kindOfDataset('orchard-2026', { fields: goldens.records['orchard-2026'].fields, pricing: price('0.0001'), wholePrice: price('4') });
const form = (conditions, over = {}) => ({ ...emptyForm(set), conditions: conditions.map((c, i) => ({ id: i + 1, text: '', picked: [], ...c })), ...over });
const PLAIN = /where\[|sort\.|is not a valid|this field accepts|_|undefined/; // none of these in a sentence for people

test('a filled form is a question', () => {
  const got = readDatasetForm(form([
    { field: 'color', op: 'in', picked: ['red', 'green'] },
    { field: 'weight_g', op: 'gte', text: '150,5' },
    { field: 'variety', op: 'in', text: 'Pink Lady\n\n Fuji \n' },
    { field: 'organic', op: 'eq', text: 'true' },
  ], { q: ' Ripe ', sort: { field: 'weight_g', dir: 'desc' }, limit: ' 100 ' }), set);
  assert.deepEqual([got.problems, got.first], [{}, null]);
  assert.deepEqual(got.question, { buy: 'rows', where: [
    { field: 'color', op: 'in', value: ['red', 'green'] }, { field: 'weight_g', op: 'gte', value: 150.5 },
    { field: 'variety', op: 'in', value: ['Pink Lady', 'Fuji'] }, { field: 'organic', op: 'eq', value: true },
  ], q: 'ripe', sort: { field: 'weight_g', dir: 'desc' }, limit: 100 });
});

test('a new form asks for every row, or for everything where that is all there is to buy', () => {
  const asks = ({ dataset }) => readDatasetForm(emptyForm(dataset), dataset).question;
  assert.deepEqual(FOUR_KINDS.map(asks), [{ buy: 'rows', where: [] }, { buy: 'whole' }, { buy: 'rows', where: [] }, { buy: 'whole' }]);
});

test('everything is everything: what the rest of the form holds does not count, also when it is wrong', () => {
  const got = readDatasetForm(form([{ field: 'weight_g', op: 'gte', text: 'heavy' }], { buy: 'whole', q: 'ripe<', sort: { field: 'gone', dir: 'asc' }, limit: '0' }), set);
  assert.deepEqual(got, { question: { buy: 'whole' }, problems: {}, first: null });
});

test('each problem is named where it is, the first one in the order of the form', () => {
  const wrong = form([{ field: 'color', op: 'eq' }, { field: 'weight_g', op: 'gte', text: 'heavy' }, { field: 'organic', op: 'eq', text: 'true' }], { q: 'ripe<', sort: { field: 'organic', dir: 'asc' }, limit: '0' });
  const got = readDatasetForm(wrong, set);
  assert.deepEqual(Object.keys(got.problems), ['1', '2', 'q', 'sort', 'limit']);
  assert.match(got.problems[1], /color/);
  assert.match(got.problems[2], /weight_g takes a number/);
  assert.equal(got.first, got.problems[1]);
  assert.equal(got.question, null);
});

test('a number of rows is a whole one from 1 to 20,000, or none', () => {
  const limited = (limit) => readDatasetForm(form([], { limit }), set);
  for (const limit of ['0', '20001', '1.5', '1,000', '-1', 'ten', '1e3']) {
    assert.match(limited(limit).problems.limit, /a whole number from 1 to 20,000/, limit);
    assert.equal(limited(limit).question, null);
  }
  assert.deepEqual(['1', '20000', ''].map((limit) => limited(limit).question.limit), [1, 20000, undefined]);
});

test('rows are sorted by a number, a text or a fixed list, up or down, and never by yes and no', () => {
  assert.deepEqual(sortableColumns(set.fields), ['color', 'variety', 'weight_g']);
  for (const field of sortableColumns(set.fields)) {
    for (const dir of ['asc', 'desc']) assert.deepEqual(readDatasetForm(form([], { sort: { field, dir } }), set).question.sort, { field, dir });
  }
  assert.match(readDatasetForm(form([], { sort: { field: 'organic', dir: 'asc' } }), set).problems.sort, /cannot be sorted by organic/);
  assert.match(readDatasetForm(form([], { sort: { field: 'size', dir: 'asc' } }), set).problems.sort, /no column size any more/);
});

test('what is too long says what to make shorter', () => {
  const says = (condition) => readDatasetForm(form([condition]), set);
  assert.match(says({ field: 'variety', op: 'in', text: Array.from({ length: 33 }, (_, i) => `v${i}`).join('\n') }).problems[1], /variety can have at most 32 values/);
  assert.match(says({ field: 'variety', op: 'contains', text: 'x'.repeat(201) }).problems[1], /at most 200 characters/);
  assert.match(says({ field: 'variety', op: 'in', text: Array.from({ length: 32 }, (_, i) => `${i}`.padEnd(240, 'x')).join('\n') }).problems.filter, /too long\. Use fewer or shorter values/);
  assert.equal(says({ field: 'variety', op: 'contains', text: 'x'.repeat(200) }).first, null);
});

// ── The shared cases, typed into the form ───────────────────────────────────
/** A number as a person types it: digits and a point, never 1e+21. */
function typed(value) {
  if (typeof value !== 'number') return String(value);
  if (!Number.isFinite(value)) return '9'.repeat(400);
  const [, sign, whole, part = '', exponent = '0'] = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]\d+))?$/.exec(String(value));
  const point = whole.length + Number(exponent);
  const digits = whole + part;
  if (point <= 0) return `${sign}0.${'0'.repeat(-point)}${digits}`;
  return `${sign}${digits.padEnd(point, '0').slice(0, point)}${digits.length > point ? `.${digits.slice(point)}` : ''}`;
}
const typedForm = ({ buy, where, q = '', sort = null, limit = '' }) => ({
  buy, q, sort, limit: String(limit),
  conditions: where.map(({ field, op, value }, i) => ({ id: i + 1, field, op, text: [value].flat().map(typed).join('\n'), picked: [value].flat() })),
});
const views = { fields: vectors.fields, pricing: price('0.001'), wholePrice: price('1') };

test('every shared question comes out of the form as the same question', () => {
  // The form wants a text where these ask for none: "is" or "contains" with nothing typed is a condition somebody forgot.
  const notAsked = ['eq, empty text', 'contains, empty text is any text', 'contains, a column that is only inherited'];
  assert.equal(vectors.cases.length, 79);
  for (const { name, question: text, hash } of vectors.cases) {
    const question = JSON.parse(text);
    const got = question.buy === 'whole' ? readDatasetForm({ ...typedForm({ where: [] }), buy: 'whole' }, views) : readDatasetForm(typedForm(question), views);
    if (notAsked.includes(name)) { assert.match(got.first, /^Type what (title|constructor) should be\.$/, name); continue; }
    assert.equal(got.first, null, `${name}: ${got.first}`);
    assert.equal(questionHash(vectors.dataset, vectors.edition, got.question, hashes), hash, name);
  }
});

test('every question the shared rules refuse is refused by the form, in words for people', () => {
  // These cannot be typed: the form has no such key, and makes a number, a text, a yes or no and a direction itself.
  const notTyped = [
    'not an object', 'null', 'no buy', 'another buy', 'whole with a condition list', 'whole with a limit', 'an unknown key', 'a __proto__ key', 'no where',
    'where is not a list', 'a condition that is not an object', 'an unknown key in a condition', 'text for a number', 'null for text', 'text for a boolean',
    'contains, a number', 'in without a list', 'in with one wrong value', 'eq with a list', 'q with capitals', 'q is null', 'sort is not an object',
    'an unknown key in sort', 'limit as text', 'limit true',
  ];
  assert.equal(vectors.refused.length, 61);
  for (const { name, question: text, message } of vectors.refused) {
    const question = JSON.parse(text);
    assert.deepEqual(checkQuestion(question, vectors.fields), { ok: false, message }, name);
    if (notTyped.includes(name)) continue;
    const got = readDatasetForm(typedForm(question), views);
    assert.equal(got.question, null, name);
    assert.ok(got.first.length > 15 && !PLAIN.test(got.first), `${name}: ${got.first}`);
  }
  assert.deepEqual(notTyped.filter((name) => !vectors.refused.some((v) => v.name === name)), []);
});

test('the question in words is what the phone shows of it', () => {
  assert.equal(goldens.v2.length, 38);
  for (const { name, canonical, lines } of goldens.v2) {
    const rest = lines.filter((line) => !/^(Dataset|Edition|Buy|Rows|Price): /.test(line));
    assert.deepEqual(questionLines(JSON.parse(canonical)), rest, name);
  }
  assert.deepEqual(questionLines({ buy: 'rows', where: [{ field: 'weight_g', op: 'gte', value: 150.5 }], q: 'ripe', sort: { field: 'weight_g', dir: 'desc' }, limit: 100 }),
    ['Question: ripe', 'Where: weight_g gte 150.5', 'Sort: weight_g desc', 'Limit: 100']);
});

// ── The form itself ─────────────────────────────────────────────────────────
test('a new condition starts on the first column; another column takes its own comparisons', () => {
  let f = addCondition(addCondition(emptyForm(set), set.fields), set.fields);
  assert.deepEqual(f.conditions.map((c) => [c.id, c.field, c.op]), [[1, 'color', 'eq'], [2, 'color', 'eq']]);
  f = changeCondition(f, 2, { field: 'weight_g' }, set.fields);
  assert.deepEqual(f.conditions[1], { id: 2, field: 'weight_g', op: 'gte', text: '', picked: [] });
  f = changeCondition(f, 2, { text: '5' }, set.fields);
  f = changeCondition(f, 2, { op: 'lte' }, set.fields);
  assert.deepEqual([f.conditions[1].op, f.conditions[1].text], ['lte', '5'], 'another comparison keeps the value');
  for (const field of set.fields) assert.ok(opsFor(field).every((op) => OPS_BY_TYPE[field.type].includes(op)), field.type);
});

test('the text box looks in text columns and in columns with a fixed list, and in no other', () => {
  assert.deepEqual(searchedColumns([col('color', 'enum', ['red']), col('weight_g', 'number'), col('variety'), col('organic', 'boolean')]), ['color', 'variety']);
  const numbers = { ...set, fields: [col('weight_g', 'number')] };
  assert.equal(readDatasetForm(form([], { q: 'ripe' }), numbers).question.q, undefined, 'no box, so nothing is sent from it');
});

test('what the seller changed is said, one thing each; what does not touch the hire is not', () => {
  const was = { ...set, fields: [col('color', 'enum', ['red']), col('size')] };
  const says = (over, from = was) => datasetChanges(from, { ...from, ...over });
  assert.deepEqual(says({}), []);
  assert.deepEqual(says({ pricing: price('0.00010'), title: 'New name', rows: 200 }), [], 'the same price');
  assert.deepEqual(says({ pricing: price('0.0002') }), ['One row costs 0.0002 VRSCTEST now, not 0.0001 VRSCTEST.']);
  assert.deepEqual(says({ pricing: price('0.0001', 'VRSC') }), ['One row costs 0.0001 VRSC now, not 0.0001 VRSCTEST.']);
  assert.deepEqual(says({ wholePrice: price('5') }), ['Everything costs 5 VRSCTEST now, not 4 VRSCTEST.']);
  assert.deepEqual(says({ pricing: null }), ['It is not sold by the row any more.']);
  assert.deepEqual(says({ wholePrice: null }), ['It is not sold whole any more.']);
  assert.deepEqual(says({ wholePrice: price('5') }, { ...was, wholePrice: null }), ['Everything costs 5 VRSCTEST now.']);
  assert.deepEqual(says({ pricing: price('0.002') }, { ...was, pricing: null }), ['One row costs 0.002 VRSCTEST now.']);
  assert.deepEqual(says({ fields: [...was.fields, col('size ')] }), ['The columns changed: size[space] is new.'], 'a name that looks the same');
  assert.deepEqual(says({ fields: [col('size'), col('color', 'enum', ['red'])] }), [], 'the order of the columns');
  assert.deepEqual(says({ fields: [col('color', 'enum', ['red', 'green']), col('weight', 'number')] }), ['The columns changed: color is different, size is gone, weight is new.']);
});

test('a question goes over to a new edition as far as its columns are still there', () => {
  const before = { ...set, fields: [col('color', 'enum', ['red']), col('size'), col('weight', 'number')] };
  const after = { ...set, fields: [col('color', 'enum', ['green']), col('weight', 'number')] };
  const asked = form([{ field: 'color', op: 'eq', text: 'red' }, { field: 'size', op: 'eq', text: 'xl' }, { field: 'weight', op: 'gte', text: '5' }], { q: 'ripe', sort: { field: 'size', dir: 'desc' }, limit: '9' });
  const next = carryForm(asked, before, after);
  assert.deepEqual(next.conditions.map((c) => [c.id, c.field, c.text]), [[1, 'color', ''], [2, 'size', ''], [3, 'weight', '5']]);
  assert.deepEqual([next.buy, next.q, next.sort, next.limit], ['rows', 'ripe', { field: 'size', dir: 'desc' }, '9']);
  const got = readDatasetForm(next, after);
  assert.deepEqual(Object.keys(got.problems), ['1', '2', 'sort']);
  assert.match(got.problems[2], /no column size any more/);
  assert.equal(got.question, null, 'nothing is dropped without a word: a question with less in it is for other rows');
  assert.equal(carryForm(asked, before, { ...set, fields: [col('weight', 'number')] }).q, '', 'no column left to look in');
  assert.equal(carryForm(asked, before, { ...after, pricing: null }).buy, 'whole', 'only sold whole now');
  assert.equal(carryForm({ ...asked, buy: 'whole' }, before, { ...after, wholePrice: null }).buy, 'rows', 'only sold by the row now');
  assert.equal(carryForm({ ...asked, buy: 'whole' }, before, after).buy, 'whole');
});

test('a fixed list that changed keeps the comparison and the values that are still in it; what goes is named', () => {
  const pier = (...values) => ({ ...set, fields: [col('pier', 'enum', values), col('note')] });
  const before = pier('north', 'south', 'lock');
  const asked = form([{ field: 'pier', op: 'in', picked: ['north', 'lock'] }, { field: 'pier', op: 'eq', text: 'south' }]);
  const more = carryForm(asked, before, pier('north', 'south', 'lock', 'outer buoy'));
  assert.deepEqual(more.conditions, asked.conditions, 'one value more changes nothing that was asked');
  assert.deepEqual(takenOut(asked, before, pier('north', 'south', 'lock', 'outer buoy')), []);
  const fewer = carryForm(asked, before, pier('north', 'outer buoy'));
  assert.deepEqual(fewer.conditions.map((c) => [c.op, c.text, c.picked]), [['in', '', ['north']], ['eq', '', []]]);
  assert.deepEqual(takenOut(asked, before, pier('north', 'outer buoy')), ['‘lock’ was taken out of your question: pier has no such value any more.', '‘south’ was taken out of your question: pier has no such value any more.']);
  const twice = form([1, 2].map(() => ({ field: 'pier', op: 'eq', text: 'south', picked: ['lock'] })));
  assert.equal(takenOut(twice, before, pier('north')).length, 1, 'said once, and not of a value that was not asked for');
  // Of another type there is nothing to keep: 5 as a text is another question than 5 as a number.
  const number = { ...set, fields: [col('pier', 'number'), col('note')] };
  assert.deepEqual(carryForm(asked, before, number).conditions[0], { id: 1, field: 'pier', op: 'gte', text: '', picked: [] });
  // A column that is gone or of another type is named where the condition is, and its values were not taken out of a list.
  assert.deepEqual(takenOut(asked, before, number), []);
  assert.deepEqual(takenOut(asked, before, { ...set, fields: [col('note')] }), []);
  const noted = form([{ field: 'note', op: 'eq', text: 'calm' }]);
  assert.deepEqual(takenOut(noted, before, { ...set, fields: [col('note', 'enum', ['storm'])] }), []);
  // Asking for everything, nothing went out of the question.
  assert.deepEqual(takenOut({ ...asked, buy: 'whole' }, before, pier('north')), []);
  assert.deepEqual(takenOut({ ...asked, buy: 'whole' }, before, { ...pier('north'), wholePrice: null }), []);
  assert.deepEqual(takenOut(form([{ field: 'pier', op: 'eq', text: '' }]), before, pier('north')), [], 'nothing was chosen yet');
  assert.deepEqual(takenOut(asked, before, { ...pier('north'), pricing: null }), []);
  const numbers = { ...set, fields: [col('weight_g', 'number')] };
  const find = form([], { q: ' ripe ' });
  assert.deepEqual(takenOut(find, set, numbers), ['Your text to find, ‘ripe’, was taken out: no column is left to look in.']);
  assert.deepEqual(takenOut(form([]), set, numbers), []);
});

test('sold as it was priced: the edition, its bytes, the currency and the price of what is bought', () => {
  const rows = { buy: 'rows', edition: set.edition.number, editionSha256: set.edition.sha256, price: '0.0001' };
  const whole = { ...rows, buy: 'whole', price: '4' };
  for (const [sold, byRow, all] of [
    [set, true, true], [{ ...set, pricing: price('0.00010') }, true, true], [{ ...set, pricing: price('0.0002') }, false, true], [{ ...set, wholePrice: price('5') }, true, false],
    [{ ...set, pricing: null }, false, true], [{ ...set, wholePrice: null }, true, false], [{ ...set, pricing: price('0.0001', 'vETH') }, false, true], [{ ...set, edition: null }, false, false],
    [{ ...set, edition: { ...set.edition, number: 9 } }, false, false], [{ ...set, edition: { ...set.edition, sha256: '99'.repeat(32) } }, false, false],
  ]) assert.deepEqual([isSoldAs(sold, rows), isSoldAs(sold, whole)], [byRow, all], JSON.stringify(sold));
});

test('a question that this tab kept: the same on the same edition; on a newer one what fits, and what went is said', () => {
  const asked = form([{ field: 'color', op: 'in', picked: ['red', 'green'] }, { field: 'weight_g', op: 'gte', text: '5' }], { q: 'ripe' });
  const answer = { buy: 'rows', edition: set.edition.number, editionSha256: set.edition.sha256, price: '0.0001' };
  const kept = (q, p) => JSON.parse(JSON.stringify(keptQuestion(q, p, set)));
  assert.deepEqual(kept(asked, null).columns, [{ name: 'color', type: 'enum' }, { name: 'weight_g', type: 'number' }]);
  assert.deepEqual(askedBefore(kept(asked, answer), set), { form: asked, price: answer });
  assert.deepEqual(askedBefore(kept(asked, null), { ...set, pricing: price('3') }), { form: asked, price: null }, 'there was no price, so none has changed');
  assert.deepEqual(askedBefore(kept(asked, answer), { ...set, pricing: price('3') }), { form: asked, price: null, says: ['The price has changed since you were here. Check it again.'] });
  const next = { ...set, edition: { ...set.edition, number: set.edition.number + 1 }, fields: [col('color', 'enum', ['red']), col('weight_g')] };
  const got = askedBefore(kept(asked, answer), next);
  assert.deepEqual(got.form.conditions.map((c) => [c.field, c.picked, c.text]), [['color', ['red'], ''], ['weight_g', [], '']]);
  assert.deepEqual([got.price, got.says], [null, ['The seller has published a new edition since you were here. Check the price again.', '‘green’ was taken out of your question: color has no such value any more.']]);
  const said = (buy, over) => askedBefore(kept({ ...asked, buy }, null), { ...set, ...over });
  assert.deepEqual([said('rows', { pricing: null }).form.buy, said('rows', { pricing: null }).says], ['whole', ['It is not sold by the row any more.']]);
  assert.deepEqual([said('whole', { wholePrice: null }).form.buy, said('whole', { wholePrice: null }).says], ['rows', ['It is not sold whole any more.']]);
});

test('from "is one of" to a single value the first line stays, and nothing runs together', () => {
  const list = form([{ field: 'variety', op: 'in', text: '\n calm\nstorm' }]);
  const op = (next, from = list) => changeCondition(from, 1, { op: next }, set.fields).conditions[0];
  assert.deepEqual([op('contains').op, op('contains').text], ['contains', ' calm']);
  assert.equal(op('in').text, '\n calm\nstorm');
  assert.equal(op('eq', form([{ field: 'variety', op: 'in', text: '\n' }])).text, '');
  assert.equal(op('lte', form([{ field: 'weight_g', op: 'in', text: '1\n2' }])).text, '1');
});

test('a column whose name looks like another one is told apart in every sentence', () => {
  const alike = { ...set, fields: [col('price', 'number'), col('price\u200b', 'number'), col('price ', 'enum', ['a']), col('note ', 'string'), col('flag ', 'boolean')] };
  const says = (condition, sort = null) => readDatasetForm(form([condition], { sort }), alike).first;
  assert.match(says({ field: 'price\u200b', op: 'gte', text: 'much' }), /^price\[hidden U\+200B\] takes a number/);
  assert.match(says({ field: 'price ', op: 'eq', text: '' }), /Choose a value for price\[space\] from/);
  assert.match(says({ field: 'cost ', op: 'eq', text: '' }), /no column cost\[space\] any more/);
  assert.match(says({ field: 'note ', op: 'eq', text: '' }), /Type what note\[space\] should be/);
  assert.match(says({ field: 'price', op: 'gte', text: '1' }, { field: 'flag ', dir: 'asc' }), /cannot be sorted by flag\[space\]/);
  assert.match(says({ field: 'price', op: 'gte', text: '1' }, { field: 'cost\u200b', dir: 'asc' }), /no column cost\[hidden U\+200B\] any more/);
});

// ── Why a price or a hire was refused ───────────────────────────────────────
// What the server says (backend src/marketplace/dataset-price.ts, dataset-hire.ts, src/jobs/dataset-sale.ts, hire-consent.ts).
const SERVER = {
  DATASET_EDITION_CHANGED: 'The seller sells edition 4 of this dataset now. Ask about that one; nothing was ordered.',
  DATASET_NOT_PRICED: 'This dataset is only sold as a whole, for 4 VRSCTEST. Nothing was ordered.',
  DATASET_NO_ROWS: 'No row of this dataset fits the question. Change it and ask again; nothing was ordered.',
  DATASET_SALE_TOO_LARGE: 'One sale holds at most 20,000 rows and 100 MB, and this is more. Add a condition or set a lower limit; nothing was ordered.',
  DATASET_QUESTION_TOO_SLOW: "This question takes the seller's computer too long. Ask something simpler, or buy the whole dataset if it has a price; nothing was ordered.",
  DATASET_SORT_TOO_LARGE: "Sorting by this column takes too much memory on the seller's computer. Sort by another column, or narrow the question down; nothing was ordered.",
  TOO_MANY_QUESTIONS: "You asked 20 new questions in 10 minutes, and sellers' computers count for each. Ask this one again in 7 min; nothing was ordered.",
  SELLER_UNREACHABLE: "The seller's computer doesn't give a price right now. Try again later; nothing was ordered.",
  SELLER_ANSWER_INVALID: "The seller's computer gave an answer that can't be right, so there is no price. Nothing was ordered.",
  DATASET_PRICE_CHANGED: 'The price changed. Ask for the price again; nothing was ordered.',
  DATASET_PRICE_UNKNOWN: 'The seller has not counted the rows for this question yet. Ask for the price first; nothing was ordered.',
  DATASET_COUNT_MISMATCH: "Your order doesn't have the number of rows that the seller counted. Ask for the price again; nothing was ordered.",
  DATASET_HIRE_TOO_LARGE: 'One sale holds at most 100 MB, and this is more. Ask for fewer rows; nothing was ordered.',
  DATASET_AMOUNT_MISMATCH: "An amount this large can't be signed exactly. Ask for fewer rows; nothing was ordered.",
  TOO_MANY_UNPAID_SALES: "You have 3 datasets ordered and not paid yet, so nothing was ordered now. Cancel one that the seller hasn't answered yet, or pay for one that is ready.",
  WALLET_UPDATE_REQUIRED: 'Your wallet must show you this order before you sign it. Update Verus Mobile to version 1.1 or later, then scan a new code; nothing was ordered.',
  SIGNATURE_FORM_NOT_ACCEPTED: "The seller's program can't check the signature that your wallet made, so nothing was ordered. Update your wallet and start the hire again, or buy with the Junction41 dispatcher.",
  TOO_LONG_FOR_QR: 'This question is too long for a QR code. Use fewer or shorter conditions, or buy with the Junction41 dispatcher. Nothing was ordered.',
  ORDER_JUST_ENDED: 'Your open order for this question ended just now. Hire again; nothing new was ordered.',
};
// The page knows more than the server here, or the server's words are for a program.
const OWN = {
  VALIDATION_ERROR: ['where[0].field is not a field this dataset declares.', /does not take your question.*new edition.*Load it.*of your question stays/],
  DATASET_NOT_AVAILABLE: ["Catalog not yet verified: this seller's datasets are not for sale until Junction41 has checked the catalog the chain names.", /not for sale at this moment.*try again in a few minutes/],
  DATASET_NOT_FOUND: ['No such dataset for sale', /not for sale right now/],
  SALE_NUMBER_UNKNOWN: ['You have no such sale number for this seller: an unused one is kept for a day.', /key.*Get a new one.*nothing was ordered/],
  SALE_NUMBER_USED: ['This sale number belongs to a hire you made before.', /key.*another hire.*Get a new one.*nothing new was ordered/],
  CURRENCY_NOT_ACCEPTED: ['This service accepts: VRSC', /priced in another currency now/],
  TERMS_IN_DESCRIPTION: ['The public description must not carry the dataset filter.', /same as the public text/],
  SELF_HIRE_BLOCKED: ['You cannot hire yourself: the buyer and seller resolve to the same owner.', /your own dataset/],
  CHAIN_SYNCING: ['Chain is catching up.', /catching up with the chain/],
  RPC_UNAVAILABLE: ['Backend RPC unavailable, retry with backoff', /could not read the chain/],
  RATE_LIMITED: ['Rate limit exceeded', /Wait a minute/],
};

test('a refusal is said as the server says it, for people; the page says it itself where it knows more', () => {
  for (const [code, message] of Object.entries(SERVER)) assert.equal(datasetRefusalText({ code, message }), message, code);
  for (const [code, [message, words]] of Object.entries(OWN)) {
    const text = datasetRefusalText({ code, message });
    assert.match(text, words, code);
    assert.ok(!text.includes(message) && !PLAIN.test(text), `${code}: ${text}`);
    assert.doesNotMatch(text, /Reload/, 'that loses the question');
  }
  for (const error of [undefined, {}, { code: 'X' }]) assert.match(datasetRefusalText(error), /Try again/);
});

// ── New since a day ─────────────────────────────────────────────────────────
test('a day asks for the rows that were seen on it or later, and only where the column means that', () => {
  const news = { ...set, fields: [col('title'), col('observed_at', 'number')] };
  const day = readDatasetForm(form([{ field: 'title', op: 'eq', text: 'Tea' }], { since: '2026-12-24' }), news);
  assert.deepEqual(day.question.where, [{ field: 'title', op: 'eq', value: 'Tea' }, { field: 'observed_at', op: 'gte', value: Date.UTC(2026, 11, 24) / 1000 }]);
  assert.deepEqual(questionLines(day.question, news), ['Where: title eq "Tea"', `Where: observed_at gte ${Date.UTC(2026, 11, 24) / 1000}`]);
  assert.deepEqual(readDatasetForm(form([], { since: '2026-02-30' }), news).problems, { since: 'Choose a day.' });
  assert.equal(readDatasetForm(form([], { since: '2026-02-30' }), news).question, null);
  const other = { ...set, fields: [col('observed_at')] }; // the same name for something else
  assert.deepEqual(readDatasetForm(form([], { since: '2026-12-24' }), other).question.where, []);
  assert.deepEqual([news, other, set].map((d) => hasSeen(d.fields)), [true, false, false]);
  assert.ok(isFilled(form([], { since: '2026-12-24' }), set));
});

test('the day is kept as long as the rows say when they were seen, and it is said when it goes', () => {
  const news = { ...set, fields: [col('title'), col('observed_at', 'number')] };
  const asked = form([], { since: '2026-12-24' });
  assert.equal(carryForm(asked, news, news).since, '2026-12-24');
  assert.equal(carryForm(asked, news, set).since, '');
  assert.deepEqual(takenOut(asked, news, news), []);
  assert.deepEqual(takenOut(asked, news, set), ["Your day, 2026-12-24, was taken out: the rows don't say any more when they were seen."]);
});
