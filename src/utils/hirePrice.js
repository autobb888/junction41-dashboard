const COLOR = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const KIND = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const QUESTION = /^[a-z0-9](?:[a-z0-9 _.,:;!?'"()-]{0,198}[a-z0-9?!])?$/;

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
    ['q', q, QUESTION, 'The question can be 200 characters: letters, numbers, spaces, and normal punctuation.'],
  ];
  for (const [key, raw, pattern, message] of fields) {
    const value = String(raw || '').trim().toLowerCase();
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
const DECIMAL = /^-?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/;

/** A number as people write it, with a comma or a point for the decimals. null when it is not one, or loses digits. */
function decimal(text) {
  const t = String(text ?? '').trim();
  if (!DECIMAL.test(t) || t.replace(/[-.,]/g, '').replace(/^0+/, '').length > 15) return null;
  return Number(t.replace(',', '.'));
}

const refused = (message) => ({ ok: false, message });

function valueProblem(value, field) {
  if (field.type === 'number') return typeof value === 'number' && Number.isFinite(value) ? null : `${field.name} takes a number, like 150 or 2,5.`;
  if (field.type === 'boolean') return typeof value === 'boolean' ? null : `Choose yes or no for ${field.name}.`;
  if (field.type === 'enum') return Array.isArray(field.values) && field.values.includes(value) ? null : `Choose a value for ${field.name} from the list.`;
  if (typeof value !== 'string') return `${field.name} takes text.`;
  if (UNSAFE_TEXT.test(value)) return `The text for ${field.name} holds a character that cannot be sent. Type it again.`;
  return [...value].length <= MAX_VALUE_CHARS ? null : `The text for ${field.name} can be at most ${MAX_VALUE_CHARS} characters.`;
}

/**
 * One line of the form as a condition. `text` is what was typed or chosen (`texts` for "is one of"); the value takes the
 * type the seller declared for the column.
 */
export function conditionFromText({ op, text, texts }, field) {
  const typed = (raw) => {
    const t = String(raw ?? '').trim();
    if (field.type === 'number') return decimal(t);
    if (field.type === 'boolean') return { true: true, false: false }[t] ?? null;
    return field.type === 'string' && t === '' ? null : t;
  };
  const value = op === 'in' ? (texts ?? []).filter((t) => String(t ?? '').trim() !== '').map(typed) : typed(text);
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
  const text = String(q).trim().toLowerCase();
  if (UNSAFE_TEXT.test(String(q)) || (text && !QUESTION.test(text))) {
    return refused('The text to find can be 200 characters: letters a to z, numbers, spaces, and normal punctuation. It starts with a letter or a number.');
  }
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

/** What the buyer typed as the amount to pay, and how many rows it buys. The signed line has 4 decimals. */
export function datasetAmount(text, unitPrice, currency = '') {
  const unit = steps(unitPrice);
  if (!unit) return refused('This dataset has no price, so it cannot be hired.');
  const coin = currency ? ` ${currency}` : '';
  const amount = decimal(text);
  if (amount === null || amount < 0) return refused('Write the amount as a number, like 0.25 or 0,25.');
  if (/[.,]\d{4}\d*[1-9]/.test(String(text))) return refused('The amount can have at most 4 decimals.');
  const rows = rowsForAmount(amount, unitPrice);
  if (rows < 1) return refused(`The amount must be at least ${Number(unitPrice)}${coin}, the price of one row.`);
  if (rows > MAX_ROWS_PER_HIRE) {
    return refused(`One hire buys at most ${MAX_ROWS_PER_HIRE.toLocaleString('en-US')} rows. Pay ${priceOfRows(MAX_ROWS_PER_HIRE, unitPrice)}${coin} or less, or hire it in parts.`);
  }
  return { ok: true, amount, rows };
}
