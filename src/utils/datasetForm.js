// The part of a hire that is about one dataset: everything, or which of its rows. DatasetHireFields.jsx draws the form, and
// `readDatasetForm` makes the question of it that is priced. Everything typed stays text until then.
import { checkQuestion, firstSecondOf, isStandardField, MAX_SALE_ROWS, saleLines } from '../sovdata/shared/index.ts';
import { conditionFromText, OPS_BY_TYPE, searchText } from './hirePrice.js';
import { editionText } from './listing.js';
import { shown } from './visibleText.js';

export const OP_LABELS = { eq: 'is', in: 'is one of', gte: 'is at least', lte: 'is at most', contains: 'contains' };

// For text, "contains" comes first: "is" needs the seller's exact spelling. For yes and no, "is one of" adds nothing.
const FORM_OPS = { string: ['contains', 'eq', 'in'], boolean: ['eq'] };
/** What the form offers for a column. */
export const opsFor = (field) => FORM_OPS[field.type] ?? OPS_BY_TYPE[field.type];

/** The columns the text box looks in: the seller's side searches these two types and no other. */
export const searchedColumns = (fields) => fields.filter((f) => f.type === 'string' || f.type === 'enum').map((f) => f.name);
/** The columns the rows can be sorted by. */
export const sortableColumns = (fields) => fields.filter((f) => f.type !== 'boolean').map((f) => f.name);

/** Do the rows say when they were seen, in the column that means the same in every dataset (rules, 4.7)? Then the form asks for a day. */
export const SEEN = 'observed_at';
export const hasSeen = (fields) => fields.some((f) => f.name === SEEN && isStandardField(f));

/**
 * Nothing asked yet. `buy` is 'rows' or 'whole'. A condition is { id, field, op, text, picked }: `text` is what was typed (a
 * value a line for "is one of"), `picked` the ticked values. `sort` is null or { field, dir: 'asc' | 'desc' }, `limit` typed text.
 * `since` is a day, YYYY-MM-DD: only rows that were seen on it or later.
 */
export const emptyForm = (dataset) => ({ buy: dataset.pricing ? 'rows' : 'whole', conditions: [], q: '', sort: null, limit: '', since: '' });
/** Whether something was asked in it. */
export const isFilled = (form, dataset) => form.buy !== emptyForm(dataset).buy || form.conditions.length > 0 || Boolean(form.q || form.sort || form.limit || form.since);

const blank = (field) => ({ field: field.name, op: opsFor(field)[0], text: '', picked: [] });

export function addCondition(form, fields) {
  const id = Math.max(0, ...form.conditions.map((c) => c.id)) + 1;
  return { ...form, conditions: [...form.conditions, { id, ...blank(fields[0]) }] };
}

export function changeCondition(form, id, change, fields) {
  const next = change.field ? blank(fields.find((f) => f.name === change.field)) : change;
  // A field for one value would run the lines of a list together: the first one that says something stays.
  const one = ({ text }) => (change.op && change.op !== 'in' ? { text: text.split('\n').find((line) => line.trim()) ?? '' } : {});
  return { ...form, conditions: form.conditions.map((c) => (c.id === id ? { ...c, ...next, ...one(c) } : c)) };
}

const columnIn = (datasets, name) => datasets.map(({ fields }) => fields.find((f) => f.name === name));

/**
 * The form for the dataset as the seller has it now. A condition keeps what still fits its column. One on a column that is gone
 * or of another type is emptied, and a sort by one that is gone stays, for `readDatasetForm` to name: a question with less in it
 * would be for other rows. What went without a trace in the form, `takenOut` says.
 */
export function carryForm(form, before, after) {
  const carried = (c) => {
    const [was, now] = columnIn([before, after], c.field);
    if (!now || now.type !== was?.type) return { id: c.id, ...blank(now ?? { name: c.field, type: 'string' }) };
    if (now.type !== 'enum') return c;
    return { ...c, text: now.values.includes(c.text) ? c.text : '', picked: c.picked.filter((v) => now.values.includes(v)) };
  };
  const stillSold = form.buy === 'whole' ? after.wholePrice : after.pricing;
  return {
    ...form, buy: stillSold ? form.buy : emptyForm(after).buy, q: searchedColumns(after.fields).length > 0 ? form.q : '',
    conditions: form.conditions.map(carried), since: hasSeen(after.fields) ? form.since ?? '' : '',
  };
}

/** What `carryForm` takes out of a question for rows, a sentence each: values of a fixed list, and the text to find. */
export function takenOut(form, before, after) {
  const carried = carryForm(form, before, after);
  if (form.buy === 'whole' || carried.buy === 'whole') return [];
  const values = form.conditions.flatMap((c, i) => {
    if (!columnIn([before, after], c.field).every((column) => column?.type === 'enum')) return [];
    const now = carried.conditions[i];
    const gone = c.op === 'in' ? c.picked.filter((v) => !now.picked.includes(v)) : [c.text].filter((v) => v && !now.text);
    return gone.map((v) => `‘${shown(v)}’ was taken out of your question: ${shown(c.field)} has no such value any more.`);
  });
  const text = form.q.trim();
  return [...new Set(values), ...(text && !carried.q ? [`Your text to find, ‘${shown(text)}’, was taken out: no column is left to look in.`] : []), ...(form.since && !carried.since ? [`Your day, ${form.since}, was taken out: the rows don't say any more when they were seen.`] : [])];
}

