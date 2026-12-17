// The part of a hire that is about one dataset: which rows, and how much to pay. DatasetHireFields.jsx draws the form,
// HireModal.jsx sends what `readDatasetForm` makes of it. Everything typed stays text until then.
import { conditionFromText, datasetAmount, datasetV2Terms, MAX_ROWS_PER_HIRE, NO_ROWS, OPS_BY_TYPE, OTHER_ROWS } from './hirePrice.js';

export const OP_LABELS = { eq: 'is', in: 'is one of', gte: 'is at least', lte: 'is at most', contains: 'contains' };

// For text, "contains" comes first: "is" needs the seller's exact spelling. For yes and no, "is one of" adds nothing.
const FORM_OPS = { string: ['contains', 'eq', 'in'], boolean: ['eq'] };
/** What the form offers for a column. */
export const opsFor = (field) => FORM_OPS[field.type] ?? OPS_BY_TYPE[field.type];

/** The columns the text box looks in: the seller's side searches these two types and no other. */
export const searchedColumns = (fields) => fields.filter((f) => f.type === 'string' || f.type === 'enum').map((f) => f.name);

/** A condition is { id, field, op, text, picked }: `text` is what was typed (a value a line for "is one of"), `picked` the ticked values. `payMore`: more than every row costs. */
export const EMPTY_FORM = { conditions: [], q: '', amount: '', payMore: false };

const blank = (field) => ({ field: field.name, op: opsFor(field)[0], text: '', picked: [] });

export function addCondition(form, fields) {
  const id = Math.max(0, ...form.conditions.map((c) => c.id)) + 1;
  return { ...form, conditions: [...form.conditions, { id, ...blank(fields[0]) }] };
}

export function changeCondition(form, id, change, fields) {
  const next = change.field ? blank(fields.find((f) => f.name === change.field)) : change;
  return { ...form, conditions: form.conditions.map((c) => (c.id === id ? { ...c, ...next } : c)) };
}

/**
 * The form after the seller changed the columns. A condition on a column that is not what it was is emptied, never dropped:
 * fewer conditions would be other rows.
 */
export function carryForm(form, before, after) {
  const same = (name) => JSON.stringify(before.find((f) => f.name === name)) === JSON.stringify(after.find((f) => f.name === name));
  const emptied = ({ id, field: name }) => ({ id, ...blank(after.find((f) => f.name === name) ?? { name, type: 'string' }) });
  return {
    ...form, payMore: false, q: searchedColumns(after).length > 0 ? form.q : '',
    conditions: form.conditions.map((c) => (same(c.field) ? c : emptied(c))),
  };
}

/** What the seller changed that touches a hire, a sentence each. `rowsBought` is how many rows the amount was to buy. */
export function datasetChanges(before, after, rowsBought = 0) {
  const changes = [];
  const price = ({ pricing }) => pricing && `${Number(pricing.amount)} ${pricing.currency}`;
  if (!after.pricing) changes.push('It is not sold by the row any more, only whole.');
  else if (price(before) !== price(after)) {
    changes.push(`One row costs ${after.pricing.amount} ${after.pricing.currency} now, not ${before.pricing.amount} ${before.pricing.currency}.`);
  }
  const is = (fields, name) => JSON.stringify(fields.find((f) => f.name === name));
  const columns = [...new Set([...before.fields, ...after.fields].map((f) => f.name))].map((name) => {
    const [was, now] = [is(before.fields, name), is(after.fields, name)];
    return was === now ? null : `${name} is ${now === undefined ? 'gone' : was === undefined ? 'new' : 'different'}`;
  }).filter(Boolean);
  if (columns.length > 0) changes.push(`The columns changed: ${columns.join(', ')}.`);
  if (after.rows === 0 && rowsBought > 0) changes.push(NO_ROWS);
  else if (typeof after.rows === 'number' && after.rows !== before.rows && after.rows < rowsBought) changes.push(`It has ${after.rows.toLocaleString('en-US')} ${after.rows === 1 ? 'row' : 'rows'} now.`);
  return changes;
}

/**
 * The form as a hire: { terms, pays: { amount, rows }, enough, problems, first }. `problems` says what is wrong in words, by
 * condition id, then 'q', 'filter' (the whole filter) and 'amount'; `first` is the first of them, or null. `enough` is what
 * every row costs, when the amount is more than that.
 */
export function readDatasetForm({ datasetId, fields, pricing, rows }, form) {
  const problems = {};
  const conditions = [];
  for (const { id, field: name, op, text, picked } of form.conditions) {
    const field = fields.find((f) => f.name === name);
    if (!field) { problems[id] = `This dataset has no column ${name} any more. Choose another one, or remove this condition.`; continue; }
    const got = conditionFromText({ op, text, texts: field.type === 'enum' ? picked : text.split('\n') }, field);
    if (got.ok) conditions.push(got.condition);
    else problems[id] = got.message;
  }
  const q = searchedColumns(fields).length > 0 ? form.q : '';
  const search = datasetV2Terms({ datasetId, fields, q });
  if (!search.ok) problems.q = search.message;
  const terms = datasetV2Terms({ datasetId, fields, conditions, q });
  if (!terms.ok && search.ok) problems.filter = terms.message;
  const complete = Object.keys(problems).length === 0;
  const pays = datasetAmount(form.amount, pricing?.amount, pricing?.currency, { rows, payMore: form.payMore });
  if (!pays.ok) problems.amount = pays.message;
  return { terms: complete ? terms.terms : null, pays: pays.ok ? pays : null, enough: pays.enough, problems, first: Object.values(problems)[0] ?? null };
}

const CHANGED = 'The seller may have changed it. Reload the page and start again.';
const REFUSALS = {
  DATASET_NOT_AVAILABLE: `This dataset is not for sale as it was when you opened it. ${CHANGED}`,
  SOLD_BY_DATASET: 'This seller sells by dataset. Choose one of its datasets and hire that.',
  VALIDATION_ERROR: `This dataset does not take this filter. ${CHANGED}`,
  DATASET_TERMS_REQUIRED: 'Say which rows you want before you hire.',
  CURRENCY_NOT_ACCEPTED: `This dataset is priced in another currency. ${CHANGED}`,
  DATA_AMOUNT_REQUIRED: 'The amount must be at least 0.0001.',
  AMOUNT_BELOW_SERVICE_PRICE: `The amount is less than the price of one row. ${CHANGED}`,
  DATASET_HIRE_TOO_LARGE: `One hire buys at most ${MAX_ROWS_PER_HIRE.toLocaleString('en-US')} rows. Pay less. ${OTHER_ROWS}`,
  TERMS_IN_DESCRIPTION: 'Ask for other rows: this value is the same as the public text of the hire.',
  SELLER_UNREACHABLE: 'The seller is offline right now. Try again later.',
  AGENT_OFFLINE: 'The seller is offline right now. Try again later.',
  SELF_HIRE_BLOCKED: 'This is your own dataset, so you cannot hire it.',
  CHAIN_SYNCING: 'Junction41 is catching up with the chain. Try again in a minute.',
  RPC_UNAVAILABLE: 'Junction41 could not read the chain. Try again in a minute.',
  RATE_LIMITED: 'That was many tries in a short time. Wait a minute and try again.',
};

/** Why the server refused a dataset hire, in plain words. */
export function datasetRefusalText(error) {
  return REFUSALS[error?.code] ?? error?.message ?? 'Could not create the signing request. Try again.';
}
