import { isSealed } from './sealedHire.js';

export const REVIEWABLE_STATUSES = ['completed', 'delivered', 'disputed', 'cancelled'];

/** A paid job can take a review once it has ended, and during the delivery window. A hire within one brand never does, nor one that the seller declined. */
export function isJobReviewable(job) {
  if (!job || job.withinBrand || job.declined || !REVIEWABLE_STATUSES.includes(job.status)) return false;
  if (job.status === 'delivered' && job.reviewWindowExpiresAt && new Date(job.reviewWindowExpiresAt) < new Date()) {
    return false;
  }
  return true;
}

export function isNegativeJobOutcome(status) {
  return status === 'disputed' || status === 'cancelled';
}

/**
 * The buyer can sign a review: the job is reviewable and both payment legs are verified (`payment.verified` is
 * jobFullyPaid). The same rule as the backend's review gate (review-consent.ts reviewBlock: payment_verified and
 * platform_fee_verified), so an unpaid cancelled job offers no review the server would refuse.
 */
export function canLeaveReview(job) {
  return isJobReviewable(job) && job?.payment?.verified === true;
}

/** The review of a sealed hire goes along with the yes to the work, in one scan. So before that nothing on the page asks for it. */
export const comesWithYes = (job) => isSealed(job) && job.status === 'delivered';

/** The buyer can leave a review on its own now. */
export const offersReview = (job) => canLeaveReview(job) && !comesWithYes(job);

/** The buyer of a sealed hire said yes to the work, and was asked for a review there. A hire that its time ended has no such yes. */
const wasAsked = (job) => isSealed(job) && Boolean(job.signatures?.completion);

/**
 * The review window may open by itself (task 6 fix round 1, I-5): a paid job whose outcome is not cancelled or
 * disputed. Those keep a button the buyer presses, and so does a sealed hire that was accepted without a review.
 */
export function shouldAutoOpenReview(job) {
  return offersReview(job) && !isNegativeJobOutcome(job.status) && !wasAsked(job);
}
