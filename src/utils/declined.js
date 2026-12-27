// The seller's no to a hire that they haven't taken, or that nobody has paid (POST /v1/jobs/:id/decline). What was paid for it goes back to the buyer.
// Junction41 calls such a hire cancelled, and says in `job.declined` why, in a sentence for the buyer. A Junction41 that doesn't take this no has no
// `declined` at all.
import defaults from '../rules/defaults.json' with { type: 'json' };
import { isSale } from './saleStage.js';

export const isDeclined = (job) => job?.status === 'cancelled' && Boolean(job.declined);
/** The state to show for a hire that is no order for data. */
export const shownStatus = (job) => (isDeclined(job) ? 'declined' : job.status);

/** What the buyer has paid for this hire, or is paying, and gets back after a no: the 'price' from the seller, only the 'fee' from Junction41, or nothing (null). */
export function afterNo({ payment, paymentsSeen }) {
  if (payment?.txid || paymentsSeen?.some((p) => p.side !== 'fee')) return 'price';
  return payment?.platformFeeTxid || paymentsSeen?.length ? 'fee' : null;
}
/** Once the seller has said yes and is paid, they do the work. An order for data is declined by the seller's program. */
export const canSayNo = (job) => 'declined' in job && !isSale(job) && (job.status === 'requested' || (job.status === 'accepted' && afterNo(job) === null));

/** How long the seller has to pay the price back, for the middle of a sentence. */
export const refundTime = ({ terms }) => (terms?.refundHours ? `within ${terms.refundHours} hours` : `within the time that the listing gives for it, ${defaults.editions[0].terms.refundHours} hours at least,`);

/** Why, in the words of the seller who picks it. The buyer reads Junction41's sentence for it. */
export const NO_REASONS = {
  invite_only: "I pick who can order this, and this buyer isn't one of them",
  no_time: 'I have no time for this now',
  not_mine: "I don't do what the buyer asks for",
  other: 'Something else',
};

const NOTE_MAX = 200;
/** What Junction41 refuses in a note, as its own two rules have it (declined.test.js holds them against the server's). */
export const HIDDEN_IN_NOTE = [
  /[\uFFF0-\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/,
  /[^\P{Cc}\n\r\t]|[\p{Cf}\p{Co}\u2028\u2029\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u{E0000}-\u{E007F}]/u,
];
/** Why this note wouldn't be taken, before it is sent, or null. */
export function noteProblem(note) {
  if (note.length > NOTE_MAX) return `The note is too long: it can have ${NOTE_MAX} characters, and an emoji counts as two or more.`;
  return HIDDEN_IN_NOTE.some((rule) => rule.test(note)) ? "The note has characters in it that can't be seen. Write it as plain text." : null;
}

/** Why Junction41 didn't take the no, and what to do now. `job` as it was when the button was pressed. */
export function noRefusal({ code, status, says }, job) {
  if (code === 'CHAIN_UNAVAILABLE') return "There may be a payment for this hire, and Junction41 can't read the chain just now. Nothing was changed. Try again in a minute.";
  if (!(status < 500)) return "Junction41 didn't answer, so this page doesn't know whether it has your no. If the hire still waits for you, say it once more: it counts only once.";
  switch (code) {
    case 'PAYMENT_UNDER_WAY': return `A payment for this hire is here or on its way, so you can't say no any more. Nothing was changed. Do the work. Or tell the buyer that you can't: when they ${job.status === 'requested' ? 'cancel the hire' : 'open a dispute'}, you give the money back as usual.`;
    case 'INVALID_STATUS': return 'This hire has begun, or it is over, so there is nothing to say no to any more. This page now shows how it stands.';
    case 'VALIDATION_ERROR': return "Junction41 didn't take this. Write the note in plain letters, without signs that nobody can see, or leave it out.";
    default: return says ?? "That didn't work, and nothing was changed. Try again in a minute.";
  }
}
