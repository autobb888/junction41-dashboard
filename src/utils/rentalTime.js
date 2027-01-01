// More time for a rented computer, by what Junction41 says became of it. The `status` of a request says all of that, so nobody here holds two times against each other.
import { parseDate } from './date.js';
import { halfPaidExtensions, legKey, seenForLeg, strandedNotices } from './legPay.js';
import { isReworkExtension } from './reworkInvoice.js';
import { isRental, overText, timeIsOver } from './sealedHire.js';

/** It was agreed to, and there is no time for it. What was paid for it goes back. */
const NOT_ADDED = ['expired', 'stranded', 'closed'];
const isMore = (job, e) => isRental(job) && !isReworkExtension(e);
export const isNotAdded = (job, e) => isMore(job, e) && NOT_ADDED.includes(e.status);

/**
 * Is a payment for more time on its way? One that is agreed and still stands once the time has ended was paid before that. `extensions`: the requests, as far as
 * the page reads them. The hire itself names those of which a payment is on record.
 */
export const isTimeComing = (job, extensions) => [...(extensions ?? []), ...(job?.extensionsAwaitingConfirmation ?? [])].some((e) => e?.status === 'approved' && isMore(job, e));

const COMING = 'for more time is on its way. The rental goes on once it is confirmed.';
export const TIME_COMING = `Your payment ${COMING}`;
/** What stands where the buttons are, once the time is over (timeIsOver). */
export const endText = (job, isBuyer, extensions) => (!isTimeComing(job, extensions) ? overText(isBuyer) : isBuyer ? TIME_COMING : `The buyer's payment ${COMING}`);
/** Would a yes to what came end a rental that has time left, or gets some? */
export const yesEndsRental = (job, extensions) => isRental(job) && (!timeIsOver(job) || isTimeComing(job, extensions));

const isLate = (job) => isRental(job) && timeIsOver(job);
/** Agreed, and it can still be paid: for a computer whose time has ended nobody is asked for money any more. */
export const stillToPay = (job, rows) => (isLate(job) ? [] : rows);
export const halfPaidNow = (job) => stillToPay(job, halfPaidExtensions(job));

/** What became of one request that was agreed to, for its buyer. */
export function requestText(job, e) {
  if (e.status === 'paid') return 'Paid';
  if (isNotAdded(job, e)) {
    return e.agentTxid || e.feeTxid || e.status === 'stranded' ? 'No time was added. What you paid for it comes back from the seller.'
      : "No time was added, because it wasn't paid in time. If you did pay, that comes back from the seller.";
  }
  const seen = seenForLeg(job, legKey(job.id, { kind: 'extension', id: e.id }));
  if (isLate(job) || ((e.agentTxid || seen.agent) && (e.feeTxid || seen.fee))) return 'Paid. Waiting for the payment to confirm.';
  return 'Not paid yet';
}

/** The last request, if no time came of it and nothing else on the page says so: { amount, text }, or null. */
export function lastNotAdded(job, extensions) {
  const last = extensions.filter((e) => isMore(job, e)).sort((a, b) => parseDate(b.createdAt) - parseDate(a.createdAt))[0];
  if (!last || !isNotAdded(job, last) || strandedNotices(job).some(({ id }) => id === last.id)) return null;
  return { amount: last.amount, text: requestText(job, last) };
}