/** What the seller changed that touches a hire, a sentence each. */
export function datasetChanges(before, after) {
  const changes = [];
  if (before.edition?.number !== after.edition?.number && after.edition) changes.push(`This is ${editionText(after.edition)} now.`);
  for (const [key, costs, sold] of [['pricing', 'One row costs', 'by the row'], ['wholePrice', 'Everything costs', 'whole']]) {
    const [was, now] = [before[key], after[key]];
    if (was && !now) changes.push(`It is not sold ${sold} any more.`);
    else if (!was && now) changes.push(`${costs} ${now.amount} ${now.currency} now.`);
    else if (was && (Number(was.amount) !== Number(now.amount) || was.currency !== now.currency)) {
      changes.push(`${costs} ${now.amount} ${now.currency} now, not ${was.amount} ${was.currency}.`);
    }
  }
  const is = (fields, name) => JSON.stringify(fields.find((f) => f.name === name));
  const columns = [...new Set([...before.fields, ...after.fields].map((f) => f.name))].map((name) => {
    const [was, now] = [is(before.fields, name), is(after.fields, name)];
    return was === now ? null : `${shown(name)} is ${now === undefined ? 'gone' : was === undefined ? 'new' : 'different'}`;
  }).filter(Boolean);
  if (columns.length > 0) changes.push(`The columns changed: ${columns.join(', ')}.`);
  return changes;
}

/** What is kept of a question. Of the seller's only the type of the columns it names: `askedBefore` needs those. */
export const keptQuestion = (form, { edition, fields }) => ({
  edition: edition?.number, form,
  columns: fields.filter(({ name }) => form.conditions.some((c) => c.field === name)).map(({ name, type }) => ({ name, type })),
});

/** That question again, on the dataset as it is now: { form, says }. The form keeps what still fits, and `says` tells what went, a sentence each. */
export function askedBefore({ edition, form: asked, columns }, dataset) {
  const form = carryForm(asked, { fields: columns }, dataset);
  const says = takenOut(asked, { fields: columns }, dataset);
  if (form.buy !== asked.buy) says.unshift(`It is not sold ${asked.buy === 'whole' ? 'whole' : 'by the row'} any more.`);
  if (edition !== dataset.edition?.number) says.unshift('The seller has published a new edition since you were here. Check the price again.');
  return { form, ...(says.length > 0 && { says }) };
}

const noColumn = (name, instead) => `This dataset has no column ${shown(name)} any more. Choose another one, or ${instead}.`;

/**
 * The form as a question: { question, problems, first }. `problems` says what is wrong in words, by condition id, then 'q',
 * 'sort', 'limit', 'since' and 'filter' (all of it together); `first` is the first of them, or null. With a problem there is no question.
 */
export function readDatasetForm(form, { fields }) {
  if (form.buy === 'whole') return { question: { buy: 'whole' }, problems: {}, first: null };
  const problems = {};
  const asked = { buy: 'rows', where: [] };
  for (const { id, field: name, op, text, picked } of form.conditions) {
    const field = fields.find((f) => f.name === name);
    if (!field) { problems[id] = noColumn(name, 'remove this condition'); continue; }
    const got = conditionFromText({ op, text, texts: field.type === 'enum' ? picked : text.split('\n') }, field);
    if (got.ok) asked.where.push(got.condition);
    else problems[id] = got.message;
  }
  if (form.since) {
    const from = firstSecondOf(form.since);
    if (from === null) problems.since = 'Choose a day.';
    else if (hasSeen(fields)) asked.where.push({ field: SEEN, op: 'gte', value: from });
  }
  if (searchedColumns(fields).length > 0) {
    const search = searchText(form.q);
    if (search.ok) asked.q = search.text;
    else problems.q = search.message;
  }
  if (form.sort) {
    const { field: name } = form.sort;
    if (!fields.some((f) => f.name === name)) problems.sort = noColumn(name, 'leave the order to the seller');
    else if (!sortableColumns(fields).includes(name)) problems.sort = `Rows cannot be sorted by ${shown(name)}. Choose another column.`;
    asked.sort = form.sort;
  }
  const limit = form.limit.trim();
  if (limit) {
    asked.limit = /^\d+$/.test(limit) ? Number(limit) : NaN;
    if (!(asked.limit >= 1 && asked.limit <= MAX_SALE_ROWS)) problems.limit = `The number of rows is a whole number from 1 to ${MAX_SALE_ROWS.toLocaleString('en-US')}.`;
  }
  let question = null;
  if (Object.keys(problems).length === 0) {
    const checked = checkQuestion(asked, fields);
    if (checked.ok) question = checked.question;
    else problems.filter = 'This question is too long. Use fewer or shorter values.'; // what is left to refuse once each part is right
  }
  return { question, problems, first: Object.values(problems)[0] ?? null };
}

/** A question in the lines the phone shows before it is approved. None for everything, or for every row. */
export function questionLines(question) {
  // saleLines takes the terms of a whole sale. What a question does not hold is filled in here, and its lines are left out.
  return saleLines({ dataset: '', edition: 0, rows: 0, price: '', ...question }).filter((line) => /^(Question|Where|Sort|Limit): /.test(line));
}
