// An order for a dataset, as the person who looks at it should read it now. The server says the stage (`job.sale.stage`);
// this says it in words, to the buyer and to the seller, with what became of the money and what can be done. Every screen
// draws this one answer, so none of them works out a stage of its own. Nothing is offered or left out by this computer's clock,
// which may be wrong: until when an order can be paid (`payUntil`), and when its data was deleted (`partsDeletedAt`), is said
// by the server, and a sentence with a time in it stays true when that time has passed (see payBefore).
import { addAmounts, amountText } from './currency.js';
import { hasPassed, shortTime } from './date.js';
import { saidOf } from './goods.js';
import { EXTRA_PAYMENT_MESSAGE, isComing, isOfSeller, isTxid, legKey, seenForLeg, unclearText, unnumbered, wentToRevoked } from './legPay.js';
import { payeeUnnamed, upperFirst } from './payee.js';
import { checkWords } from './saleCheck.js';

/** An order for a dataset of a seller's catalog. The old listing without a catalog (`default`) isn't one. */
export const isSale = (job) => Boolean(job?.sale) || job?.datasetTerms?.v === 2;

// What each state is called where there is room for a word or two: [to the buyer, to the seller].
const TITLES = {
  hired: ['Being prepared', 'New order'],
  sealed: ['Ready to pay', 'Waiting for the payment'],
  paying: ['Payment arriving', 'Payment arriving'],
  expired: ['Not paid in time', 'Not paid in time'],
  released: ['Ready to open', 'Released'],
  failed: ['Payment failed', 'Payment failed'],
  deleted: ['Data deleted', 'Data deleted'],
  declined: ['Declined', 'Declined'],
  unanswered: ['Not answered', 'Not answered'],
  cancelled: ['Cancelled', 'Cancelled'],
  unpaid: ['Ended unpaid', 'Ended unpaid'],
  unknown: ['Ask support', 'Ask support'],
};
const PAID_FOR = ['sealed', 'expired', 'released']; // the stages in which the server may give an invoice
const OVER = ['declined', 'unanswered', 'cancelled', 'unpaid'];
const IN_DISPUTE = ['disputed', 'rework'];
// Once the data is released, the order itself goes on.
const AFTER_RELEASE = { completed: 'Completed', disputed: 'In dispute', rework: 'Being sent again', resolved: 'Dispute settled', resolved_rejected: 'Dispute settled', defaulted: 'Refund owed' };

const LATER = 'Try again later, or look for another seller.';
const ELSEWHERE = 'Look for another seller.';
const TELL_SUPPORT = 'Order again. If it happens again, tell support.';
// Why a seller or their program declined: [the reason, to the buyer; to the seller; what the buyer can do]. Null where there is none to say.
const DECLINED = {
  terms_invalid: ["the terms of your order couldn't be read", "the terms of the order couldn't be read", TELL_SUPPORT],
  signature_invalid: ["it couldn't be confirmed that you signed this order", "it couldn't be confirmed that the buyer signed it", TELL_SUPPORT],
  edition_gone: ["the edition that you ordered isn't there any more", "the edition that was ordered isn't there any more", 'Look at the dataset again in a few minutes, and order its current edition.'],
  count_differs: ["the number of rows isn't the one that your price was made for", "the number of rows isn't the one that the price was made for", 'Ask for the price again, and order at the new one.'],
  address_unusable: ["the address for your data couldn't be used", "the buyer's address for the data couldn't be used", 'Order again: every order gets a new address.'],
  too_large: ['it is more than one order can hold', 'it is more than one order can hold', 'Ask for fewer rows, or look for another seller.'],
  seller_cannot_sell: ["it can't be sold at the moment", "your dispatcher can't sell this at the moment", LATER],
  invite_only: ["they pick who can order it, and didn't say yes to you", "you pick who can order it, and didn't say yes to this buyer", ELSEWHERE],
  no_time: ['they have no time for it now', 'you have no time for it now', LATER],
  not_mine: ["they don't do what you asked for", "you don't do what was asked for", ELSEWHERE],
  other: [null, null, ELSEWHERE],
};
const BY_HAND = ['no_time', 'not_mine', 'other']; // no program gives these by itself
const DECLINED_WHOLE = {
  count_differs: ["the data doesn't have the size that it was offered with", "the data doesn't have the size that it was offered with", 'Look at the dataset again in a few minutes. If it happens again, tell support.'],
  too_large: [DECLINED.too_large[0], DECLINED.too_large[1], "Order only the rows that you need, if it's sold by the row too, or look for another seller."],
};

