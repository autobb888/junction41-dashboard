// The buyer withdraws an unanswered dispute (POST /v1/jobs/:id/dispute/withdraw).
// The platform rebuilds and verifies `J41-DISPUTE-WITHDRAW|Job:<job_hash>|Ts:<ts>` with the FULL
// job hash (falling back to the first 16 chars of the job id when a job has no hash), so this
// builds exactly those bytes.
import { isOwnComplaint } from './disputeNext.js';
import { kindOfService } from './goods.js';

/** A dispute closes what is rented, and taking it back opens nothing: that ends the hire. The buyer has to read both before they sign. */
const CLOSES = {
  computer: "The way into the computer closes at once. If you take the dispute back later, it doesn't open again: this hire ends then, and what is left of the time isn't paid back.",
  model: "The model takes no more of your calls from then on. If you take the dispute back later, that stays so: this hire ends then, and what is left of the tokens isn't paid back.",
};
const ENDS = {
  computer: "If you take it back, this hire ends: the way into the computer doesn't open again, what is left of the time isn't paid back, and you can't open another dispute.",
  model: "If you take it back, this hire ends: the model takes no more of your calls, what is left of the tokens isn't paid back, and you can't open another dispute.",
};

/** What opening a dispute does to something rented. Null for everything else. */
export const closesText = (job) => CLOSES[kindOfService(job?.serviceType)] ?? null;
/** What taking it back does to something rented. Null for everything else. */
export const endsText = (job) => ENDS[kindOfService(job?.serviceType)] ?? null;
export const withdrawText = (job) => endsText(job) ?? "After you withdraw this dispute you can't file another one for this job.";
/** The same, for a step that waits for the phone. */
export const stepText = (job, action) => ({ dispute: closesText, dispute_withdraw: endsText }[action]?.(job) ?? null);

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
