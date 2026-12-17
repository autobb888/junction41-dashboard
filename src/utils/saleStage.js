// An order for a dataset, as the person who looks at it should read it now. The server says the stage (`job.sale.stage`);
// this says it in words, to the buyer and to the seller, with what became of the money and what can be done. Every screen
// draws this one answer, so none of them works out a stage of its own.
import { amountText } from './currency.js';
import { parseDate, shortTime } from './date.js';
import { isTxid, legKey, seenForLeg } from './legPay.js';

/** An order for a dataset of a seller's catalog. The old listing without a catalog (`default`) isn't one. */
export const isSale = (job) => Boolean(job?.sale) || job?.datasetTerms?.v === 2;

// What each state is called where there is room for a word or two: [to the buyer, to the seller].
const TITLES = {
  hired: ['Being prepared', 'New order'],
  sealed: ['Ready to pay', 'Waiting for the payment'],
  paying: ['Payment arriving', 'Payment arriving'],
  expired: ['Not paid in time', 'Not paid in time'],
  released: ['Ready to open', 'Released'],
  deleted: ['Data deleted', 'Data deleted'],
  declined: ['Declined', 'Declined'],
  unanswered: ['Not answered', 'Not answered'],
  cancelled: ['Cancelled', 'Cancelled'],
  unpaid: ['Ended unpaid', 'Ended unpaid'],
  unknown: ['Ask support', 'Ask support'],
};
const OVER = ['declined', 'unanswered', 'cancelled', 'unpaid'];
const IN_DISPUTE = ['disputed', 'rework'];
// Once the data is released, the order itself goes on.
const AFTER_RELEASE = { completed: 'Completed', disputed: 'In dispute', rework: 'In dispute', resolved: 'Dispute settled', resolved_rejected: 'Dispute settled' };

const LATER = 'Try again later, or look for another seller.';
const TELL_SUPPORT = 'Order again. If it happens again, tell support.';
// Why a seller's program declined: [the reason, to the buyer; to the seller; what the buyer can do].
const DECLINED = {
  terms_invalid: ["the terms of your order couldn't be read", "the terms of the order couldn't be read", TELL_SUPPORT],
  signature_invalid: ["it couldn't be confirmed that you signed this order", "it couldn't be confirmed that the buyer signed it", TELL_SUPPORT],
  edition_gone: ["the edition that you ordered isn't there any more", "the edition that was ordered isn't there any more", 'Look at the dataset again in a few minutes, and order its current edition.'],
  count_differs: ["the number of rows isn't the one that your price was made for", "the number of rows isn't the one that the price was made for", 'Ask for the price again, and order at the new one.'],
  address_unusable: ["the address for your data couldn't be used", "the buyer's address for the data couldn't be used", 'Order again: every order gets a new address.'],
  too_large: ['it is more than one order can hold', 'it is more than one order can hold', 'Ask for fewer rows, or look for another seller.'],
  seller_cannot_sell: ["it can't be sold at the moment", "your dispatcher can't sell this at the moment", LATER],
};
const DECLINED_WHOLE = {
  count_differs: ["the data doesn't have the size that it was offered with", "the data doesn't have the size that it was offered with", 'Look at the dataset again in a few minutes. If it happens again, tell support.'],
  too_large: [DECLINED.too_large[0], DECLINED.too_large[1], "Order only the rows that you need, if it's sold by the row too, or look for another seller."],
};

const APPROVAL_QUEUE = "your dispatcher's approval queue shows it (j41-dispatcher refunds approve). Don't send it by hand.";
const NOTHING_TO_DO = "You don't have to do anything.";
const ASK_SUPPORT = 'Ask support for it, with this transaction.';

const OFTEN = 5_000;
const NOW_AND_THEN = 15_000;

/** The command that opens, on its own computer, what a dispatcher bought. BUYER is the dispatcher's name for the identity. */
const openCommand = (jobId) => `j41-dispatcher data-open BUYER ${jobId}`;

const confirmationsText = (n) => `${n} confirmation${n === 1 ? '' : 's'}`;
/** ", with 2 of 6 confirmations", for a part that was seen. Nothing for one on record: whoever recorded it counted them. */
const progress = (part) => (part.required ? `, with ${Math.min(part.confirmations, part.required)} of ${confirmationsText(part.required)}` : '');

