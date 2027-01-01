// More time for a rented computer, by what Junction41 says became of it. The `status` of a request says all of that, so nobody here holds two times against each other.
import { parseDate } from './date.js';
import { halfPaidExtensions, legKey, seenForLeg, strandedNotices } from './legPay.js';
import { isReworkExtension } from './reworkInvoice.js';
import { isRental, isRented, kindOfService, overText, timeIsOver } from './sealedHire.js';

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
/** Would a yes to what came end something rented that still runs, or that gets more time? */
export const yesEndsRental = (job, extensions) => isRented(job) && (!timeIsOver(job) || isTimeComing(job, extensions));
const YES = {
  computer: {
    warns: "If you end the rental now, what is left of the time isn't paid back. You don't have to: it ends by itself when the time is over.",
    button: 'End the rental now', phone: 'End it with Verus Mobile', title: 'End the rental', scan: 'One scan ends the rental.', command: 'end the rental now',
  },
  model: {
    warns: "If you stop using the model, this hire ends: it takes no more of your calls, and what is left of what you paid isn't paid back.",
    button: 'Stop using the model', phone: 'Stop with Verus Mobile', title: 'Stop using the model', scan: 'One scan ends your use of the model.', command: 'stop using the model',
  },
};
/** What the yes is called then, and what has to stand beside it. Null where it ends nothing that runs. */
export const yesWords = (job, extensions) => (yesEndsRental(job, extensions) ? YES[kindOfService(job.serviceType)] : null);

const isLate = (job) => isRental(job) && timeIsOver(job);
/** Agreed, and it can still be paid: for a computer whose time has ended nobody is asked for money any more. */
export const stillToPay = (job, rows) => (isLate(job) ? [] : rows);
export const halfPaidNow = (job) => stillToPay(job, halfPaidExtensions(job));

/** What became of one request that was agreed to, for its buyer. */
export function requestText(job, e) {
  if (e.status === 'paid') return 'Paid';
  const goesBack = isMore(job, e) && (job.strandedExtensionPayments ?? []).some((s) => s?.id === e.id); // the hire can know it before the list of the requests is read again
  if (isNotAdded(job, e) || goesBack) {
    return e.agentTxid || e.feeTxid || e.status === 'stranded' || goesBack ? 'No time was added. What you paid for it comes back from the seller.'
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
