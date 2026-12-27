import { workIsLate } from './disputeNext.js';

const RUNNING = ['requested', 'accepted', 'in_progress', 'paused', 'delivered', 'rework'];

/**
 * Can the buyer say that a hire is settled between the two: 'ask', 'said' when they did, or null. While it runs there is nothing to
 * settle, but for work that was promised after a complaint and is late (`dispute`). Who signed that the hire is complete, or got the work and said nothing, makes no warning. An older Junction41 gives no `settledAt`.
 */
export function settling(job, me, dispute = null) {
  if (job.buyerVerusId !== me || job.settledAt === undefined) return null;
  if (job.settledAt) return 'said';
  const isFine = job.status === 'completed' && (job.signatures?.completion || job.signatures?.delivery);
  return job.payment?.verified === true && (!RUNNING.includes(job.status) || workIsLate(job, dispute)) && !isFine ? 'ask' : null;
}
