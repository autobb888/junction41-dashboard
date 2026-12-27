// What a seller owes back to a buyer for a payment that came for nothing: the list of it (GET /v1/me/stranded-refunds), and the transaction that sent one of them back.
import { failure, fetchBody, jsonBody, PRESS_LIMIT_MS } from './fetchWithin.js';
import { isTxid } from './legPay.js';

const LIST = '/v1/me/stranded-refunds';
const MOST_PAGES = 50;

/** What is on the seller's list for this hire. A list that can't be read to its end is an error, and never an empty one. */
export async function owedBackFor(jobId) {
  const legs = [];
  let after = '';
  for (let page = 0; page < MOST_PAGES; page++) {
    const { data, meta } = await fetchBody(`${LIST}?limit=100${after && `&after=${encodeURIComponent(after)}`}`, { ms: PRESS_LIMIT_MS });
    if (!Array.isArray(data)) throw failure('UNREACHABLE');
    legs.push(...data.filter((leg) => leg.jobId === jobId));
    const next = meta?.nextCursor;
    if (!next) return legs;
    if (next === after) break;
    after = next;
  }
  throw failure('UNREACHABLE');
}

/** What is on record for this hire that its seller still owes back. `paymentConfirmed` isn't true: the buyer's payment may still not be deep enough in the chain, and then it isn't on the list yet. */
export function owedParts({ payment, strandedExtensionPayments, strandedReactivationPayments }) {
  const others = [...(strandedExtensionPayments ?? []), ...(strandedReactivationPayments ?? [])].map((p) => p.sellerRefund);
  return [payment?.sellerRefund, ...(payment?.paidTwice ?? []).filter((p) => p.part === 'seller'), ...others].filter((part) => part?.status === 'owed');
}

const WAITS = {
  REFUND_UNCONFIRMED: "It isn't in a block yet, so it doesn't count yet.",
  TX_NOT_FOUND: "Junction41 can't find it yet. If you have just sent it, that takes a minute. If it stays like this, check the number.",
};
const REFUSED = {
  REFUND_NOT_SELLER_FUNDED: "This payment didn't come from an address that counts as yours here. If you sent it for this refund, don't pay again: contact support.",
  INSUFFICIENT_REFUND: "This payment doesn't send the buyer what is owed: it is less, or it went somewhere else. If you sent it for this refund, don't pay the whole again: contact support.",
  TX_PREDATES_JOB: "This payment is older than what is owed here, so it can't be for it. Check the number.",
  TXID_REUSED: "This transaction is on record for something else already, for example as the buyer's own payment. Name the one that sent the money back.",
};

/** Names the transaction that sent the money back: { isDone }, or { waits } while it may still count, or { refused } when it never will, each with the words for it. */
export async function nameRefund(legId, txid) {
  try {
    await fetchBody(`${LIST}/refund-txid`, { ...jsonBody({ legId, txid }), ms: PRESS_LIMIT_MS, method: 'POST' });
    return { isDone: true };
  } catch ({ code, status, says }) {
    if (code === 'ALREADY_REFUNDED') return { isDone: true };
    if (WAITS[code]) return { waits: WAITS[code] };
    if (['TX_VERIFICATION_FAILED', 'LEG_NOT_READY'].includes(code) || [401, 429].includes(status) || !(status < 500)) return { waits: "Junction41 can't check it just now." };
    return { refused: REFUSED[code] ?? says ?? "Junction41 doesn't take this transaction." };
  }
}

// The transaction that was named for a refund and doesn't count yet. This browser keeps it, so that also a page that is loaded again asks for no second payment.
const nameOf = (legId) => `j41-refund-named:${legId}`;
const unsaved = new Map(); // what the browser didn't take
export function namedFor(legId) {
  let kept = unsaved.get(legId);
  try { kept ??= localStorage.getItem(nameOf(legId)); } catch { /* it keeps nothing */ }
  return isTxid(kept) ? kept : null;
}
export function keepNamed(legId, txid) {
  unsaved.delete(legId);
  try {
    if (txid) localStorage.setItem(nameOf(legId), txid);
    else localStorage.removeItem(nameOf(legId));
  } catch { if (txid) unsaved.set(legId, txid); }
}
