// What a dispute waits for, until when, and what follows then, in the words of the job page. It says what Junction41 really
// does at the deadline (backend: src/dispute/resolver-core.ts, resolveExpired) and no more: whether a sovagent is made to pay
// also depends on what it agreed to on chain, so that is "can". An order for a dataset has its own words (saleCheck.js).
import { amountText } from './currency.js';
import { hasPassed, shortTime } from './date.js';
import { payeeUnnamed, upperFirst } from './payee.js';
import { awayLine } from './sealedHire.js';

/** Junction41 closed the job and wrote down what the sovagent owes for it. Once that is sent, the job reads `resolved`. */
const REFUND_OWED = ['defaulted', 'attach_failed'];
export const owesRefund = (job) => REFUND_OWED.includes(job?.status);

/** Can the seller of this job deliver now? After a rework that was accepted, once the buyer has paid for it (else 402 REWORK_UNPAID). */
export const canDeliver = (job) => job.status === 'in_progress' || (job.status === 'rework' && !job.reworkInvoice);

/** How the server marks a dispute that Junction41 opened itself, in the name of the buyer (backend dispute/system-signatures.ts). */
export const NEVER_STARTED = 'system:attach-failed';
/** Did Junction41 open it? Then it wrote the reason too, and that is sealed in no hire. */
export const byJunction41 = (dispute) => ['platform-auto', NEVER_STARTED].includes(dispute?.reason_signature);

const STATUS_WORDS = { defaulted: 'refund owed', attach_failed: 'never started, refund owed', resolved: 'refunded' };
/** The state of a job as its badge says it. */
export const statusWords = (status) => STATUS_WORDS[status] ?? status.replace('_', ' ');

/**
 * Where the money of a dispute is: 'agreed' (the sovagent said yes and hasn't sent it), 'owed' (Junction41 closed the job
 * against it), 'sent' (a transaction is on record), or null when there is none. The server sets `resolved_at` with the
 * agreement already, so that says nothing about the money.
 */
export function refundState(job, dispute) {
  if (!dispute) return null;
  if (dispute.refund_txid || job?.status === 'resolved') return 'sent';
  if (owesRefund(job) || REFUND_OWED.includes(dispute.outcome)) return 'owed';
  return dispute.action === 'refund' ? 'agreed' : null;
}

/** The seller raised it, and nobody has answered it: then there is nothing to say no to, and the buyer can still complain (backend: isOwnComplaint). */
export const isOwnComplaint = (job, dispute) => dispute?.action === 'pending' && !dispute.resolved_at && dispute.raised_by === job.sellerVerusId && job.sellerVerusId !== job.buyerVerusId;
/** The least that the seller pays back then, in percent: what the hire promises, or all of it. */
export const leastBack = (job) => job.terms?.refundPercent || 100;

/** What the seller has to send back, in coins, as the server counts it for its code (backend: payments/refund-pay.ts, refundOwedFor). */
export const refundDue = (job, dispute) => (owesRefund(job) ? Number(dispute.refund_owed ?? job.amount) : (Number(job.amount) * (Number(dispute.refund_percent) || 0)) / 100);

/** What a dispute that is open waits for: 'answer', 'accept' (a rework offer), 'refund', 'deliver' (again), or null. */
function waitsFor(job, dispute) {
  if (job.status === 'rework') return job.reworkInvoice || !dispute.rework_accepted ? null : 'deliver'; // the pay panel says when the buyer has to pay
  if (job.status !== 'disputed') return null;
  if (dispute.action === 'pending') return 'answer';
  if (dispute.action === 'refund') return dispute.refund_txid ? null : 'refund';
  return dispute.action === 'rework' && !dispute.rework_accepted ? 'accept' : null;
}

const TURN = { answer: 'seller', accept: 'buyer', refund: 'seller', deliver: 'seller' };
const TO_DO = { answer: 'answer', accept: 'accept', refund: 'send it', deliver: 'deliver again' };

const UNTIL = {
  answer: { buyer: (t) => `The sovagent has until ${t} to answer.`, seller: (t) => `Answer by ${t}.` },
  accept: { buyer: (t) => `You can accept until ${t}.`, seller: (t) => `The buyer can accept until ${t}.` },
  refund: { buyer: (t) => `The sovagent has until ${t} to send it.`, seller: (t) => `Send it by ${t}.` },
  deliver: { buyer: (t) => `The sovagent has until ${t} to deliver again.`, seller: (t) => `Deliver again by ${t}.` },
};