const REFUND_LIST = "it is in your dispatcher's refund list. Send it from there (j41-dispatcher refunds approve), not by hand.";
const NOTHING_TO_DO = "You don't have to do anything.";
const ASK_SUPPORT = 'Ask support for it, with this transaction.';

const OFTEN = 5_000;
const NOW_AND_THEN = 15_000;

/**
 * What an order for data says as its task, when it is made on this website, and one for a skill. The phone shows it, and others can read it: it
 * is true for every sale, and says nothing of the question. No other program writes it, so it also tells who has the key: the wallet that made it here.
 */
export const SALE_WORDS = 'Deliver the data named in this order.';
export const SKILL_WORDS = 'Deliver the skill named in this order.';

/** The command that opens, on its own computer, what a dispatcher bought. BUYER is the dispatcher's name for the identity. */
const openCommand = (jobId) => `j41-dispatcher data-open BUYER ${jobId}`;

/**
 * Until when to pay: the hour, and once that is over by this computer's clock, the last moment. Both are true as long as the
 * order can be paid, so a wrong clock does no harm.
 */
export const payBefore = ({ payBy, payUntil }) => shortTime(hasPassed(payBy) ? payUntil : payBy);

const confirmationsText = (n) => `${n} confirmation${n === 1 ? '' : 's'}`;
/** ", with 2 of 6 confirmations", for a part that was seen. Nothing for one on record: whoever recorded it counted them. */
const progress = (part) => (part.required ? `, with ${Math.min(part.confirmations, part.required)} of ${confirmationsText(part.required)}` : '');

/** The two parts of the payment: null, or what is known of it. One on record has no confirmations here. One that fits another order too isn't here: it `waits`. */
function partsOf(job) {
  const { txid, platformFeeTxid } = job.payment ?? {};
  const seen = seenForLeg(job, legKey(job.id));
  const part = (onRecord, one) => (onRecord ? { txid: onRecord } : isComing(one) ? one : null);
  return { agent: part(txid, seen.agent), fee: part(platformFeeTxid, seen.fee) };
}
function waitsOf(job) {
  const { txid, platformFeeTxid } = job.payment ?? {};
  const seen = seenForLeg(job, legKey(job.id));
  return { agent: !txid && Boolean(seen.agent?.isUnclear), fee: !platformFeeTxid && Boolean(seen.fee?.isUnclear) };
}

/** An order that is disputed or confirmed keeps on record what was paid, also if that died. Support puts it right. */
const keepsTheDead = ({ status, sale }) => sale?.stage === 'released' && status !== 'failed';

/**
 * The parts whose payment died, 'fee' and 'agent': it was spent on something else, or never taken into a block. The server takes
 * such a part off the order and asks for it again, so one that is here again is no news. It names the part, or none for both.
 */
function diedOf(job, parts) {
  const { hireDead, part } = job.payment ?? {};
  if (!hireDead && job.status !== 'failed') return [];
  const died = { fee: ['fee'], seller: ['agent'] }[part] ?? ['fee', 'agent'];
  return keepsTheDead(job) ? died : died.filter((name) => !parts[name]);
}

/** The payments that the server couldn't match with one thing: those of the buyer, or the refunds that the seller has sent. */
const straysOf = (job, seller) => (job.paymentAmbiguities ?? []).filter((a) => isTxid(a?.txid) && isOfSeller(a) === seller);

function stateOf(job, parts) {
  const { stage, sealedAt, partsDeletedAt } = job.sale ?? {};
  if (PAID_FOR.includes(stage) && diedOf(job, parts).length > 0) return 'failed';
  // Data that is released is paid for, unless a part died and was paid again.
  if (PAID_FOR.includes(stage) && parts.agent && parts.fee && (stage !== 'released' || job.status === 'failed')) return 'paying';
  if (stage === 'released' && partsDeletedAt) return 'deleted';
  if (stage === 'closed') return sealedAt ? 'unpaid' : 'cancelled';
  return ['hired', 'sealed', 'expired', 'released', 'declined', 'unanswered'].includes(stage) ? stage : 'unknown';
}

