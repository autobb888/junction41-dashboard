// Final fix wave (lane C I2): an extension is paid only once it is approved. The backend
// auto-approves a paused-job extension only when the seller asked for it or the buyer offers at
// least the reactivation fee; anything else stays 'pending', and its payment is refused 400
// INVALID_STATE ("Extension must be approved first"), leaving the money with the seller
// unrecorded. So the pay step (invoice + sendcurrency command) is shown for 'approved' only.

/** Is an extension with this status ready to be paid? */
export function extensionPayable(status) {
  return status === 'approved';
}

// Hire duration (J41 2026-12-06 plan, Task 3; Task 1 review): an extension paid on a `delivered`
// or `rework` hire. The backend (extension-settle.ts, payment-watch-sweep.ts
// `extension_paid_after_session_end`) reopens a hire the session clock closed with the minutes
// paid for, and gives a seller-delivered or rework job the minutes without reopening it.
// formatJob cannot tell the two delivered cases apart (`delivery` is null when the delivery has
// no hash, as a clock close never has), so the delivered text is true in both. A rework job is
// never clock-closed (the clock closes in_progress hires only).
export const EXTENSION_AFTER_END_COPY = {
  delivered: 'This job is already delivered. If the session ended at its listed length, paying reopens it with the time you pay for. If the seller delivered the work, the time is added to the session but the job stays delivered.',
  rework: 'This job is in rework. The time you pay for is added to the session, but the job stays in rework and is not reopened.',
};

/**
 * The warning to confirm before paying an extension on this job, or null. Only a hire with a
 * session (formatJob `session`) moves session time; a rework invoice (`rework`) is not an
 * extension and adds none.
 */
export function extensionAfterEndWarning(job, { rework = false } = {}) {
  if (rework || !job || !job.session) return null;
  if (job.status === 'delivered') return EXTENSION_AFTER_END_COPY.delivered;
  if (job.status === 'rework') return EXTENSION_AFTER_END_COPY.rework;
  return null;
}
