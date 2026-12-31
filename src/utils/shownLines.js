// The lines of a sealed hire that a side showed in its dispute, as Junction41 gives them to the two of them. Junction41 checked
// each proof when it took the line. This page doesn't check it again: it and the keys of the hire come from Junction41 as well,
// so that would prove nothing. The dispatcher checks it with its own keys (`j41-dispatcher dispute show`).
import { saleLines } from '../sovdata/shared/index.ts';
import { fileSize } from './chatMessage.js';
import { isSkill } from './goods.js';
import { rowsText } from './listing.js';
import { isSale } from './saleStage.js';
import { isRental, own, ownKind } from './sealedHire.js';
import { linesShown } from './visibleText.js';

/** The kinds whose words lie in JSON, beside what they are about. */
const WITH_MORE = ['delivery', 'extension_reason', 'budget_reason', 'rejection_reason'];
/** A longer one is folded. */
const FOLD_CHARS = 700;
const FOLD_LINES = 10;

const isThing = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const parsed = (text) => { try { const value = JSON.parse(text); return isThing(value) ? value : null; } catch { return null; } };

/** The order of data, of a skill or of a computer lies in JSON: here it is in the lines that the phone showed. One that isn't in its form stays as it is. */
function orderWords(text, job) {
  const order = parsed(text);
  try {
    if (typeof order?.dataset === 'string' && isSale(job)) return saleLines(order, job.sale.kind).join('\n');
  } catch { /* no good terms */ }
  if (typeof order?.note !== 'string' || !isRental(job)) return text;
  return [order.note, `SSH key: ${order.ssh}`].filter(Boolean).join('\n');
}

/** The same for what the seller sent: the list of the stored parts, or the way into the computer. */
function sentWords(text, job) {
  const sent = parsed(text);
  if (isSale(job) && Array.isArray(sent?.parts)) {
    const { rows, bytes, parts, dataset, edition } = sent;
    return `${isSkill(job.sale) ? 'Skill' : 'Dataset'}: ${dataset}\nEdition: ${edition}\nStored: ${rows > 0 ? rowsText(rows, bytes) : fileSize(bytes)}, in ${parts.length} ${parts.length === 1 ? 'part' : 'parts'}`;
  }
  if (!isRental(job) || !sent?.at) return text;
  const { at, user, hostKey } = sent;
  return [...(isThing(at) ? [`Host: ${at.host}`, `Port: ${at.port}`] : ["Through Junction41's relay"]), `User: ${user}`, `Key of the computer: ${hostKey}`].join('\n');
}

/** The words of one message: { by: 'buyer' | 'seller', what, text, amount }. Null where it isn't in the form that it has to have. */
function wordsOf({ frame, content }, job) {
  const { sender, kind } = parsed(frame)?.h ?? {};
  const what = ownKind(kind);
  if (!own({ buyer: 1, seller: 1 }, sender) || !what || typeof content !== 'string') return null;
  if (!WITH_MORE.includes(kind)) return { by: sender, what, text: content, amount: '' };
  const { text, amount, currency } = parsed(content) ?? {};
  if (typeof text !== 'string') return null;
  return { by: sender, what, text: kind === 'delivery' ? sentWords(text, job) : text, amount: typeof amount === 'string' && typeof currency === 'string' ? linesShown(`${amount} ${currency}`) : '' };
}

/** What stands for one entry of `shown`: `words` null where Junction41 or this page can't open it. In the order in which the server gives them, which is that of the hire. */
export function shownOf(shown, job) {
  if (!Array.isArray(shown)) return [];
  return shown.filter(isThing).map((s, i) => {
    const words = isThing(s.order) && typeof s.order.text === 'string' ? { by: 'buyer', what: 'Order', text: orderWords(s.order.text, job), amount: '' } : isThing(s.line) ? wordsOf(s.line, job) : null;
    return { key: `${s.no ?? 'order'}-${i}`, storedAt: s.storedAt, shownBy: s.shownBy, shownAt: s.shownAt, words: words && { ...words, text: linesShown(words.text) } };
  });
}

/** The beginning of a long text, or null for one that is shown whole. */
export function beginningOf(text) {
  const lines = text.split('\n');
  if (text.length <= FOLD_CHARS && lines.length <= FOLD_LINES) return null;
  const part = lines.slice(0, FOLD_LINES).join('\n');
  return part.length > FOLD_CHARS ? [...part.slice(0, FOLD_CHARS)].slice(0, -1).join('') : part;
}
