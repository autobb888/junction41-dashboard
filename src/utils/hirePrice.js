import { hiddenIn, spaced } from './visibleText.js';

const COLOR = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const KIND = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const QUESTION = /^[a-z0-9](?:[a-z0-9 _.,:;!?'"()-]{0,198}[a-z0-9?!])?$/;

const QUESTION_RULE = 'letters a to z, numbers, spaces, and normal punctuation. It starts with a letter or a number, and ends with a letter, a number, ? or !, not a full stop.';

/** Public job line for a SovData hire. The question stays out of this text. */
export const DATASET_PUBLIC_DESCRIPTION = 'Paid rows from this listing.';

/** Currency-list price, then the listing price. A stored 0 does not hide a priced service. */
export function listedHirePrice(service, selected) {
  const chosen = Number(selected && selected.price);
  if (Number.isFinite(chosen) && chosen > 0) return chosen;
  const listed = Number(service && service.price);
  if (Number.isFinite(listed) && listed > 0) return listed;
  return 0;
}

/** SovData hire filter. At least one of color, kind, taste, or a short question. */
export function datasetTermsFromFields({ color, kind, taste, q } = {}) {
  const terms = {};
  const fields = [
    ['color', color, COLOR, 'Color must be a short word, like red.'],
    ['kind', kind, KIND, 'Kind must be a short word.'],
    ['taste', taste, KIND, 'Taste must be a short word.'],
    ['q', q, QUESTION, `The question can be 200 characters: ${QUESTION_RULE}`],
  ];
  for (const [key, raw, pattern, message] of fields) {
    if (hiddenIn(raw).length > 0) return refused(hiddenText(`The ${key === 'q' ? 'question' : key}`));
    const value = spaced(raw).trim().toLowerCase();
    if (!value) continue;
    if (!pattern.test(value)) return { ok: false, message };
    terms[key] = value;
  }
  if (!terms.color && !terms.kind && !terms.taste && !terms.q) {
    return { ok: false, message: 'Name the rows: a color, a kind, a taste, or a short question.' };
  }
  return { ok: true, terms };
}

/** Website SovData hire: one question, not the labour form. */
export function datasetQuestionTerms(q) {
  if (!String(q || '').trim()) return { ok: false, message: 'Ask which rows you want.' };
  const terms = datasetTermsFromFields({ q });
  if (!terms.ok) return terms;
  if (terms.terms.q === DATASET_PUBLIC_DESCRIPTION.toLowerCase()) {
    return { ok: false, message: 'Ask for the rows in your own words.' };
  }
  return terms;
}

// ── A hire of one dataset from a seller's catalog ───────────────────────────
// The server checks, writes and hashes the terms (backend src/marketplace/dataset-terms.ts). This side only builds the
// object it is sent, and says first, in words, what the server would refuse. The shared cases are in
// src/test-fixtures/dataset-terms-goldens.json.

/** One hire buys at most this many rows (the server's DATASET_HIRE_TOO_LARGE). */
export const MAX_ROWS_PER_HIRE = 20_000;
export const MAX_CONDITIONS = 8;
export const MAX_LIST_VALUES = 32;
const MAX_VALUE_CHARS = 256;
const MAX_TERMS_BYTES = 8192;

/** What each type of column can be asked, in the order the form offers it. */
export const OPS_BY_TYPE = {
  string: ['eq', 'contains', 'in'],
  enum: ['eq', 'in'],
  number: ['gte', 'lte', 'eq', 'in'],
  boolean: ['eq', 'in'],
};

const UNSAFE_TEXT = /[\p{Cc}\p{Zl}\p{Zp}\p{Cs}]/u;
const hiddenText = (what) => `${what} has a hidden character. Remove it, or type the text again.`;
const DECIMAL = /^-?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/;

/** A number as people write it, with a comma or a point for the decimals. null when it is not one, or loses digits. */
function decimal(text) {
  const t = String(text ?? '').trim();
  if (!DECIMAL.test(t) || t.replace(/[-.,]/g, '').replace(/^0+/, '').length > 15) return null;
  return Number(t.replace(',', '.'));
}

const refused = (message) => ({ ok: false, message });

/** "1,234" is 1.234 to some and 1234 to others; "0,234" and "1,23" can be read in one way only. */
function twoReadings(text) {
  const [, whole, rest] = /^(-?[1-9]\d{0,2}),(\d{3})$/.exec(String(text ?? '').trim()) ?? [];
  return whole ? `Did you mean ${whole}.${rest} or ${whole}${rest}? Write it without the comma.` : null;
}

function valueProblem(value, field) {
  if (field.type === 'number') return typeof value === 'number' && Number.isFinite(value) ? null : `${field.name} takes a number, like 150 or 2,5.`;
  if (field.type === 'boolean') return typeof value === 'boolean' ? null : `Choose yes or no for ${field.name}.`;
  if (field.type === 'enum') return Array.isArray(field.values) && field.values.includes(value) ? null : `Choose a value for ${field.name} from the list.`;
  if (typeof value !== 'string') return `${field.name} takes text.`;
  if (UNSAFE_TEXT.test(value) || hiddenIn(value).length > 0) return hiddenText(`The text for ${field.name}`);
  return [...value].length <= MAX_VALUE_CHARS ? null : `The text for ${field.name} can be at most ${MAX_VALUE_CHARS} characters.`;
}

/**
 * One line of the form as a condition. `text` is what was typed or chosen (`texts` for "is one of"); the value takes the
 * type the seller declared for the column.
 */
export function conditionFromText({ op, text, texts }, field) {
  const typed = (raw) => {
    if (field.type === 'enum') return String(raw ?? ''); // one of the seller's own values, as it is
    const t = spaced(raw).replace(/^ | $/g, ''); // trim() would also take a hidden character off an end, unseen
    if (field.type === 'number') return decimal(t);
    if (field.type === 'boolean') return { true: true, false: false }[t] ?? null;
    return field.type === 'string' && t === '' ? null : t;
  };
  const given = op === 'in' ? (texts ?? []).filter((t) => field.type === 'enum' || String(t ?? '').trim() !== '') : [text];
  const unclear = field.type === 'number' && given.map(twoReadings).find(Boolean);
  if (unclear) return refused(`${field.name}: ${unclear}`);
  const value = op === 'in' ? given.map(typed) : typed(text);
  if (value === null && field.type === 'string') return refused(`Type what ${field.name} should be.`);
  const problem = op === 'in' ? (value.length === 0 ? `Give at least one value for ${field.name}.` : value.map((v) => valueProblem(v, field)).find(Boolean))
    : valueProblem(value, field);
  return problem ? refused(problem) : { ok: true, condition: { field: field.name, op, value } };
}

/** The terms of a hire of a catalog dataset: {v:2, dataset, where:[{field, op, value}], q}. No condition is every row. */
export function datasetV2Terms({ datasetId, fields, conditions = [], q = '' }) {
  if (conditions.length > MAX_CONDITIONS) return refused(`A hire can have at most ${MAX_CONDITIONS} conditions.`);
  const where = [];
  for (const { field: name, op, value } of conditions) {
    const field = (Array.isArray(fields) ? fields : []).find((f) => f.name === name);
    if (!field) return refused('Choose a column of this dataset.');
    if (!OPS_BY_TYPE[field.type]?.includes(op)) return refused(`Choose another comparison for ${name}.`);
    const values = op === 'in' ? value : [value];
    if (!Array.isArray(values) || values.length === 0) return refused(`Give at least one value for ${name}.`);
    if (values.length > MAX_LIST_VALUES) return refused(`${name} can have at most ${MAX_LIST_VALUES} values.`);
    const problem = values.map((v) => valueProblem(v, field)).find(Boolean);
    if (problem) return refused(problem);
    where.push({ field: name, op, value });
  }
  const terms = { v: 2, dataset: datasetId, where };
  const text = spaced(q).trim().toLowerCase();
  if (hiddenIn(q).length > 0) return refused(hiddenText('The text to find'));
  if (UNSAFE_TEXT.test(String(q)) || (text && !QUESTION.test(text))) return refused(`The text to find can be 200 characters: ${QUESTION_RULE}`);
  if (text) terms.q = text;
  if (datasetId === 'default' && where.length === 0 && !text) return refused('Ask which rows you want.');
  if (new TextEncoder().encode(JSON.stringify(terms)).length > MAX_TERMS_BYTES) return refused('This filter is too long. Use fewer or shorter values.');
  return { ok: true, terms };
}

/** An amount in whole steps of 0.00000001, so a division loses no row. null when it is not an amount. */
function steps(amount) {
  const text = typeof amount === 'number' && Number.isFinite(amount) ? amount.toFixed(8) : String(amount ?? '').trim();
  const [, whole, rest = ''] = /^(\d+)(?:\.(\d{1,8}))?$/.exec(text) ?? [];
  return whole === undefined ? null : BigInt(whole + rest.padEnd(8, '0'));
}

/** How many rows an amount pays for at a price per row: whole rows only. null when there is no price. */
export function rowsForAmount(amount, unitPrice) {
  const paid = steps(amount);
  const unit = steps(unitPrice);
  return paid === null || !unit ? null : Number(paid / unit);
}

/** What a number of rows costs. null when there is no price. */
export function priceOfRows(rows, unitPrice) {
  const unit = steps(unitPrice);
  return unit ? Number(unit * BigInt(rows)) / 1e8 : null;
}

/** The amount that pays for a number of rows. The signed line has 4 decimals, so it is rounded up to them. null when there is no price. */
export function amountForRows(rows, unitPrice) {
  const unit = steps(unitPrice);
  return unit ? Number((unit * BigInt(rows) + 9999n) / 10000n) / 1e4 : null;
}

/** How to buy more than one hire holds. Every hire starts at the first row that matches. */
export const OTHER_ROWS = 'For other rows, hire again with a different condition: the same one gives the same rows again.';

/**
 * What the buyer typed as the amount to pay, and how many rows it buys: never more than the dataset has (`rows`, 0 when the
 * seller does not say). `enough` is there when the amount is more than every row costs; that goes only with `payMore`.
 */
export function datasetAmount(text, unitPrice, currency = '', { rows: has = 0, payMore = false } = {}) {
  const unit = steps(unitPrice);
  if (!unit) return refused('This dataset has no price, so it cannot be hired.');
  const coin = currency ? ` ${currency}` : '';
  const unclear = twoReadings(text);
  if (unclear) return refused(unclear);
  const amount = decimal(text);
  if (amount === null || amount < 0) return refused('Write the amount as a number, like 0.25 or 0,25.');
  if (/[.,]\d{4}\d*[1-9]/.test(String(text))) return refused('The amount can have at most 4 decimals.');
  const bought = rowsForAmount(amount, unitPrice);
  if (bought < 1) return refused(`The amount must be at least ${Number(unitPrice)}${coin}, the price of one row.`);
  const all = has > 0 ? amountForRows(has, unitPrice) : Infinity;
  const tooMuch = `This dataset has ${has.toLocaleString('en-US')} ${has === 1 ? 'row' : 'rows'}, and ${all}${coin} is enough for all of them.`;
  if (bought > MAX_ROWS_PER_HIRE) {
    if (has > 0 && has <= MAX_ROWS_PER_HIRE) return refused(`${tooMuch} Pay that or less.`);
    return refused(`One hire buys at most ${MAX_ROWS_PER_HIRE.toLocaleString('en-US')} rows. Pay ${priceOfRows(MAX_ROWS_PER_HIRE, unitPrice)}${coin} or less. ${OTHER_ROWS}`);
  }
  if (amount > all && !payMore) return { ...refused(`${tooMuch} Pay that or less, or say that you want to pay more.`), enough: all };
  return { ok: true, amount, rows: has > 0 ? Math.min(bought, has) : bought, ...(amount > all ? { enough: all } : {}) };
}
