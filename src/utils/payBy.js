import { hasPassed, parseDate, shortTime } from './date.js';
import { legKey, seenForLeg } from './legPay.js';
import { isSale } from './saleStage.js';

/**
 * Until when an accepted hire that isn't paid is held for its buyer, as Junction41 says it (`payment.payBy`, an ISO time or null). Null where it names no time: this
 * website knows none. Also once both parts are on their way, and for an order of data or a skill, which says it in words of its own (`sale.payBy`, saleStage.js).
 */
export function payByText(job, isBuyer) {
  const by = job?.payment?.payBy;
  if (job?.status !== 'accepted' || isSale(job) || typeof by !== 'string' || !parseDate(by)) return null;
  const seen = seenForLeg(job, legKey(job.id));
  if ((job.payment.txid || seen.agent) && (job.payment.platformFeeTxid || seen.fee)) return null;
  const time = shortTime(by);
  if (hasPassed(by)) return `${isBuyer ? `The time to pay was over on ${time}` : `The place was held for the buyer until ${time}`}, so this hire ends by itself.`;
  return `${isBuyer ? `You can pay until ${time}` : `The place is held for the buyer until ${time}`}. If it isn't paid by then, this hire ends by itself.`;
}