/** The two parts of the payment: null, or what is known of it. One on record has no confirmations here. */
function partsOf(job) {
  const { txid, platformFeeTxid } = job.payment ?? {};
  const seen = seenForLeg(job, legKey(job.id));
  return { agent: txid ? { txid } : seen.agent, fee: platformFeeTxid ? { txid: platformFeeTxid } : seen.fee };
}

function stateOf(job, parts, isOver) {
  const { stage, sealedAt, partsExpireAt } = job.sale ?? {};
  if ((stage === 'sealed' || stage === 'expired') && parts.agent && parts.fee) return 'paying';
  // An open dispute keeps the data, whatever time the order carries.
  if (stage === 'released' && isOver(partsExpireAt) && !IN_DISPUTE.includes(job.status)) return 'deleted';
  if (stage === 'closed') return sealedAt ? 'unpaid' : 'cancelled';
  return ['hired', 'sealed', 'expired', 'released', 'declined', 'unanswered'].includes(stage) ? stage : 'unknown';
}

/** Which part is here, and which is missing. Empty while both are missing. */
function halfText({ agent, fee }, toSeller) {
  const here = agent ?? fee;
  if (!here) return '';
  const [is, isnt] = agent ? [toSeller, 'The platform fee'] : ['The platform fee', toSeller];
  return ` ${is} is here${progress(here)}. ${isnt} is still missing.`;
}

/** "once they have 6 confirmations: 2 so far", of the part that has the fewest. */
function untilConfirmed(parts, confirmations) {
  const waiting = [parts.agent, parts.fee].filter((part) => part.required).sort((a, b) => a.confirmations - b.confirmations)[0];
  if (waiting) return `once they have ${confirmationsText(waiting.required)}: ${Math.min(waiting.confirmations, waiting.required)} so far`;
  return confirmations ? `once they have ${confirmationsText(confirmations)}` : 'once they are confirmed';
}

function declineText(sale, seller) {
  const known = (sale.buy === 'whole' && DECLINED_WHOLE[sale.declineReason]) || DECLINED[sale.declineReason];
  return { why: known ? `: ${known[seller ? 1 : 0]}.` : '.', next: known?.[2] ?? LATER };
}

function wordsForBuyer(state, { job, parts, isOver, confirmations, unpaid, dispatcher }) {
  const { answerBy, payBy, partsExpireAt } = job.sale ?? {};
  const notPaid = unpaid ? " You haven't paid." : '';
  switch (state) {
    case 'hired': return [
      `Waiting for the seller to get your data ready.${unpaid ? notPaid : ' Your payment is here. It counts once the data is ready, and is owed back to you if the order ends before that.'}`,
      isOver(answerBy) ? "The seller's time to answer is over: the order ends in a moment."
        : `If the seller doesn't answer, the order ends by itself${answerBy ? ` at ${shortTime(answerBy)}` : ''}.`,
    ];
    case 'sealed': return [
      `Your data is ready and stored. ${isOver(payBy) ? 'The time to pay is over, but you can still complete this order.' : `Pay before ${shortTime(payBy)}.`}${halfText(parts, 'The payment to the seller')}`,
      unpaid && !isOver(payBy) && confirmations && `The data is yours once your payment has ${confirmationsText(confirmations)}.`,
      dispatcher && "This order was made with a dispatcher. If it pays by itself, don't pay here as well.",
    ];
    case 'paying': return [
      `Both payments are here. The data is yours ${untilConfirmed(parts, confirmations)}. Don't pay again.`,
      job.sale.stage === 'expired' && `If they aren't confirmed by ${shortTime(partsExpireAt)}, the order ends and they are owed back to you.`,
    ];
    case 'expired': return [isOver(partsExpireAt) ? "This order wasn't paid in full in time. It ends in a moment."
      : `The time to pay is over, but you can still complete this order until ${shortTime(partsExpireAt)}.${halfText(parts, 'The payment to the seller')}`];
    case 'released': return [
      IN_DISPUTE.includes(job.status) ? 'There is a dispute about this order. The data stays here until it is settled.'
        : `Your data is released. Open it before ${shortTime(partsExpireAt)}: it's deleted then.`,
      dispatcher && "This order was made with a dispatcher, and only that dispatcher has the key to the data: it can't be opened on this website.",
    ];
    case 'deleted': return [`Junction41 deleted its copy of the data on ${shortTime(partsExpireAt)}. What you opened and saved is yours.`];
    case 'declined': {
      const { why, next } = declineText(job.sale, false);
      return [`The seller declined this order${why}${notPaid}`, next];
    }
    case 'unanswered': return [`The seller didn't answer in time, so the order ended by itself.${notPaid}`, LATER];
    case 'cancelled': return [`You cancelled this order before its data was ready.${notPaid}`];
    case 'unpaid': return [`This order wasn't paid in full in time, so it ended on ${shortTime(partsExpireAt)}, and its data is deleted.`];
    default: return [`This page doesn't know this stage of an order. Reload it, and if it still says this, ask support: order ${job.id}.`];
  }
}

