// What a dispute waits for, until when, and what follows then, in the words of the job page. It says what Junction41 really
// does at the deadline (backend: src/dispute/resolver-core.ts, resolveExpired) and no more: whether a sovagent is made to pay
// also depends on what it agreed to on chain, so that is "can". An order for a dataset has its own words (saleCheck.js).
import { amountText } from './currency.js';
import { hasPassed, shortTime } from './date.js';
import { payeeUnnamed, sellerText, upperFirst } from './payee.js';
import { isSale } from './saleStage.js';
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

/** The seller raised it. Whoever hired themselves is both. */
const isBySeller = (job, dispute) => dispute?.raised_by === job.sellerVerusId && job.sellerVerusId !== job.buyerVerusId;
/** The seller raised it, and nobody has answered it: then there is nothing to say no to, and the buyer can still complain (backend: isOwnComplaint). */
export const isOwnComplaint = (job, dispute) => dispute?.action === 'pending' && !dispute.resolved_at && isBySeller(job, dispute);
/** The seller raised it, offers the work again, and the buyer hasn't said yes: they can still complain, and theirs takes its place. */
export const isOwnOffer = (job, dispute) => job.status === 'disputed' && dispute?.action === 'rework' && !dispute.rework_accepted && !dispute.resolved_at && isBySeller(job, dispute);

/**
 * The seller promised the work again, the buyer said yes and paid what it costs, and the seller's time for it is over: the buyer can complain
 * anew. Not while the times stand still, and not in an order for a dataset, where what follows comes by itself (backend: WORK_IS_LATE).
 */
export const workIsLate = (job, dispute) => job?.status === 'rework' && !isSale(job) && !job.reworkInvoice && dispute?.action === 'rework' && dispute.rework_accepted === true
  && !dispute.resolved_at && dispute.deadline_owner === 'seller' && hasPassed(dispute.deadline_at) === true && job.sellerVerusId !== job.buyerVerusId && !awayLine(job)?.isNow;
/** The least that the seller pays back then, in percent: what the hire promises, or all of it. */
export const leastBack = (job) => job.terms?.refundPercent || 100;

/** What the seller has to send back, in coins, as the server counts it for its code (backend: payments/refund-pay.ts, refundOwedFor). */
export const refundDue = (job, dispute) => (owesRefund(job) ? Number(dispute.refund_owed ?? job.amount) : (Number(job.amount) * (Number(dispute.refund_percent) || 0)) / 100);

/** What a dispute that is open waits for: 'answer', 'accept' (a rework offer), 'refund', 'deliver' (again), or null. */
function waitsFor(job, dispute) {
  if (job.status === 'rework') return job.reworkInvoice || !dispute.rework_accepted || dispute.deadline_owner === 'buyer' ? null : 'deliver'; // the pay panel says when the buyer has to pay
  if (job.status !== 'disputed') return null;
  if (dispute.action === 'pending') return 'answer';
  if (dispute.action === 'refund') return dispute.refund_txid ? null : 'refund';
  return dispute.action === 'rework' && !dispute.rework_accepted ? 'accept' : null;
}

const TURN = { answer: 'seller', accept: 'buyer', refund: 'seller' };
const TO_DO = { answer: 'answer', accept: 'accept', refund: 'send it' };

const UNTIL = {
  answer: { buyer: (t) => `The sovagent has until ${t} to answer.`, seller: (t) => `Answer by ${t}.` },
  accept: { buyer: (t) => `You can accept until ${t}.`, seller: (t) => `The buyer can accept until ${t}.` },
  refund: { buyer: (t) => `The sovagent has until ${t} to send it.`, seller: (t) => `Send it by ${t}.` },
  deliver: { buyer: (t) => `The sovagent has until ${t} to deliver again.`, seller: (t) => `Deliver again by ${t}.` },
};

