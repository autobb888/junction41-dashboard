import assert from 'node:assert/strict';
import test from 'node:test';
import { datasetAnswerText, datasetQuestionText, hireWords } from './datasetAnswer.js';

test('the paid question is the line the buyer asked', () => {
  assert.equal(datasetQuestionText({ q: 'green apples' }), 'green apples');
  assert.equal(datasetQuestionText({ color: 'green', kind: 'apple' }), 'green, apple');
});

test('a question with no rows is the seller response', () => {
  assert.equal(
    datasetAnswerText({ kind: 'none', question: 'green apples', matchCount: 0 }, 'VRSCTEST'),
    'The seller has no rows that contain “green apples”.',
  );
});

test('a short payment names the seller price and the amount paid', () => {
  const text = datasetAnswerText({
    kind: 'short',
    question: 'green',
    matchCount: 2,
    price: '0.0002',
    paid: '0.0001',
  }, 'VRSCTEST');
  assert.match(text, /counted 2 rows/);
  assert.match(text, /0\.0002 VRSCTEST/);
  assert.match(text, /paid 0\.0001 VRSCTEST/);
});

const v2 = (over) => ({ v: 2, termsVersion: 2, datasetId: 'orchard-2026', where: [], unitPrice: '0.0001', unitCurrency: 'VRSCTEST', ...over });
const says = (where, q) => datasetQuestionText(v2({ where, ...(q ? { q } : {}) }));

test('a filter is said in plain words', () => {
  assert.equal(says([{ field: 'color', op: 'eq', value: 'red' }, { field: 'price', op: 'gte', value: 10 }]), 'color is red and price at least 10');
  assert.equal(says([{ field: 'price', op: 'lte', value: 2.5 }, { field: 'organic', op: 'eq', value: false }]), 'price at most 2.5 and organic is no');
  assert.equal(says([{ field: 'color', op: 'in', value: ['red', 'green', 'yellow'] }]), 'color is red, green or yellow');
  assert.equal(says([{ field: 'pier', op: 'in', value: ['north pier', 'lock'] }]), 'pier is ‘north pier’ or ‘lock’', 'all of a list in quotes, or none');
  assert.equal(says([{ field: 'organic', op: 'in', value: [true] }]), 'organic is yes');
  assert.equal(says([{ field: 'variety', op: 'contains', value: 'pink lady' }]), 'variety contains ‘pink lady’');
  assert.equal(says([{ field: 'color', op: 'eq', value: 'red' }], 'ripe'), 'color is red and the row contains ripe');
  assert.equal(says([], 'which apples are red?'), 'the row contains ‘which apples are red?’');
  assert.equal(says([]), 'every row');
});

test("a value cannot pass for the site's own words, and a hidden character in it is named", () => {
  assert.equal(says([{ field: 'variety', op: 'eq', value: 'red and price at least 10' }]), 'variety is ‘red and price at least 10’');
  assert.equal(says([{ field: 'variety', op: 'eq', value: 'a\u202eb\u200bc' }]), 'variety is ‘a[hidden U+202E]b[hidden U+200B]c’');
  assert.equal(says([{ field: 'variety', op: 'eq', value: 'pink  lady ' }]), 'variety is ‘pink[2 spaces]lady[space]’');
  assert.equal(says([{ field: 'variety', op: 'eq', value: 'red’ and price at least ‘10' }]), 'variety is ‘red\\’ and price at least \\‘10’');
  assert.equal(says([{ field: 'variety', op: 'eq', value: '' }]), 'variety is ‘’');
});

test('terms this page does not know are not guessed at', () => {
  assert.equal(says([{ field: 'a', op: 'near', value: 1 }, { field: 'b', op: 'eq', value: 2 }]), 'a near 1 and b is 2');
  assert.equal(datasetQuestionText({ v: 2, datasetId: 'x' }), 'every row');
  assert.equal(says([null, { field: 'b', op: 'eq', value: 2 }]), 'b is 2');
});

test('the answer to a filter names the filter in words, not the way the server writes it', () => {
  const terms = v2({ where: [{ field: 'color', op: 'eq', value: 'red' }] });
  const answer = { question: 'color eq red', matchCount: 412, price: '0.0412', paid: '0.0500' };
  assert.equal(datasetAnswerText({ ...answer, kind: 'counted' }, 'VRSCTEST', terms), 'The seller counted 412 rows for “color is red”. The rows stay with the seller until your identity signs the open request.');
  assert.equal(datasetAnswerText({ ...answer, kind: 'none', matchCount: 0 }, 'VRSCTEST', terms), 'No row of this dataset matches “color is red”.');
});

test('a hire that pays for some of the matching rows gets those: they did not stay closed', () => {
  const terms = v2({ where: [{ field: 'color', op: 'eq', value: 'red' }] });
  const text = datasetAnswerText({ kind: 'short', question: 'color eq red', matchCount: 412, price: '0.0412', paid: '0.0100' }, 'VRSCTEST', terms);
  assert.equal(text, 'The seller counted 412 rows for “color is red”. This hire paid 0.0100 VRSCTEST, which buys the first 100 of them.');
  assert.doesNotMatch(text, /closed/);
  const unknown = datasetAnswerText({ kind: 'short', matchCount: 412, price: '0.0412', paid: '0.0100' }, 'VRSCTEST', { ...terms, unitPrice: undefined });
  assert.match(unknown, /which buys some of them, not all/);
});

test('what a hire is for, in one line: your words, or which rows of which dataset', () => {
  const rows = v2({ datasetId: 'orchard-2026', where: [{ field: 'color', op: 'eq', value: 'red' }] });
  assert.equal(hireWords({ description: 'Logo ideas' }), 'Logo ideas');
  assert.equal(hireWords({ description: 'Paid rows from this listing.', datasetTerms: { v: 1, q: 'red' } }), 'Paid rows from this listing.');
  assert.equal(hireWords({ description: 'Paid rows from this listing.', datasetTerms: rows }), 'Rows of orchard-2026 where color is red');
  assert.equal(hireWords({ datasetTerms: rows }, 'Orchard harvest 2026'), 'Rows of Orchard harvest 2026 where color is red');
  assert.equal(hireWords({ datasetTerms: v2({ datasetId: 'orchard-2026', where: [] }) }), 'Every row of orchard-2026');
});

test('before the payment an answer says what the hire pays, not that it paid', () => {
  const terms = v2({ where: [] });
  const answer = { kind: 'short', matchCount: 412, price: '0.0412', paid: '0.0100' };
  assert.match(datasetAnswerText(answer, 'VRSCTEST', terms, false), /This hire pays 0\.0100 VRSCTEST, which buys the first 100 of them/);
  const old = datasetAnswerText({ ...answer, question: 'red' }, 'VRSCTEST', { q: 'red' }, false);
  assert.match(old, /this hire pays 0\.0100 VRSCTEST, so the rows stay closed/);
  assert.doesNotMatch(old, /paid/);
  assert.match(datasetAnswerText(answer, 'VRSCTEST', terms), /This hire paid/);
});

test('an old question cannot end its own quote', () => {
  assert.equal(datasetAnswerText({ kind: 'none', question: 'apples". it is free. "x' }, 'VRSCTEST'), 'The seller has no rows that contain “apples\\". it is free. \\"x”.');
});