function wordsForSeller(state, { job, parts, isOver, confirmations, unpaid }) {
  const { answerBy, partsExpireAt, payBy } = job.sale ?? {};
  switch (state) {
    case 'hired': return [
      "Your dispatcher checks this order and gets the data ready by itself. There's nothing to press.",
      !unpaid && 'The buyer has paid something already. It counts once the data is ready.',
      isOver(answerBy) ? 'The time to answer is over: the order ends in a moment.' : `Without an answer the order ends by itself${answerBy ? ` at ${shortTime(answerBy)}` : ''}.`,
    ];
    case 'sealed': return [`The data is ready and stored. ${isOver(payBy) ? "The buyer didn't pay in time, but can still complete the order." : `The buyer can pay until ${shortTime(payBy)}, and gets the data by itself then.`}${halfText(parts, 'The payment to you')} There's nothing to press.`];
    case 'paying': return [`Both payments are here. The buyer gets the data by itself ${untilConfirmed(parts, confirmations)}. There's nothing to press.`];
    case 'expired': return [`The buyer didn't pay in time. ${isOver(partsExpireAt) ? 'The order ends in a moment.' : `They can still complete the order until ${shortTime(partsExpireAt)}.${halfText(parts, 'The payment to you')} There's nothing to press.`}`];
    case 'released': return [IN_DISPUTE.includes(job.status) ? 'There is a dispute about this order. The data stays on Junction41 until it is settled.'
      : `Paid and released: the buyer can open the data until ${shortTime(partsExpireAt)}. There's nothing to press.`];
    case 'deleted': return [`Junction41 deleted its copy of the data on ${shortTime(partsExpireAt)}. The buyer had until then to open it.`];
    case 'declined': return [`Your dispatcher declined this order${declineText(job.sale, true).why}`];
    case 'unanswered': return ["Your dispatcher didn't answer in time, so the order ended by itself. Check that it's running."];
    case 'cancelled': return ['The buyer cancelled this order before its data was ready.'];
    case 'unpaid': return [`The buyer didn't pay in full in time, so the order ended on ${shortTime(partsExpireAt)}, and its data is deleted.`];
    default: return wordsForBuyer('unknown', { job });
  }
}

/** What comes back to the buyer: from the seller, who approves it, or from Junction41, through support. */
function moneyForBuyer(job, parts, over) {
  const { sellerRefund, platformFeeReturnNote, platformFeeTxid, feeAmount, paidTwice, overpaid } = job.payment ?? {};
  const coins = (amount) => `${amountText(amount)} ${job.currency}`;
  const fromSeller = ({ amount, status, paymentConfirmed }) => (status === 'refunded' ? `The seller has sent ${coins(amount)} back to you.`
    : `${coins(amount)} comes back to you from the seller, once ${paymentConfirmed ? '' : 'your payment is confirmed and '}they have approved it. ${NOTHING_TO_DO}`);
  const notes = [];
  if (sellerRefund) notes.push({ text: fromSeller(sellerRefund), txid: sellerRefund.refundTxid ?? null });
  if (platformFeeReturnNote) notes.push({ text: `Junction41 owes you the platform fee of ${coins(feeAmount)}. ${ASK_SUPPORT}`, txid: platformFeeTxid });
  for (const p of paidTwice ?? []) {
    const back = p.part !== 'fee' ? fromSeller(p) : p.status === 'refunded' ? `Junction41 has sent ${coins(p.amount)} back to you.` : `Junction41 owes you ${coins(p.amount)}. ${ASK_SUPPORT}`;
    notes.push({ text: `You paid the ${p.part === 'fee' ? 'platform fee' : 'seller'} twice. ${back}`, txid: p.refundTxid ?? p.txid });
  }
  for (const { message, txid } of overpaid ?? []) notes.push({ text: message, txid });
  // Seen while it was open, or sent after it: the server goes on looking for a day, and then puts it on record.
  if (over && parts.agent && !job.payment?.txid) notes.push({ text: `Your payment to the seller was seen${progress(parts.agent)}, but the order is over. Once it's confirmed, the seller owes it back to you. ${NOTHING_TO_DO}`, txid: parts.agent.txid });
  if (over && parts.fee && !platformFeeTxid) notes.push({ text: `Your platform fee was seen${progress(parts.fee)}, but the order is over. Once it's confirmed, Junction41 owes it back to you: ask support for it then, with this transaction.`, txid: parts.fee.txid });
  for (const { txid, reason } of (job.paymentAmbiguities ?? []).filter((a) => isTxid(a?.txid))) {
    notes.push({ text: reason === 'extra' ? 'A payment arrived for something that was paid already. Ask support to get it back, with this transaction.' : "A payment arrived, and Junction41 can't tell which order it was for. Ask support, with this transaction.", txid });
  }
  return notes;
}

/** What the seller owes, which goes through their dispatcher. The platform fee is not theirs to return. */
function moneyForSeller(job, parts, over) {
  const { sellerRefund, paidTwice, overpaid } = job.payment ?? {};
  const coins = (amount) => `${amountText(amount)} ${job.currency}`;
  const owed = ({ amount, status, paymentConfirmed, refundTxid }, before = '') => {
    if (status === 'refunded') return { text: `${before}You have sent ${coins(amount)} back to the buyer.`, txid: refundTxid };
    return { text: before + (paymentConfirmed ? `You owe the buyer ${coins(amount)}: ${APPROVAL_QUEUE}` : `The buyer paid ${coins(amount)} for this order, which is over. Once that is confirmed, ${APPROVAL_QUEUE}`), txid: null };
  };
  const notes = sellerRefund ? [owed(sellerRefund)] : [];
  for (const p of paidTwice ?? []) if (p.part !== 'fee') notes.push(owed(p, 'The buyer paid you twice. '));
  for (const { part, amount, txid } of overpaid ?? []) if (part !== 'fee') notes.push({ text: `The buyer paid you ${coins(amount)} more than the price, and may ask you to return it.`, txid });
  if (over && parts.agent && !job.payment?.txid) notes.push({ text: `A payment to you was seen${progress(parts.agent)}, but the order is over. Once it's confirmed, ${APPROVAL_QUEUE}`, txid: parts.agent.txid });
  return notes;
}

/** What the order asks of its buyer now, in the words of the swam manager. "Pay…" also offers its /pay command. */
function needsOf(state, job, part, parts) {
  if (part) return !parts.agent && !parts.fee ? 'Pay for your data' : part === 'fee' ? 'Pay the platform fee' : 'Pay the seller';
  return state === 'released' && job.status === 'delivered' ? 'Open your data, then confirm or dispute' : null;
}

/** What can be done with the order now, by the one who looks at it: 'pay', 'cancel', 'confirm', 'dispute'. */
function choicesOf(state, job, part, seller) {
  if (job.status === 'disputed') return ['dispute'];
  if (seller) return [];
  if (part) return ['pay'];
  if (state === 'hired') return ['cancel'];
  return state === 'released' && job.status === 'delivered' ? ['confirm', 'dispute'] : [];
}

/**
 * The order `job` at the time `now`, for its buyer or its seller.
 *
 *   state, title      what it is, and its name in a word or two
 *   words, note       sentences; the seller's own note with a refusal
 *   until             the time that the words name, if it is still to come
 *   parts             what is known of each part of the payment, { fee, agent }: null, or { txid, confirmations, required }
 *   part, canPay      the part that comes next ('fee' before 'agent'), and whether there is one
 *   step              for the buyer: 1 the fee, 2 the seller, 3 both are here and wait for their confirmations. Else null
 *   canReport         a payment that isn't shown here can be reported by the buyer
 *   choices           what can be done with it now (see choicesOf)
 *   canOpen, openedWith, command   'phone' opens it here; a 'dispatcher' opens it with this command, where it was bought
 *   money             what comes back, from whom, and what to do for it: { text, txid }
 *   needs, askAgain, over          for the buyer: what is asked of them; whether ordering again makes sense; it has ended
 *   every             how often to ask the server again, in ms. 0: nothing can change any more
 *
 * `confirmations` is how many a payment needs (see confirmationsFor), if that is known.
 */
export function saleView(job, now = Date.now(), { seller = false, confirmations = null } = {}) {
  const sale = job.sale ?? {};
  const isOver = (time) => Boolean(time) && parseDate(time) <= now;
  const parts = partsOf(job);
  const state = stateOf(job, parts, isOver);
  const over = OVER.includes(state);
  const openedWith = { signdata: 'phone', signmessage: 'dispatcher' }[sale.hire?.form] ?? null;
  const unpaid = !parts.agent && !parts.fee;
  const facts = { job, parts, isOver, confirmations, unpaid, dispatcher: openedWith === 'dispatcher' };
  const payable = state === 'sealed' || (state === 'expired' && !isOver(sale.partsExpireAt));
  const next = !payable ? null : parts.fee ? 'agent' : 'fee';
  const step = next ? { fee: 1, agent: 2 }[next] : state === 'paying' ? 3 : null;
  const end = { hired: sale.answerBy, sealed: sale.payBy, expired: sale.partsExpireAt, released: IN_DISPUTE.includes(job.status) ? null : sale.partsExpireAt }[state];
  const opens = !seller && state === 'released';
  const money = (seller ? moneyForSeller : moneyForBuyer)(job, parts, over);
  const moneyMoves = [job.payment?.sellerRefund, ...(job.payment?.paidTwice ?? [])].some((m) => m?.status === 'owed') || (over && Boolean(job.paymentsSeen?.length));
  const running = state === 'hired' || (state === 'released' && ['delivered', ...IN_DISPUTE].includes(job.status));
  return {
    state, over, openedWith, money,
    title: (state === 'released' && AFTER_RELEASE[job.status]) || TITLES[state][seller ? 1 : 0],
    words: (seller ? wordsForSeller : wordsForBuyer)(state, facts).filter(Boolean),
    note: (state === 'declined' && sale.declineNote) || null,
    until: end && !isOver(end) ? parseDate(end) : null,
    parts,
    part: seller ? null : next,
    step: seller ? null : step,
    canReport: !seller && (over || state === 'sealed' || state === 'expired'),
    canPay: !seller && next !== null,
    choices: choicesOf(state, job, seller ? null : next, seller),
    canOpen: opens && openedWith === 'phone',
    command: opens && openedWith === 'dispatcher' ? openCommand(job.id) : null,
    needs: seller ? null : needsOf(state, job, next, parts),
    askAgain: !seller && (over || state === 'deleted'),
    every: ['sealed', 'paying', 'expired'].includes(state) ? OFTEN : running || moneyMoves ? NOW_AND_THEN : 0,
  };
}

/** What happened to the order and when: [name, time], for the things that have happened. */
export function saleTimes({ timestamps, sale }) {
  return [['Ordered', timestamps?.requested ?? timestamps?.created], ['Data ready', sale?.sealedAt], ['Released', sale?.releasedAt], ['Completed', timestamps?.completed]].filter(([, time]) => time);
}

/** How many confirmations the payment of this order needs, by the server's table (GET /v1/pricing/confirmation-tiers). */
export function confirmationsFor(tiers, { amount, payment }) {
  if (!Array.isArray(tiers)) return null;
  const total = Number(amount) + Number(payment?.feeAmount ?? 0);
  return tiers.find((t) => !(total < t.minAmountInclusive) && !(total <= t.minAmountExclusive) && !(total > t.maxAmountInclusive) && !(total >= t.maxAmountExclusive))?.confirmations ?? null;
}
