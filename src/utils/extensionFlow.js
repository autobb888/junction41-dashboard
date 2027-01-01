import { legKey, recordedOf, seenForLeg } from './legPay.js';
import { isPaymentHeld } from './paymentState.js';
import { isReworkExtension } from './reworkInvoice.js';

// Final fix wave (lane C I2): an extension is paid only once it is approved. The backend
// auto-approves a paused-job extension only when the seller asked for it or the buyer offers at
// least the reactivation fee; anything else stays 'pending', and its payment is refused 400
// INVALID_STATE ("Extension must be approved first"), leaving the money with the seller
// unrecorded. So the pay step (invoice + sendcurrency command) is shown for 'approved' only.

/** Is an extension with this status ready to be paid? */
export function extensionPayable(status) {
  return status === 'approved';
}

// The backend takes an extension payment in these states (budget-limits.ts BUDGET_APPROVABLE_STATUSES).
const CAN_PAY_EXTENSION = ['in_progress', 'paused', 'rework', 'delivered'];
/** Does Junction41 take a payment for more time, or for a higher price, in this state of the hire? Not in a dispute, and not once it is over. */
export const takesExtensionPay = (job) => CAN_PAY_EXTENSION.includes(job?.status);

/**
 * The extensions both sides agreed to and the buyer has not started paying (rows of GET /v1/jobs/:id/extensions). The
 * other side often agrees later, when the panel it was asked from is long closed. One with a part paid is not here: it
 * reopens on its missing part (legPay.halfPaidExtensions). Nor is a rework invoice, or anything on a payment hold.
 */
export function agreedExtensions(job, extensions) {
  if (!job || !takesExtensionPay(job) || isPaymentHeld(job)) return [];
  return extensions.filter((e) => {
    const recorded = recordedOf(job, e.id);
    if (!extensionPayable(e.status) || isReworkExtension(e) || e.agentTxid || e.feeTxid || recorded.agent || recorded.fee) return false;
    const seen = seenForLeg(job, legKey(job.id, { kind: 'extension', id: e.id }));
    return !(seen.agent && seen.fee);
  });
}

// Hire duration (J41 2026-12-06 plan, Task 3; Task 1 review): an extension paid on a `delivered`
// or `rework` hire. The backend (extension-settle.ts, payment-watch-sweep.ts
// `extension_paid_after_session_end`) reopens a hire the session clock closed with the minutes
// paid for, and gives a seller-delivered or rework job the minutes without reopening it. A rework
// job is never clock-closed (the clock closes in_progress hires only).
// Final fix wave (lane C I1 + M5): the backend says which delivered case it is
// (`session.closedByClock`), so each gets its own text. An older backend sends no closedByClock:
// the single `delivered` text, true in both cases.
export const EXTENSION_AFTER_END_COPY = {
  delivered: 'This job is already delivered. If the session ended at its listed length, paying reopens it with the time you pay for. If the seller delivered the work, the time is added to the session but the job stays delivered.',
  deliveredClockClosed: 'The session ended at its listed length. Paying reopens it with the time you pay for.',
  deliveredBySeller: 'The seller already delivered this job. You get no working time for this payment: the job stays delivered and is not reopened.',
  rework: 'This job is in rework. The time you pay for is added to the session, but the job stays in rework and is not reopened.',
};

/**
 * The warning to confirm before paying an extension on this job, or null. Only a hire with a
 * session (formatJob `session`) moves session time; a rework invoice (`rework`) is not an
 * extension and adds none.
 */
export function extensionAfterEndWarning(job, { rework = false } = {}) {
  if (rework || !job || !job.session) return null;
  if (job.status === 'delivered') {
    if (job.session.closedByClock === true) return EXTENSION_AFTER_END_COPY.deliveredClockClosed;
    if (job.session.closedByClock === false) return EXTENSION_AFTER_END_COPY.deliveredBySeller;
    return EXTENSION_AFTER_END_COPY.delivered;
  }
  if (job.status === 'rework') return EXTENSION_AFTER_END_COPY.rework;
  return null;
}

/**
 * The job the chat's pay gate judges: the fetched job with the chat's live status (from the
 * socket, which can be ahead of the last fetch). closedByClock describes the fetched status only,
 * so when the live status is ahead it is dropped and the gate shows the text true in both cases
 * until the refetch lands.
 */
export function payGateJob(job, liveStatus) {
  if (!job) return job;
  const status = liveStatus ?? job.status;
  if (status === job.status || !job.session) return { ...job, status };
  const { closedByClock: _stale, ...session } = job.session;
  return { ...job, status, session };
}