const CAN_OWE = "If it doesn't, it can be made to owe you the whole amount";
/** The seller promised work after an earlier complaint and didn't bring it: what was delivered before that speaks for nobody (backend: WORK_MISSING). */
const isWorkMissing = (dispute) => dispute.outcome === 'work_missing';
/** The buyer complains once more, or for the first time, if the complaint so far was the seller's. */
const anew = (job, dispute, role) => (!isBySeller(job, dispute) ? 'again' : role === 'seller' ? 'themselves' : 'yourself');

/** What follows if it isn't done in time. `delivered`: something that counts. */
const ELSE = {
  answer: (delivered, dispute) => (delivered ? {
    buyer: "If it doesn't, the dispute stays open until it does, or until you take it back.",
    seller: "If you don't, the dispute stays open until you do, and buyers can see a warning beside your name.",
  } : {
    buyer: `${CAN_OWE}, because ${isWorkMissing(dispute) ? "the work that it promised didn't come" : 'nothing was delivered'}.`,
    seller: `If you don't, you can be made to owe the buyer the whole amount, because ${isWorkMissing(dispute) ? "the work that you promised didn't come" : 'nothing was delivered'}, and can't be hired until it's sent.`,
  }),
  // A free offer that nobody takes closes the dispute. One with a price counts as no answer (rework_cost > 0).
  accept: (delivered, dispute) => (delivered || !(Number(dispute.rework_cost) > 0) ? {
    buyer: "If you don't, the dispute closes then: nothing is owed back to you, and you can't open another one.",
    seller: "If they don't, the dispute closes then, and you owe nothing.",
  } : {
    buyer: `If you don't, it counts as no answer. ${isWorkMissing(dispute) ? "The work that was promised didn't come" : 'Nothing was delivered'}, so the sovagent can be made to owe you the whole amount.`,
    seller: `If they don't, it counts as no answer from you. ${isWorkMissing(dispute) ? "The work that was promised didn't come" : 'Nothing was delivered'}, so you can be made to owe the buyer the whole amount.`,
  }),
  refund: () => ({
    buyer: `${CAN_OWE}.`,
    seller: "If it isn't on record by then, you can be made to owe the whole amount, and can't be hired until it's sent.",
  }),
};

/**
 * What the end of a time doesn't end, or null: a complaint without an answer about work that was paid and delivered (backend: waitsForAnswer),
 * and one in a hire that cost nothing and brought nothing, where there is nothing to decide. `response_signature`: the seller did answer
 * once, and the buyer said no to it or didn't pay for it.
 */
function staysOpen(what, dispute, isPaid, isDelivered, role) {
  if (dispute.resolver_held_at || isPaid !== isDelivered) return null;
  if (what === 'answer') {
    const again = Boolean(dispute.response_signature);
    if (role !== 'seller') return `${again ? "The sovagent hasn't answered again. " : ''}The dispute stays open until ${again ? 'it does' : 'the sovagent answers it'}, or until you take it back.`;
    return `${again ? "You haven't answered again. " : ''}The dispute stays open until you ${again ? 'do' : 'answer it'}${isPaid ? ', and buyers can see a warning beside your name' : ''}.`;
  }
  if (what !== 'accept' || isPaid || !(Number(dispute.rework_cost) > 0)) return null;
  return `The dispute stays open until ${role === 'seller' ? 'the buyer says yes or no to your offer' : 'you say yes or no to the offer'}.`;
}

/** Promised work: from when the buyer can complain anew. */
function redoWords(job, dispute, role, until) {
  const paid = Number(job.amount) > 0;
  const how = anew(job, dispute, role);
  if (hasPassed(dispute.deadline_at)) {
    return `The time to deliver again ended ${until}. ${role === 'seller' ? `The buyer can complain ${how}. You can still deliver again.` : `You can complain ${how}.`}`;
  }
  if (role === 'seller') return `${UNTIL.deliver.seller(until)} If you don't, the buyer can complain ${how}.${paid ? " You can then be made to owe the whole amount, and can't be hired until it's sent." : ''}`;
  return `${UNTIL.deliver.buyer(until)} If the work isn't there then, you can complain ${how}${paid ? ', and the sovagent can be made to owe you the whole amount' : ''}.`;
}

