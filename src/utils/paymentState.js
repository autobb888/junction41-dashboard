// Payment-integrity display helpers (WS3 task 3.7). Pure functions so they can be tested.
import { halfPaidExtensions } from './legPay.js';
import { isSale } from './saleStage.js';
import { wordsFor } from './stepRefusals.js';

export const PAYMENT_COPY = {
  pending: 'Payment pending (waiting to be mined)',
  paused: 'Paused: payment not mined. Rebroadcast or wait.',
  awaiting: 'Awaiting confirmations',
  doubleSpent: 'Payment double-spent. Pay once more; it must confirm before work restarts.',
  expired: 'Payment expired. Pay once more; it must confirm before work restarts.',
  deliveredUnmined: 'Payment not mined yet. Completion waits for it.',
  // Final fix wave (lane C M4, ledger line 37): a hire leg died (double-spent or expired) and no
  // replacement mined. On a disputed, rework or completed job this is the only sign of it.
  hireDead: 'Your payment for this job never confirmed (it was double-spent or expired). This job is not paid.',
};

export const SELLER_COPY = {
  paused: "Paused: buyer's payment not mined yet.",
  doubleSpent: "Buyer's payment was double-spent. Waiting for a confirmed re-payment.",
  expired: "Buyer's payment expired. Waiting for a confirmed re-payment.",
  deliveredUnmined: "Buyer's payment not mined yet. Completion waits for it.",
  hireDead: "The buyer's payment for this job never confirmed (it was double-spent or expired). This job is not paid.",
};

// J41 Task 4b item 11: an extension payment that is recorded but not settled yet.
export const EXTENSION_COPY = {
  awaiting: 'Extension payment awaiting confirmations. The extra time or tokens start once it confirms.',
  late: 'Extension payment not mined in time. The extension is on hold until it confirms.',
  sellerAwaiting: "Buyer's extension payment is awaiting confirmations.",
  sellerLate: "Buyer's extension payment not mined in time. The extension is on hold until it confirms.",
  // Fix round 1 (I4): one leg paid, the other still owed. Named, not "awaiting confirmations".
  feeNeeded: 'Extension: fee payment still needed. The extra time or tokens start once both parts are paid.',
  agentNeeded: 'Extension: sovagent payment still needed. The extra time or tokens start once both parts are paid.',
  sellerFeeNeeded: "Buyer's extension: fee payment still needed.",
  sellerAgentNeeded: "Buyer's extension: payment to you still needed.",
};

// 409 codes from the pay routes. The backend sends the message; we only fall back to the code.
export const PAY_409_CODES = [
  'PAYMENT_HOLD',
  'JOB_FAILED',
  'PAYMENT_RETRY_USED',
  'UNCONFIRMED_CAP_EXCEEDED',
  'PAYMENT_NEEDS_CONFIRMATION',
  'PAYMENT_NOT_MINED',
];

/**
 * "Payment pending (block N of 5)", N = tip - firstSeenHeight + 1 clamped to 1..5. Without both
 * heights we show the wording without the block count.
 */
export function pendingText(firstSeenHeight, tip) {
  const first = Number(firstSeenHeight);
  const now = Number(tip);
  if (Number.isFinite(first) && Number.isFinite(now) && first > 0 && now >= first) {
    const n = Math.min(5, Math.max(1, now - first + 1));
    return `Payment pending (block ${n} of 5)`;
  }
  return PAYMENT_COPY.pending;
}

/** While no news comes of a job. The first is for somebody who may have paid it. */
export const AWAY = {
  paying: "Can't reach Junction41. If you have paid, don't pay again: it counts once it's found.",
  else: "Can't reach Junction41. What you see here may be out of date.",
};

/** Message for a failed pay-route response body ({ error: { code, message } }). */
export function apiErrorMessage(data, fallback = 'Action failed') {
  const e = data && data.error;
  if (!e) return fallback;
  const words = wordsFor(data);
  if (words) return words;
  if (e.message) return e.message;
  if (e.code && PAY_409_CODES.includes(e.code)) return e.code;
  return fallback;
}

export function isRetryReason(job) {
  return job?.status === 'failed'
    && ['PAYMENT_DOUBLE_SPENT', 'PAYMENT_EXPIRED'].includes(job?.failureReason);
}

/** A failed job that may accept a re-payment (the backend still 409s PAYMENT_RETRY_USED). */
export function canPayAgain(job) {
  // retryUsed: the single re-pay allowance is spent, so the button is hidden (not just 409'd).
  return isRetryReason(job) && job?.payment?.retryUsed !== true;
}

/** Legs whose txid the sweep nulled: the only ones the buyer should pay again. */
export function deadLegs(job) {
  if (!isRetryReason(job)) return { agent: false, fee: false };
  return { agent: !job.payment?.txid, fee: !job.payment?.platformFeeTxid };
}

/** A job paused because the buyer's payment is not mined: a payment hold, not an idle pause. */
export function isPaymentHeld(job) {
  return job?.status === 'paused' && job?.pauseReason === 'PAYMENT_NOT_MINED';
}