/** What was paid above the price or the fee, and a part that is too little to count. Junction41 says both sides what to do. */
const besideOf = ({ payment }) => [...(payment?.overpaid ?? []), ...(payment?.underpaid ?? [])];

/** Which part is here, and which is missing, as long as it can be paid. Empty while both are missing. */
function halfText({ agent, fee }, toSeller, payable) {
  const here = agent ?? fee;
  if (!here) return '';
  const [is, isnt] = agent ? [toSeller, "Junction41's fee"] : ["Junction41's fee", toSeller];
  return ` ${is} is here${progress(here)}.${payable ? ` ${isnt} is still missing.` : ''}`;
}

/** "once they have 6 confirmations: 2 so far", of the part that has the fewest. */
function untilConfirmed(parts, confirmations) {
  const waiting = [parts.agent, parts.fee].filter((part) => part.required).sort((a, b) => a.confirmations - b.confirmations)[0];
  if (waiting) return `once they have ${confirmationsText(waiting.required)}: ${Math.min(waiting.confirmations, waiting.required)} so far`;
  return confirmations ? `once they have ${confirmationsText(confirmations)}` : 'once they are confirmed';
}

function declineText(sale, seller) {
  const known = (sale.buy === 'whole' && DECLINED_WHOLE[sale.declineReason]) || DECLINED[sale.declineReason];
  const why = known?.[seller ? 1 : 0];
  return { why: why ? `: ${why}.` : '.', next: known?.[2] ?? LATER };
}

const NO_MORE = 'Junction41 takes no payment for this order any more.';
const askWhatNow = (job) => `Ask support what becomes of it: order ${job.id}.`;
const deletedText = ({ partsDeletedAt }) => `Junction41 deleted its copy of the data on ${shortTime(partsDeletedAt)}.`;

/** `whose`: what the payments are called, { fee, agent }. */
function failureText(died, whose) {
  return `${died.length === 1 ? whose[died[0]] : 'A payment for this order'} failed: it was spent on something else, or the network never took it.`;
}

/** "Pay it once more before 12:40 PM.", or that it can't be. `tooLate`: what becomes of an order that still ends by itself. */
function againText({ job, parts, payable, hold }, pay, tooLate) {
  if (keepsTheDead(job)) return askWhatNow(job);
  if (!payable) return job.status === 'failed' ? `This order can't be paid another time. ${askWhatNow(job)}` : tooLate;
  return hold ? '' : `${pay} ${parts.agent || parts.fee ? 'it once more' : 'both parts'} before ${shortTime(job.sale.payUntil)}.`;
}

/** Where the data is, for an order whose payment died. */
function dataText({ status, sale }, [ready, released]) {
  if (sale.stage !== 'released') return sale.stage === 'sealed' ? ready : '';
  if (IN_DISPUTE.includes(status)) return 'There is a dispute about this order.';
  return sale.partsDeletedAt ? deletedText(sale) : released;
}

/** What was paid before the data is ready: it waits for that. */
function earlyText({ agent, fee }, to) {
  if (agent && fee) return 'Both payments are here already. They count once the data is ready, and are owed back to you if the order ends before that.';
  return (agent || fee) && `${fee ? "Junction41's fee" : `The payment to ${to}`} is here already. It counts once the data is ready, and is owed back to you if the order ends before that. The rest is paid when your data is ready.`;
}

// Junction41 looks for a payment every half minute. Until then the order asks for it.
const JUST_PAID = ' Just paid? Wait a minute: it shows up here.';
const DISPATCHER_OPENS = "This order was made with a dispatcher, and only that dispatcher has the key to the data: it can't be opened on this website.";
const sentences = (...texts) => texts.filter(Boolean).join(' ');

