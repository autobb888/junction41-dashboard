import { isSealed, sealedTitle } from './sealedHire.js';
import { TEXTS_REMOVED } from './textsRemoved.js';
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

/** At most this many rows, if the buyer set that. Only the text that they signed has it. */
function limitOf({ canonical }) {
  try { return JSON.parse(canonical).limit ?? null; } catch { return null; }
}

/** What was bought, in one line: all of a dataset, or which rows of it. `limit`: at most this many. */
export function boughtWords({ datasetId, buy, limit, ...asked }) {
  if (buy === 'whole') return `All of ${datasetId}`;
  const question = datasetQuestionText({ ...asked, v: 2 });
  const where = question === EVERY_ROW ? '' : ` where ${question}`;
  if (limit) return `At most ${limit} ${limit === 1 ? 'row' : 'rows'} of ${datasetId}${where}`;
  return where ? `Rows of ${datasetId}${where}` : `Every row of ${datasetId}`;
}

/**
 * What a hire is for, in one line: the buyer's words, or which rows of which dataset. That has the id that the buyer signed,
 * not a title: the seller can change it after the order, and would speak in the buyer's own line. Once the texts of the job
 * are removed nothing of it is left, and it says that. For a sealed hire they are words of ours: nothing of it can be read here.
 */
export function hireWords(job) {
  if (job.textsRemovedAt) return TEXTS_REMOVED;
  if (isSealed(job)) return sealedTitle(job);
  const terms = job.datasetTerms;
  if (terms?.v !== 2) return job.description;
  return boughtWords({ ...terms, buy: job.sale?.buy, limit: limitOf(terms) });
}

/** The seller's count for a hire of the old listing without a catalog, in words. `paid`: its payment has arrived. */
export function datasetAnswerText(answer, currency, paid = true) {
  const coin = currency || '';
  const question = answer?.question && escaped(shown(answer.question));
  const asked = question ? `“${question}”` : 'this question';
  if (!answer || answer.kind === 'unread') {
    return 'The seller’s row count is not available yet.';
  }
  if (answer.kind === 'none') {
    return `The seller has no rows that contain ${asked}.`;
  }
  const rows = `${answer.matchCount} ${answer.matchCount === 1 ? 'row' : 'rows'}`;
  if (answer.kind === 'short') {
    return `The seller counted ${rows} for ${asked}. Those rows cost ${answer.price} ${coin}, and this hire ${paid ? 'paid' : 'pays'} ${answer.paid} ${coin}, so the rows ${paid ? 'stayed' : 'stay'} closed.`;
  }
  if (answer.kind === 'counted') {
    return `The seller counted ${rows} for ${asked}. The rows stay with the seller until your identity signs the open request.`;
  }
  return 'The seller’s row count is not available yet.';
}
