import { rowsForAmount } from './hirePrice.js';
import { escaped, shown } from './visibleText.js';

const EVERY_ROW = 'every row';
const OP_WORDS = { eq: 'is', in: 'is', gte: 'at least', lte: 'at most', contains: 'contains' };

// A buyer typed these, perhaps in another program. Unless each is a single word they are put in quotes, so none can read as more
// of the sentence, and what cannot be seen in them is named.
function said(values) {
  const texts = values.map((v) => (typeof v === 'boolean' ? (v ? 'yes' : 'no') : shown(v)));
  return texts.every((text) => /^[\p{L}\p{N}_.-]+$/u.test(text)) ? texts : texts.map((text) => `‘${escaped(text)}’`);
}

function conditionText({ field, op, value }) {
  const values = said(Array.isArray(value) ? value : [value]);
  const list = values.length > 1 ? `${values.slice(0, -1).join(', ')} or ${values.at(-1)}` : values.join('');
  return `${field} ${OP_WORDS[op] ?? op} ${list}`;
}

/** What a dataset hire asked for, in plain words. Reads the old free-form terms and the filter of a catalog dataset. */
export function datasetQuestionText(terms) {
  if (!terms) return '';
  if (terms.v === 2) {
    const parts = (Array.isArray(terms.where) ? terms.where : []).filter(Boolean).map(conditionText);
    if (terms.q) parts.push(`the row contains ${said([terms.q])}`);
    return parts.join(' and ') || EVERY_ROW;
  }
  if (typeof terms.q === 'string' && terms.q.trim()) return shown(terms.q.trim());
  return [terms.color, terms.kind, terms.taste].filter((part) => typeof part === 'string' && part.trim()).join(', ');
}

/** What a hire is for, in one line: the buyer's words, or which rows of a catalog dataset (by its id, or `title` if known). */
export function hireWords(job, title) {
  const terms = job.datasetTerms;
  if (terms?.v !== 2) return job.description;
  const name = title || terms.datasetId;
  const asked = datasetQuestionText(terms);
  return asked === EVERY_ROW ? `Every row of ${name}` : `Rows of ${name} where ${asked}`;
}

/** The seller's count for a hire, in words. `terms` are the job's; `paid`: its payment has arrived. */
export function datasetAnswerText(answer, currency, terms, paid = true) {
  const coin = currency || '';
  const catalog = terms?.v === 2;
  const question = catalog ? datasetQuestionText(terms) : answer?.question && escaped(shown(answer.question));
  const asked = question ? `“${question}”` : 'this question';
  if (!answer || answer.kind === 'unread') {
    return 'The seller’s row count is not available yet.';
  }
  if (answer.kind === 'none') {
    return catalog ? `No row of this dataset matches ${asked}.` : `The seller has no rows that contain ${asked}.`;
  }
  const rows = `${answer.matchCount} ${answer.matchCount === 1 ? 'row' : 'rows'}`;
  if (answer.kind === 'short' && catalog) {
    // A catalog dataset is sold by the row: a smaller payment opens the first rows it covers.
    const bought = rowsForAmount(answer.paid, terms.unitPrice);
    const part = bought ? `the first ${bought.toLocaleString('en-US')} of them` : 'some of them, not all';
    return `The seller counted ${rows} for ${asked}. This hire ${paid ? 'paid' : 'pays'} ${answer.paid} ${coin}, which buys ${part}.`;
  }
  if (answer.kind === 'short') {
    return `The seller counted ${rows} for ${asked}. Those rows cost ${answer.price} ${coin}, and this hire ${paid ? 'paid' : 'pays'} ${answer.paid} ${coin}, so the rows ${paid ? 'stayed' : 'stay'} closed.`;
  }
  if (answer.kind === 'counted') {
    return `The seller counted ${rows} for ${asked}. The rows stay with the seller until your identity signs the open request.`;
  }
  return 'The seller’s row count is not available yet.';
}
