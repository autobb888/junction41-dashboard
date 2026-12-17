import { hiddenIn, shown, spaced } from './visibleText.js';

const QUESTION = /^[a-z0-9](?:[a-z0-9 _.,:;!?'"()-]{0,198}[a-z0-9?!])?$/;

const QUESTION_RULE = 'letters a to z, numbers, spaces, and normal punctuation. It starts with a letter or a number, and ends with a letter, a number, ? or !, not a full stop.';

/** Currency-list price, then the listing price. A stored 0 does not hide a priced service. */
export function listedHirePrice(service, selected) {
  const chosen = Number(selected && selected.price);
  if (Number.isFinite(chosen) && chosen > 0) return chosen;
  const listed = Number(service && service.price);
  if (Number.isFinite(listed) && listed > 0) return listed;
  return 0;
}

// ── A question on a dataset, as it is typed ─────────────────────────────────
// What a question may hold is the shared rules' (src/sovdata/shared/question.ts), and datasetForm.js asks them. This says
// first, in words, what is wrong with what was typed.

export const MAX_CONDITIONS = 8;
const MAX_LIST_VALUES = 32;
const MAX_VALUE_CHARS = 256;
const MAX_SEARCHED_CHARS = 200;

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

/** A number as people write it, with a comma or a point for the decimals. null when it is not one. */
function decimal(text) {
  const t = String(text ?? '').trim();
  return DECIMAL.test(t) ? Number(t.replace(',', '.')) : null;
}

/** The digits of a number and where its point is: the same for 1000, 1000.0 and 1e+3. */
function digitsOf(text) {
  const [, sign, whole, part = '', exponent = '0'] = /^(-?)(\d*)(?:[.,](\d+))?(?:e([+-]\d+))?$/.exec(text);
  const all = (whole + part).replace(/^0+/, '');
  const digits = all.replace(/0+$/, '');
  return digits && `${sign}${digits}e${all.length - digits.length - part.length + Number(exponent)}`;
}

/**
 * The numbers in a condition that are read as another one, as { typed, read }: everyone who reads the question keeps about
 * 16 digits. `read` is how the phone writes it.
 */
export function roundedNumbers({ op, text }, field) {
  if (field?.type !== 'number') return [];
  return (op === 'in' ? text.split('\n') : [text]).map((line) => spaced(line).trim()).flatMap((typed) => {
    const value = decimal(typed);
    const read = String(value);
    return value === null || !Number.isFinite(value) || digitsOf(typed) === digitsOf(read) ? [] : [{ typed, read }];
  });
}

const refused = (message) => ({ ok: false, message });

/** "1,234" is 1.234 to some and 1234 to others; "0,234" and "1,23" can be read in one way only. */
function twoReadings(text) {
  const [, whole, rest] = /^(-?[1-9]\d{0,2}),(\d{3})$/.exec(String(text ?? '').trim()) ?? [];
  return whole ? `Did you mean ${whole}.${rest} or ${whole}${rest}? Write it without the comma.` : null;
}

function valueProblem(value, field) {
  const name = shown(field.name);
  if (field.type === 'number' && value === null) return `${name} takes a number, like 150 or 2,5.`;
  if (field.type === 'number') return Number.isFinite(value) ? null : `${name}: this number is too large.`;
  if (field.type === 'boolean') return typeof value === 'boolean' ? null : `Choose yes or no for ${name}.`;
  if (field.type === 'enum') return value !== '' && Array.isArray(field.values) && field.values.includes(value) ? null : `Choose a value for ${name} from the list.`;
  if (UNSAFE_TEXT.test(value) || hiddenIn(value).length > 0) return hiddenText(`The text for ${name}`);
  return [...value].length <= MAX_VALUE_CHARS ? null : `The text for ${name} can be at most ${MAX_VALUE_CHARS} characters.`;
}

/**
 * One line of the form as a condition. `text` is what was typed or chosen (`texts` for "is one of"); the value takes the
 * type the seller declared for the column.
 */
export function conditionFromText({ op, text, texts }, field) {
  const name = shown(field.name);
  const typed = (raw) => {
    if (field.type === 'enum') return String(raw ?? ''); // one of the seller's own values, as it is
    const t = spaced(raw).replace(/^ | $/g, ''); // trim() would also take a hidden character off an end, unseen
    if (field.type === 'number') return decimal(t);
    if (field.type === 'boolean') return { true: true, false: false }[t] ?? null;
    return field.type === 'string' && t === '' ? null : t;
  };
  const given = op === 'in' ? (texts ?? []).filter((t) => field.type === 'enum' || String(t ?? '').trim() !== '') : [text];
  const unclear = field.type === 'number' && given.map(twoReadings).find(Boolean);
  if (unclear) return refused(`${name}: ${unclear}`);
  const value = op === 'in' ? given.map(typed) : typed(text);
  if (value === null && field.type === 'string') return refused(`Type what ${name} should be.`);
  if (given.length > MAX_LIST_VALUES) return refused(`${name} can have at most ${MAX_LIST_VALUES} values.`);
  if (op === 'contains' && value.length > MAX_SEARCHED_CHARS) return refused(`The text for ${name} can be at most ${MAX_SEARCHED_CHARS} characters here, where an emoji counts as two.`);
  const problem = op === 'in' ? (value.length === 0 ? `Give at least one value for ${name}.` : value.map((v) => valueProblem(v, field)).find(Boolean))
    : valueProblem(value, field);
  return problem ? refused(problem) : { ok: true, condition: { field: field.name, op, value } };
}

/** The text to find, as it is sent: { ok, text }, empty when there is none. */
export function searchText(typed) {
  const text = spaced(typed).trim().toLowerCase();
  if (hiddenIn(typed).length > 0) return refused(hiddenText('The text to find'));
  if (UNSAFE_TEXT.test(String(typed)) || (text && !QUESTION.test(text))) return refused(`The text to find can be 200 characters: ${QUESTION_RULE}`);
  return { ok: true, text };
}