/**
 * Final fix wave (lane C I1): which "Session Paused" panel the buyer gets. null = none: the job
 * is not paused, or it is held for an unmined payment (the backend refuses reactivate and
 * extension there with 409 PAYMENT_HOLD, and the agent is not idle). 'paid' = reactivate or
 * extend for a fee; 'free' = resume at no cost.
 */
export function pausedSessionPanel(job) {
  if (job?.status !== 'paused' || isPaymentHeld(job)) return null;
  return (Number(job.lifecycle?.reactivationFee) || 0) > 0 ? 'paid' : 'free';
}

/**
 * Banner for the job page: { tone: 'warn' | 'error' | 'info', text } or null.
 */
export function paymentBanner(job, isBuyer = true) {
  if (!job || isSale(job)) return null; // the card of an order for a dataset says all of it, so that nothing beside it says something else
  if (isPaymentHeld(job)) {
    return { tone: 'warn', text: isBuyer ? PAYMENT_COPY.paused : SELLER_COPY.paused };
  }
  if (job.status === 'failed') {
    if (job.failureReason === 'PAYMENT_DOUBLE_SPENT') {
      return job.payment?.awaitingConfirmation
        ? { tone: 'info', text: PAYMENT_COPY.awaiting }
        : { tone: 'error', text: isBuyer ? PAYMENT_COPY.doubleSpent : SELLER_COPY.doubleSpent };
    }
    if (job.failureReason === 'PAYMENT_EXPIRED') {
      return job.payment?.awaitingConfirmation
        ? { tone: 'info', text: PAYMENT_COPY.awaiting }
        : { tone: 'error', text: isBuyer ? PAYMENT_COPY.expired : SELLER_COPY.expired };
    }
    return null;
  }
  // Final fix wave (lane C M4): a dead hire on any other status (disputed, rework, completed...).
  if (job.payment?.hireDead === true || job.payment?.watchState === 'dead') {
    return { tone: 'error', text: isBuyer ? PAYMENT_COPY.hireDead : SELLER_COPY.hireDead };
  }
  // Final review M-c: a delivered job is never held; its completion waits for a late payment.
  if (job.status === 'delivered' && ['late', 'missing'].includes(job.payment?.watchState)) {
    return { tone: 'warn', text: isBuyer ? PAYMENT_COPY.deliveredUnmined : SELLER_COPY.deliveredUnmined };
  }
  // A watched payment still waiting to be mined, in any live state (WS3 3.7b).
  if (job.payment?.watchState === 'pending' && !['completed', 'cancelled'].includes(job.status)) {
    return { tone: 'info', text: pendingText(job.payment?.firstSeenHeight, job.payment?.tipHeight) };
  }
  if (job.status === 'accepted' && job.payment?.txid && job.payment?.platformFeeTxid) {
    return { tone: 'info', text: pendingText(job.payment?.firstSeenHeight, job.payment?.tipHeight) };
  }
  return null;
}

/**
 * J41 Task 4b item 11: the extension-payment notice, from the job itself (backend
 * `extensionsAwaitingConfirmation`: open extension rows with a recorded, unsettled payment).
 * Shown while the list is non-empty; late wording when any recorded leg reads late / missing.
 * Returns { tone: 'warn' | 'info', text } or null.
 */
export function extensionAwaitingBanner(job, isBuyer = true) {
  const open = job && Array.isArray(job.extensionsAwaitingConfirmation) ? job.extensionsAwaitingConfirmation : [];
  if (open.length === 0) return null;
  if (open.some((e) => e && e.paymentLate === true)) {
    return { tone: 'warn', text: isBuyer ? EXTENSION_COPY.late : EXTENSION_COPY.sellerLate };
  }
  // Fix round 1 (I4): a half-paid extension names its missing leg.
  const [half] = halfPaidExtensions(job);
  if (half) {
    const feeMissing = !!half.legsRecorded?.agent;
    return { tone: 'warn', text: isBuyer
      ? (feeMissing ? EXTENSION_COPY.feeNeeded : EXTENSION_COPY.agentNeeded)
      : (feeMissing ? EXTENSION_COPY.sellerFeeNeeded : EXTENSION_COPY.sellerAgentNeeded) };
  }
  return { tone: 'info', text: isBuyer ? EXTENSION_COPY.awaiting : EXTENSION_COPY.sellerAwaiting };
}

/** What stands for the payment of a hire while there is none to wait for: it is paid once the seller has accepted it. */
export const NO_PAYMENT = { requested: 'Nothing to pay yet', cancelled: 'Not paid' };

/** The seller accepted it, and it ended because it wasn't paid in time. A buyer can only cancel before the seller accepts; a seller can decline after it too. */
export const endedUnpaid = (job) => job?.status === 'cancelled' && !job.declined && !isSale(job) && Boolean(job.signatures?.acceptance || (job.timestamps?.accepted && !job.payment?.verified));

/**
 * Does Junction41 take the report of a payment that came too late? (takesLateHireTxid in the backend.) A hire that ended
 * before December 2026 keeps the time it was accepted, and takes none.
 */
export const takesLatePayment = (job) => job?.status === 'cancelled' && !isSale(job) && !job.timestamps?.accepted && !job.payment?.txid;