const CAN_OWE = "If it doesn't, it can be made to owe you the whole amount";
/** What follows if it isn't done in time. */
const ELSE = {
  answer: (delivered) => (delivered ? {
    buyer: "If it doesn't, the dispute closes then and nothing is owed back to you, because work was delivered.",
    seller: "If you don't, the dispute closes then and you owe nothing, because you delivered.",
  } : {
    buyer: `${CAN_OWE}, because nothing was delivered.`,
    seller: "If you don't, you can be made to owe the buyer the whole amount, because nothing was delivered, and can't be hired until it's sent.",
  }),
  // A free offer that nobody takes closes the dispute. One with a price counts as no answer (rework_cost > 0).
  accept: (delivered, dispute) => (delivered || !(Number(dispute.rework_cost) > 0) ? {
    buyer: "If you don't, the dispute closes then: nothing is owed back to you, and you can't open another one.",
    seller: "If they don't, the dispute closes then, and you owe nothing.",
  } : {
    buyer: "If you don't, it counts as no answer. Nothing was delivered, so the sovagent can be made to owe you the whole amount.",
    seller: "If they don't, it counts as no answer from you. Nothing was delivered, so you can be made to owe the buyer the whole amount.",
  }),
  refund: () => ({
    buyer: `${CAN_OWE}.`,
    seller: "If it isn't on record by then, you can be made to owe the whole amount, and can't be hired until it's sent.",
  }),
  deliver: () => ({
    buyer: `${CAN_OWE}.`,
    seller: "If you don't, you can be made to owe the buyer the whole amount, and can't be hired until it's sent.",
  }),
};

const STANDS_STILL = "Junction41's SovGuard is away, so the times of this hire stand still. They go on once it is back.";

/** Who has until when to do what in this dispute, and what follows if they don't. Null when nobody has to do anything. */
export function nextWords(job, dispute, role) {
  if (!job || !dispute || job.sale) return null;
  // Somebody runs the sovagent for its owner: the owner was paid, and sends it back.
  const owner = job.runBy ? upperFirst(payeeUnnamed(job.runBy)) : null;
  const buyer = role === 'seller' ? 'the buyer' : 'you';
  if (refundState(job, dispute) === 'owed') {
    const sum = `${amountText(Number(dispute.refund_owed ?? job.amount))} ${job.currency}`;
    if (owner) return `${owner} owes ${buyer} ${sum}. The sovagent can't be hired until it is sent.`;
    return role === 'seller' ? `You owe the buyer ${sum}. You can't be hired until it's on record here.`
      : `The sovagent owes you ${sum}. It can't be hired until it has sent it.`;
  }
  const what = waitsFor(job, dispute);
  if (what && awayLine(job)?.isNow) return STANDS_STILL; // of a sealed hire: its deadline moves once SovGuard is back
  const until = shortTime(dispute.deadline_at);
  if (!what || !until) return null;
  if (hasPassed(dispute.deadline_at)) {
    const next = dispute.resolver_held_at ? 'A person at Junction41 looks at this dispute.' : 'The dispute will be closed soon.';
    return `The time to ${TO_DO[what]} ended ${until}. ${next}${TURN[what] === role && !(owner && what === 'refund') ? ` Until then you can still ${TO_DO[what]}.` : ''}`;
  }
  if (owner && what === 'refund') return `${owner} has until ${until} to send it. If they don't, they can be made to owe ${buyer} the whole amount.`;
  const otherwise = Number(job.amount) > 0 || what === 'accept' ? ELSE[what](Boolean(job.delivery), dispute)[role] : null;
  return [UNTIL[what][role](until), otherwise].filter(Boolean).join(' ');
}

/** Why Junction41 closed a dispute without a refund, when nobody else ended it. Null for any other end. */
export function closedWords(dispute) {
  if (!dispute?.resolved_at || dispute.outcome !== 'rejected') return null;
  if (dispute.action === 'rework') return "The offer wasn't accepted in time, so nothing is owed back.";
  return dispute.action === 'pending' ? "It wasn't answered, but work was delivered, so nothing is owed back." : null;
}