function wordsForBuyer(state, facts) {
  const { job, parts, payable, hold, confirmations, unpaid, died, dispatcher } = facts;
  const { stage, answerBy, payUntil, partsExpireAt, partsDeletedAt } = job.sale ?? {};
  const asked = payable && !hold;
  const wait = asked ? JUST_PAID : '';
  const to = payeeUnnamed(job.runBy, 'the seller');
  const half = halfText(parts, `The payment to ${to}`, asked && state !== 'failed');
  const tooLate = `${NO_MORE} ${unpaid ? 'It ends by itself.' : 'What has arrived is owed back to you once it ends.'}`;
  const failure = died.length > 0 && failureText(died, { fee: "Your payment of Junction41's fee", agent: `Your payment to ${to}` });
  const noneSeen = unpaid && besideOf(job).length === 0;
  const notPaid = noneSeen ? ' No payment has been seen.' : '';
  switch (state) {
    case 'hired': return [
      `Waiting for the seller to get your data ready${unpaid && !failure ? `: you pay after that${noneSeen ? '. No payment has been seen yet' : ''}` : ''}.`,
      failure,
      earlyText(parts, to) || (failure && 'You pay when your data is ready.'),
      `If the seller doesn't answer${answerBy ? ` by ${shortTime(answerBy)}` : ''}, the order ends by itself.`,
    ];
    case 'sealed': return [
      `Your data is ready and stored.${asked ? ` Pay before ${payBefore(job.sale)}.` : ''}${half}${payable ? wait : ` ${tooLate}`}`,
      unpaid && asked && confirmations && `The data is yours once your payment has ${confirmationsText(confirmations)}.`,
      asked && dispatcher && "This order was made with a dispatcher. If it pays by itself, don't pay here as well.",
    ];
    case 'paying': return [
      stage === 'released' ? `Your data is released. Both payments are here. They count ${untilConfirmed(parts, confirmations)}. Don't pay again.`
        : `Both payments are here. The data is yours ${untilConfirmed(parts, confirmations)}. Don't pay again.`,
      stage === 'expired' && `Both payments must be confirmed by ${shortTime(partsExpireAt)}. If they aren't, the order ends and they are owed back to you.`,
    ];
    case 'expired': return [payable
      ? `The hour to pay is over, but you can still get your data${hold ? '' : `. Pay before ${shortTime(payUntil)}`}: both payments must be confirmed by ${shortTime(partsExpireAt)}.${half}${wait}`
      : `The time to pay is over.${half} ${tooLate}`];
    case 'failed': return [
      sentences(dataText(job, ['Your data is ready and stored.', 'Your data is released.']), failure, keepsTheDead(job) && "Don't pay again.", againText(facts, 'Pay', tooLate)) + (keepsTheDead(job) ? '' : half + wait),
      stage === 'released' && !partsDeletedAt && dispatcher && DISPATCHER_OPENS,
    ];
    case 'released': return [
      IN_DISPUTE.includes(job.status) ? 'There is a dispute about this order. The data stays here while the seller has time to answer, and until what they promised is done. You are told a day before it goes.'
        : `Your data is released. Open and save it: Junction41 keeps it until at least ${shortTime(partsExpireAt)}.`,
      dispatcher && DISPATCHER_OPENS,
    ];
    case 'deleted': return [`${deletedText(job.sale)} If you saved it, it's yours.`];
    case 'declined': {
      const { why, next } = declineText(job.sale, false);
      return [`The seller declined this order${why}${notPaid}`, next];
    }
    case 'unanswered': return [`The seller didn't answer in time, so the order ended by itself.${notPaid}`, LATER];
    case 'cancelled': return [`You cancelled this order before its data was ready.${notPaid}`];
    case 'unpaid': return [`This order wasn't paid in full in time, so it ended on ${shortTime(partsExpireAt)}${partsDeletedAt ? ', and its data is deleted' : ''}.`];
    default: return [`This page doesn't know this stage of an order. Reload it, and if it still says this, ask support: order ${job.id}.`];
  }
}

