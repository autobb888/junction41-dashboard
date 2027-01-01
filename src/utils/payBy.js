import { hasPassed, parseDate, shortTime } from './date.js';
import { isComing, legKey, seenForLeg } from './legPay.js';
import { isSale } from './saleStage.js';

/**
 * Until when an accepted hire that isn't paid is held for its buyer, as Junction41 says it (`payment.payBy`, an ISO time or null). Null where it names no time: this
 * website knows none. Also for an order of data or a skill, which says it in words of its own (`sale.payBy`, saleStage.js).
 */
export function payByOf(job) {
  const by = job?.payment?.payBy;
  return job?.status === 'accepted' && !isSale(job) && typeof by === 'string' && parseDate(by) ? by : null;
}

/** Is that time over? Then nothing is asked for and no code stands any more: what is paid now races with the end of the hire, and has to come back. */
export const payTimeIsOver = (job) => hasPassed(payByOf(job));

/** That time in words, for the buyer or the seller. Null where none is named, and once both parts are on their way. */
export function payByText(job, isBuyer) {
  const by = payByOf(job);
  if (by === null) return null;
  const seen = seenForLeg(job, legKey(job.id));
  if ((job.payment.txid || isComing(seen.agent)) && (job.payment.platformFeeTxid || isComing(seen.fee))) return null;
  const time = shortTime(by);
  if (hasPassed(by)) return `${isBuyer ? `The time to pay was over on ${time}` : `The place was held for the buyer until ${time}`}, so this hire ends by itself.${isBuyer ? " Don't pay any more." : ''}`;
  return `${isBuyer ? `You can pay until ${time}` : `The place is held for the buyer until ${time}`}. If it isn't paid by then, this hire ends by itself.`;
}