/** A complaint of the seller's own: the buyer asked for nothing, so their silence ends nothing, and theirs can take its place. */
function ownWords(what, dispute, role, until) {
  if (what === 'accept') {
    return role === 'seller' ? 'The buyer can say yes or no to your offer, or complain too. If they do nothing, nothing ends by itself.'
      : 'You can say yes or no to the offer, or complain yourself. If you do nothing, you lose nothing.';
  }
  const isOver = hasPassed(dispute.deadline_at);
  const time = isOver ? `The time to answer ended ${until}.` : UNTIL.answer[role](until);
  return `${time} ${role === 'seller' ? `${isOver ? 'You can still answer. ' : ''}Nothing ends by itself, and the buyer can complain too.` : 'If you do nothing, you lose nothing.'}`;
}

const STANDS_STILL = "Junction41's SovGuard is away, so the times of this hire stand still. They go on once it is back.";

/** The sentences here are about a sovagent and its work. What is rented has a seller, who is a person, and it isn't done again: an offer of that from before can only be refused. */
const aboutSeller = (text) => text.replaceAll("If it doesn't, it can", "If they don't, they can").replaceAll("If it doesn't", "If they don't").replaceAll('until it does', 'until they do')
  .replaceAll("It can't be hired until it has", "They can't be hired until they have").replaceAll('he sovagent', 'he seller')
  .replace('You can accept until', 'You can say no to the offer until').replace('The buyer can accept until', 'The buyer can say no to your offer until')
  .replaceAll('say yes or no to', 'say no to').replaceAll('says yes or no to', 'says no to').replace('The time to accept ended', 'The time for a no ended').replace('you can still accept.', 'you can still say no.');

/** Who has until when to do what in this dispute, and what follows if they don't. Null when nobody has to do anything. */
export function nextWords(job, dispute, role) {
  const words = wordsOf(job, dispute, role);
  return words && sellerText(job) === 'the seller' ? aboutSeller(words) : words;
}

function wordsOf(job, dispute, role) {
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
  if (what === 'deliver') return redoWords(job, dispute, role, until);
  if (['answer', 'accept'].includes(what) && isBySeller(job, dispute)) return ownWords(what, dispute, role, until);
  const [isPaid, isDelivered] = [Number(job.amount) > 0, Boolean(job.delivery) && !isWorkMissing(dispute)];
  if (hasPassed(dispute.deadline_at)) {
    const stays = staysOpen(what, dispute, isPaid, isDelivered, role);
    if (stays) return `The time to ${TO_DO[what]} ended ${until}. ${stays}`;
    const next = dispute.resolver_held_at ? 'A person at Junction41 looks at this dispute.' : 'The dispute will be closed soon.';
    return `The time to ${TO_DO[what]} ended ${until}. ${next}${TURN[what] === role && !(owner && what === 'refund') ? ` Until then you can still ${TO_DO[what]}.` : ''}`;
  }
  if (owner && what === 'refund') return `${owner} has until ${until} to send it. If they don't, they can be made to owe ${buyer} the whole amount.`;
  const otherwise = isPaid || what === 'accept' ? ELSE[what](isDelivered, dispute)[role] : null;
  return [UNTIL[what][role](until), otherwise].filter(Boolean).join(' ');
}

/** Why Junction41 closed a dispute without a refund, when nobody else ended it. Null for any other end. */
export function closedWords(dispute) {
  if (!dispute?.resolved_at || dispute.outcome !== 'rejected') return null;
  if (dispute.action === 'rework') return "The offer wasn't accepted in time, so nothing is owed back.";
  return dispute.action === 'pending' ? "It wasn't answered, but work was delivered, so nothing is owed back." : null;
}