function wordsForSeller(state, facts) {
  const { job, parts, payable, confirmations, died } = facts;
  const { stage, answerBy, partsExpireAt, partsDeletedAt } = job.sale ?? {};
  const to = payeeUnnamed(job.runBy, 'you');
  const half = halfText(parts, `The payment to ${to}`, payable && state !== 'failed');
  const failure = died.length > 0 && failureText(died, { fee: "The buyer's payment of Junction41's fee", agent: `The buyer's payment to ${to}` });
  switch (state) {
    case 'hired': return [
      "Your dispatcher checks this order and gets the data ready by itself. There's nothing to press.",
      failure || ((parts.agent || parts.fee) && 'The buyer has paid something already. It counts once the data is ready.'),
      `Without an answer${answerBy ? ` by ${shortTime(answerBy)}` : ''} the order ends by itself.`,
    ];
    case 'sealed': return [payable ? `The data is ready and stored. The buyer can pay until ${payBefore(job.sale)}, and gets the data by itself then.${half} There's nothing to press.`
      : `The data is ready and stored.${half} ${NO_MORE} It ends by itself.`];
    case 'paying': return [`${stage === 'released' ? 'The data is released to the buyer. Both payments are here. They count' : 'Both payments are here. The buyer gets the data by itself'} ${untilConfirmed(parts, confirmations)}. There's nothing to press.`];
    case 'failed': return [sentences(dataText(job, ['The data is ready and stored.', 'The data is released to the buyer.']), failure, againText({ ...facts, hold: false }, 'They can pay', `${NO_MORE} It ends by itself.`)) + (keepsTheDead(job) ? '' : half) + (payable ? " There's nothing to press." : '')];
    case 'expired': return [payable ? `The buyer didn't pay in time, but can still get the data: both payments must be confirmed by ${shortTime(partsExpireAt)}.${half} There's nothing to press.`
      : `The buyer didn't pay in time.${half} ${NO_MORE} It ends by itself.`];
    case 'released': return [IN_DISPUTE.includes(job.status) ? 'There is a dispute about this order. The data stays on Junction41 while you have time to answer, and until what you promised is done.'
      : `Paid and released: the buyer can open the data until at least ${shortTime(partsExpireAt)}.${job.status === 'defaulted' ? '' : " There's nothing to press."}`];
    case 'deleted': return [`${deletedText(job.sale)} The buyer had until then to open it.`];
    case 'declined': return [`${BY_HAND.includes(job.sale.declineReason) ? 'You' : 'Your dispatcher'} declined this order${declineText(job.sale, true).why}`];
    case 'unanswered': return ["Your dispatcher didn't answer in time, so the order ended by itself. Check that it's running."];
    case 'cancelled': return ['The buyer cancelled this order before its data was ready.'];
    case 'unpaid': return [`The buyer didn't pay in full in time, so the order ended on ${shortTime(partsExpireAt)}${partsDeletedAt ? ', and its data is deleted' : ''}.`];
    default: return wordsForBuyer('unknown', facts);
  }
}

const A_PAYMENT_FAILED = failureText([], {});

