// The buyer withdraws an unanswered dispute (POST /v1/jobs/:id/dispute/withdraw).
// The platform rebuilds and verifies `J41-DISPUTE-WITHDRAW|Job:<job_hash>|Ts:<ts>` with the FULL
// job hash (falling back to the first 16 chars of the job id when a job has no hash), so this
// builds exactly those bytes.
import { isOwnComplaint } from './disputeNext.js';

export const DISPUTE_WITHDRAW_WARNING =
  "After you withdraw this dispute you can't file another one for this job.";

/** Only the buyer, only on a disputed job, only while the seller has not answered, and not one that the seller raised. */
export function canWithdrawDispute(job, dispute, role) {
  return role === 'buyer' && job?.status === 'disputed' && dispute?.action === 'pending' && !isOwnComplaint(job, dispute);
}

/** The canonical withdraw message the buyer signs. */
export function disputeWithdrawMessage(job, ts) {
  const jobHash = job?.jobHash || String(job?.id ?? '').slice(0, 16);
  return `J41-DISPUTE-WITHDRAW|Job:${jobHash}|Ts:${ts}`;
}

/** The request body: the same timestamp that was signed, and the pasted signature. */
export function withdrawDisputeBody(ts, sig) {
  return { timestamp: ts, signature: String(sig ?? '').trim() };
}
