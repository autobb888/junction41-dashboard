// The seller's no to a hire that nobody has paid (POST /v1/jobs/:id/decline). It counts for nobody. Junction41 calls such a hire cancelled, and says in
// `job.declined` why, in a sentence for the buyer. A Junction41 that doesn't take this no has no `declined` at all.
import { isSale } from './saleStage.js';

export const isDeclined = (job) => job?.status === 'cancelled' && Boolean(job.declined);
/** The state to show for a hire that is no order for data. */
export const shownStatus = (job) => (isDeclined(job) ? 'declined' : job.status);

/** An order for data is declined by the seller's program. */
export const canSayNo = (job) => 'declined' in job && !isSale(job) && ['requested', 'accepted'].includes(job.status)
  && !job.payment?.txid && !job.payment?.platformFeeTxid && !job.paymentsSeen?.length;

/** Why, in the words of the seller who picks it. The buyer reads Junction41's sentence for it. */
export const NO_REASONS = {
  invite_only: "I pick who can order this, and this buyer isn't one of them",
  no_time: 'I have no time for this now',
  not_mine: "I don't do what the buyer asks for",
  other: 'Something else',
};

/** Why Junction41 didn't take the no, and what to do now. `job` as it was when the button was pressed. */
export function noRefusal({ code, status, says }, job) {
  if (!(status < 500)) return "Junction41 didn't answer, so this page doesn't know whether it has your no. If the hire still waits for you, say it once more: it counts only once.";
  switch (code) {
    case 'PAYMENT_UNDER_WAY': return `A payment for this hire is here or on its way, so you can't say no any more. Nothing was changed. Do the work. Or tell the buyer that you can't: when they ${job.status === 'requested' ? 'cancel the hire' : 'open a dispute'}, you give the money back as usual.`;
    case 'INVALID_STATUS': return 'This hire has begun, or it is over, so there is nothing to say no to any more. This page now shows how it stands.';
    case 'VALIDATION_ERROR': return "Junction41 didn't take this. Write the note in plain letters, without signs that nobody can see, or leave it out.";
    default: return says ?? "That didn't work, and nothing was changed. Try again in a minute.";
  }
}