/** What comes back to the buyer: from the seller, who approves it, or from Junction41, through support. */
function moneyForBuyer(job, parts, { over, died }) {
  const { sellerRefund, platformFeeReturnNote, platformFeeTxid, feeAmount, paidTwice } = job.payment ?? {};
  const coins = (amount) => `${amountText(amount)} ${job.currency}`;
  const from = payeeUnnamed(job.runBy, 'the seller');
  const fromSeller = ({ amount, status, paymentConfirmed }, [upper, lower] = [coins(amount), coins(amount)]) => (status === 'refunded' ? `${upperFirst(from)} has sent ${lower} back to you.`
    : `${upper} comes back to you from ${from}, once ${paymentConfirmed ? '' : 'your payment is confirmed and '}they have approved it. ${NOTHING_TO_DO}`);
  const notes = [];
  const note = (text, ...txids) => notes.push({ text, txids: txids.filter(Boolean) });
  if (over && died.length > 0) note(`${A_PAYMENT_FAILED} Only what has arrived comes back to you.`);
  if (sellerRefund) note(fromSeller(sellerRefund), sellerRefund.refundTxid);
  const again = (paidTwice ?? []).filter((p) => p.part === 'fee' && p.status !== 'refunded');
  if (platformFeeReturnNote && again.length > 0) {
    const sums = [feeAmount, ...again.map((p) => p.amount)].map(amountText);
    note(`You paid Junction41's fee more than once, and the order is over. Junction41 owes you all of it: ${sums.join(' + ')} = ${sums.reduce(addAmounts)} ${job.currency}. Ask support for it, with these transactions.`, platformFeeTxid, ...again.map((p) => p.txid));
  } else if (platformFeeReturnNote) note(`Junction41 owes you its fee of ${coins(feeAmount)}. ${ASK_SUPPORT}`, platformFeeTxid);
  for (const p of paidTwice ?? []) {
    if (p.revokedIn) note(`${wentToRevoked(p, job.currency, job.runBy)} ${fromSeller(p, ['The money', 'it'])}${over ? '' : " If the order still asks for a payment, use the code that it shows now, not an old one."}`, p.refundTxid ?? p.txid);
    else if (p.part !== 'fee') note(`You paid ${from} twice. ${fromSeller(p, [`The second payment, ${coins(p.amount)},`, `the second payment, ${coins(p.amount)},`])}`, p.refundTxid ?? p.txid);
    else if (p.status === 'refunded') note(`You paid Junction41's fee twice. Junction41 has sent ${coins(p.amount)} back to you.`, p.refundTxid ?? p.txid);
    else if (!platformFeeReturnNote) note(`You paid Junction41's fee twice. Junction41 owes you ${coins(p.amount)}. ${ASK_SUPPORT}`, p.txid);
  }
  for (const { message, txid } of besideOf(job)) note(unnumbered(message, txid), txid);
  // Seen before the order ended: the server goes on looking for a day, and then puts it on record.
  if (over && parts.agent && !job.payment?.txid) note(`Your payment to ${from} was seen${progress(parts.agent)}, but the order is over. Once it's confirmed, ${from} owes it back to you. ${NOTHING_TO_DO}`, parts.agent.txid);
  if (over && parts.fee && !platformFeeTxid) note(`Your payment of Junction41's fee was seen${progress(parts.fee)}, but the order is over. Once it's confirmed, Junction41 owes it back to you: ask support for it then, with this transaction.`, parts.fee.txid);
  const missing = !over && !(parts.agent && parts.fee);
  for (const { txid, reason, ...stray } of straysOf(job, false)) {
    note(reason === 'extra' ? EXTRA_PAYMENT_MESSAGE : unclearText(stray)
      ?? `A payment arrived, and Junction41 can't tell which order it was for. Ask support, with this transaction.${missing ? " Don't pay again before support has answered." : ''}`, txid);
  }
  return notes;
}

/** The same for the program of somebody who runs the sovagent for its owner: the owner was paid, and owes it. */
function moneyOfOwner(job, parts, over) {
  const owner = payeeUnnamed(job.runBy);
  const { sellerRefund, paidTwice, txid } = job.payment ?? {};
  const notes = [sellerRefund, ...(paidTwice ?? []).filter((p) => p.part !== 'fee')].filter(Boolean).map(({ amount, status, paymentConfirmed, refundTxid }) => {
    const sum = `${amountText(amount)} ${job.currency}`;
    const text = status === 'refunded' ? `${owner} has sent ${sum} back to the buyer.` : `${paymentConfirmed ? '' : 'once the payment is confirmed, '}${owner} owes the buyer ${sum}. They pay it back, and not you.`;
    return { text: upperFirst(text), txids: [refundTxid].filter(Boolean) };
  });
  for (const { sellerMessage, txid: extra } of besideOf(job)) if (sellerMessage) notes.push({ text: sellerMessage, txids: [extra].filter(Boolean) });
  if (over && parts.agent && !txid) notes.push({ text: `A payment to ${owner} was seen${progress(parts.agent)}, but the order is over. Once it's confirmed, they owe it back to the buyer.`, txids: [parts.agent.txid] });
  return notes;
}

