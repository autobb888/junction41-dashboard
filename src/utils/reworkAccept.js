// The buyer accepts a rework offer (POST /v1/jobs/:id/dispute/rework-accept).
//
// J41 Task 5b item 4: the platform refuses a rework on a hire whose payment has not settled with
// 409 HIRE_PAYMENT_UNSETTLED; the buyer sees the server's message, not a generic error.

import { wordsFor } from './stepRefusals.js';

/** The server's wording (backend HIRE_PAYMENT_UNSETTLED_ERROR), for a body that carries only the code. */
export const HIRE_PAYMENT_UNSETTLED_MESSAGE = "The original payment for this job hasn't settled, so rework can't start.";

const FALLBACK = 'Failed to accept the rework';

/** The message for a failed rework-accept response body ({ error: { code, message } }). */
export function reworkAcceptErrorMessage(data) {
  const ours = wordsFor(data);
  if (ours) return ours;
  const e = data && data.error;
  if (e && e.message) return e.message;
  if (e && e.code === 'HIRE_PAYMENT_UNSETTLED') return HIRE_PAYMENT_UNSETTLED_MESSAGE;
  return FALLBACK;
}

/**
 * Send the signed acceptance. Resolves when accepted; throws an Error with the message to show, and the code of the refusal.
 * `text`: the yes itself, where the offer was signed too (signedSteps.js).
 */
export async function submitReworkAccept(fetchFn, { apiBase, jobId, timestamp, signature, text }) {
  const res = await fetchFn(`${apiBase}/v1/jobs/${jobId}/dispute/rework-accept`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...(text ? { text } : { timestamp }), signature: String(signature ?? '').trim() }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw Object.assign(new Error(reworkAcceptErrorMessage(data)), { code: data?.error?.code });
  }
}

// J41 Task 5b items 9 + 15: the seller is notified (job.dispute.rework_accept_refused) when the
// buyer's accept was refused for an unsettled hire. The dashboard has no notification list, so the
// seller's rework view shows it. The backend sends the text on the dispute
// (GET /v1/jobs/:id/dispute -> dispute.rework_accept_refused_message, null when its rule does not
// apply). The copy and rule below are only the fallback for an older backend without that field:
// they mirror the durable record (disputes.rework_accept_refused_cycle, mig 099).

/** Fallback only: the seller notice body (backend REWORK_ACCEPT_REFUSED_SELLER_BODY). */
export const REWORK_ACCEPT_REFUSED_NOTE = "The buyer tried to accept your rework offer, but the job's original payment hasn't settled, so the rework can't start.";

/** Backend hirePaymentUnsettled on formatJob's payment: a dead hire leg, or a late, missing or dead watch. */
export function hirePaymentUnsettled(payment) {
  if (!payment) return false;
  return payment.hireDead === true || ['late', 'missing', 'dead'].includes(payment.watchState);
}

/** The dispute cycle a row carries; a missing or invalid value reads as 1 (backend disputeCycleOf). */
function disputeCycleOf(dispute) {
  const n = Number(dispute?.dispute_cycle);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

/**
 * The rework offer is still open, the buyer's accept was refused in THIS dispute cycle, and the
 * hire is still unsettled: the backend's reworkRefusedOnUnsettledHire rule. Once the hire
 * settles the buyer can accept again, so the seller is back to waiting on the buyer.
 */
export function reworkAcceptRefused(job, dispute) {
  if (!dispute || dispute.action !== 'rework' || dispute.rework_accepted != null) return false;
  if (Number(dispute.rework_accept_refused_cycle) !== disputeCycleOf(dispute)) return false;
  return hirePaymentUnsettled(job?.payment);
}

/**
 * The refusal text for the seller's rework view, or null. The backend's field wins when present
 * (its null means no note); an older backend without it gets the local rule and copy.
 */
export function reworkRefusalNote(job, dispute) {
  if (!dispute) return null;
  if (Object.prototype.hasOwnProperty.call(dispute, 'rework_accept_refused_message')) {
    const m = dispute.rework_accept_refused_message;
    return typeof m === 'string' && m ? m : null;
  }
  return reworkAcceptRefused(job, dispute) ? REWORK_ACCEPT_REFUSED_NOTE : null;
}