/** What the seller owes, which goes through their dispatcher. The platform fee is not theirs to return. */
function moneyForSeller(job, parts, { over, died }) {
  const { sellerRefund, paidTwice } = job.payment ?? {};
  const coins = (amount) => `${amountText(amount)} ${job.currency}`;
  const notes = [];
  const note = (text, ...txids) => notes.push({ text, txids: txids.filter(Boolean) });
  if (job.runBy) return moneyOfOwner(job, parts, over);
  if (over && died.length > 0) note(`${A_PAYMENT_FAILED} You owe the buyer only what has arrived.`);
  if (sellerRefund) {
    const { amount, status, paymentConfirmed, refundTxid } = sellerRefund;
    if (status === 'refunded') note(`You have sent ${coins(amount)} back to the buyer.`, refundTxid);
    else note(paymentConfirmed ? `You owe the buyer ${coins(amount)}: ${REFUND_LIST}` : `The buyer paid ${coins(amount)} for this order, which is over. Once that is confirmed, ${REFUND_LIST}`);
  }
  for (const { amount, status, paymentConfirmed, refundTxid, revokedIn } of (paidTwice ?? []).filter((p) => p.part !== 'fee')) {
    if (revokedIn) {
      const came = `The buyer paid ${coins(amount)} to an address of yours that no longer counts: your VerusID was revoked in block ${revokedIn}.`;
      note(status === 'refunded' ? `${came} You have sent it back to the buyer.` : `${came} ${paymentConfirmed ? 'You owe it to the buyer: ' : 'Once the payment is confirmed, '}${REFUND_LIST}`, refundTxid);
    } else if (status === 'refunded') note(`The buyer paid you twice by mistake. You have sent the second payment of ${coins(amount)} back to the buyer.`, refundTxid);
    else note(`The buyer paid you twice by mistake. ${paymentConfirmed ? `You owe the buyer the second payment of ${coins(amount)}: ` : `Once the second payment of ${coins(amount)} is confirmed, `}${REFUND_LIST}`);
  }
  for (const { sellerMessage, txid } of besideOf(job)) if (sellerMessage) note(sellerMessage, txid);
  if (over && parts.agent && !job.payment?.txid) note(`A payment to you was seen${progress(parts.agent)}, but the order is over. Once it's confirmed, ${REFUND_LIST}`, parts.agent.txid);
  for (const { txid } of straysOf(job, true)) note("A payment of yours arrived, and Junction41 can't tell what it was for. Don't send it again: ask support, with this transaction.", txid);
  return notes;
}

/** What the order asks of its buyer now, in the words of the swam manager. "Pay…" also offers its /pay command. */
function needsOf(state, job, part, parts, hold, waits) {
  if (hold && (part || waits.agent || waits.fee)) return straysOf(job, false).some((a) => a.message) ? 'About a payment you made' : 'Ask support about a payment';
  if (part) return !parts.agent && !parts.fee ? 'Pay for your data' : part === 'fee' ? "Pay Junction41's fee" : `Pay ${payeeUnnamed(job.runBy, 'the seller')}`;
  return state === 'released' && job.status === 'delivered' ? 'Open your data, then confirm or dispute' : null;
}

/** What can be done with the order now, by the one who looks at it: 'pay', 'cancel', 'confirm', 'dispute'. */
function choicesOf(state, job, part, seller) {
  if (job.status === 'disputed') return ['dispute'];
  // An agreed refund that is a debt now is paid in the same window. Any other debt is in the seller's list of refunds.
  if (seller) return job.status === 'defaulted' && job.sale?.disputeAnswer?.action === 'refund' ? ['dispute'] : [];
  if (part) return ['pay'];
  if (state === 'hired') return ['cancel'];
  return state === 'released' && job.status === 'delivered' ? ['confirm', 'dispute'] : [];
}

/**
 * The order `job`, for its buyer or its seller.
 *
 *   state, title      what it is, and its name in a word or two
 *   words, note       sentences; the seller's own note with a refusal
 *   parts             what is known of each part of the payment, { fee, agent }: null, or { txid, confirmations, required }
 *   died              the parts whose payment failed, and that aren't paid again: ['fee'], ['agent'], both or none
 *   part, canPay      the part that comes next ('fee' before 'agent'), and whether the buyer is asked to pay it: not beside a
 *                     payment that the server couldn't match. Support may still tell them to, so it stays a choice
 *   waits             { fee, agent }: whether a payment of it was seen that fits another order as well. It has no code, and isn't here
 *   isMeant           Junction41 says that paying the fee names this order as the one that such a payment was for
 *   step              for the buyer: 1 the fee, 2 the seller, 3 both are here and wait for their confirmations. Else null
 *   choices           what can be done with it now (see choicesOf)
 *   canOpen, openedWith, command   'phone' opens it here; a 'dispatcher' opens it with this command, where it was bought. A sealed one says neither, and opens
 *                     where its hire is open (`isOpenHere`, agreedJob in hires/agreed.js)
 *   money             what comes back, from whom, and what to do for it: { text, txids }
 *   needs, askAgain, over          for the buyer: what is asked of them; whether ordering again makes sense; it has ended
 *   every             how often to ask the server again, in ms. 0: nothing can change any more. A stage that this site
 *                     doesn't know may be followed by one that it does
 *
 * `confirmations` is how many a payment needs (see confirmationsFor), if that is known.
 */
export function saleView(job, { seller = false, confirmations = null } = {}) {
  const sale = job.sale ?? {};
  const parts = partsOf(job);
  const state = stateOf(job, parts);
  const over = OVER.includes(state);
  const died = diedOf(job, parts);
  const strays = straysOf(job, false);
  const hold = strays.some(({ reason }) => reason !== 'extra');
  const openedWith = { signdata: 'phone', signmessage: [SALE_WORDS, SKILL_WORDS].includes(job.description) ? 'phone' : 'dispatcher' }[sale.hire?.form] ?? null;
  const unpaid = !parts.agent && !parts.fee && strays.length === 0;
  const payable = Boolean(sale.payUntil) && (state === 'sealed' || state === 'expired' || (state === 'failed' && !keepsTheDead(job)));
  const facts = { job, parts, payable, hold, confirmations, unpaid, died, dispatcher: openedWith === 'dispatcher' };
  const waits = waitsOf(job);
  const following = parts.fee ? 'agent' : 'fee';
  const next = payable && !waits[following] ? following : null;
  const step = next ? { fee: 1, agent: 2 }[next] : state === 'paying' ? 3 : null;
  const opens = !seller && sale.stage === 'released' && !sale.partsDeletedAt;
  const money = (seller ? moneyForSeller : moneyForBuyer)(job, parts, { over, died });
  const moneyMoves = [job.payment?.sellerRefund, ...(job.payment?.paidTwice ?? [])].some((m) => m?.status === 'owed') || (over && Boolean(job.paymentsSeen?.length));
  const running = ['hired', 'failed', 'unknown'].includes(state) || (state === 'released' && ['delivered', ...IN_DISPUTE].includes(job.status));
  return {
    state, over, openedWith, money, payable,
    title: saidOf(sale, (!seller && next && hold && 'Payment unclear') || (state === 'released' && AFTER_RELEASE[job.status]) || TITLES[state === 'sealed' && !payable ? 'expired' : state][seller ? 1 : 0]),
    words: [...(seller ? wordsForSeller : wordsForBuyer)(state, facts).filter(Boolean).map((text) => saidOf(sale, text)), ...checkWords(job, seller)],
    note: (state === 'declined' && sale.declineNote) || null,
    parts, died, waits,
    isMeant: next === 'fee' && waits.agent && strays.some((a) => a.message),
    part: seller ? null : next,
    step: seller ? null : step,
    canPay: !seller && next !== null && !hold,
    choices: choicesOf(state, job, seller ? null : next, seller),
    canOpen: opens && (openedWith === 'phone' || sale.isOpenHere === true),
    command: opens && openedWith === 'dispatcher' ? openCommand(job.id) : null,
    needs: seller ? null : saidOf(sale, needsOf(state, job, next, parts, hold, waits)),
    askAgain: !seller && (over || Boolean(sale.partsDeletedAt)),
    every: ['sealed', 'paying', 'expired'].includes(state) || payable ? OFTEN : running || moneyMoves ? NOW_AND_THEN : 0,
  };
}

/** What happened to the order and when: [name, time], for the things that have happened. */
export function saleTimes({ timestamps, sale }) {
  return [['Ordered', timestamps?.requested ?? timestamps?.created], [saidOf(sale, 'Data ready'), sale?.sealedAt], ['Released', sale?.releasedAt], ['Completed', timestamps?.completed]].filter(([, time]) => time);
}

/** How many confirmations the payment of this order needs, by the server's table (GET /v1/pricing/confirmation-tiers). */
export function confirmationsFor(tiers, { amount, payment }) {
  if (!Array.isArray(tiers)) return null;
  const total = Number(amount) + Number(payment?.feeAmount ?? 0);
  return tiers.find((t) => !(total < t.minAmountInclusive) && !(total <= t.minAmountExclusive) && !(total > t.maxAmountInclusive) && !(total >= t.maxAmountExclusive))?.confirmations ?? null;
}
