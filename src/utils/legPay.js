// Follow-up Task 8: extension, budget top-up, rework and paid reactivation payments from Verus Mobile.
//
// Verus Mobile pays one output per scan, so each of these payments is two scans: the sovagent's labour and the 5%
// platform fee, each a one-output VerusPay invoice for that leg (GET /v1/jobs/:id/payment-qr?type=agent|fee&leg=
// extension|rework|reactivation&legId=<id>). The payment watcher records each leg on its own. A buyer who pastes
// txids by hand says which leg each one paid: two txids (one per leg), or one txid for a single transaction that paid
// both outputs (the CLI `sendcurrency` command). The old panels sent one txid as both legs, which is only right for
// that combined transaction.

import { amountText } from './currency.js';
import { shortTime } from './date.js';
import { payeeText, payeeUnnamed, upperFirst } from './payee.js';
import { FEE_RATE } from './ruleNumbers.js';

/** The backend's text when the watcher could not tell which open payment a transaction was for. */
export const AMBIGUOUS_PAYMENT_MESSAGE = "We couldn't tell which payment this is. Paste the txid into the payment it was for.";

export const LEG_COPY = {
  manualTwo: 'Two payments (Verus Mobile): paste each txid into its own box.',
  manualOne: 'One transaction paid both (the wallet command above): paste its txid once.',
  badTxid: 'A transaction ID is 64 hex characters.',
  nothing: 'Paste at least one transaction ID.',
  feeNeeded: 'Fee payment still needed.',
  moreThanOne: 'More than one extension is waiting for payment. Open the one you are paying from its own button.',
};

/** Fix round 1 (M2): the backend saw a second payment for a part that was already paid (the same QR scanned twice). Once it is deep enough in the chain it stands in paidTwice. */
export const EXTRA_PAYMENT_MESSAGE = 'A payment came a second time, for a part that was paid already. It counts for nothing. Once it is confirmed enough, this page says who owes it back to you.';

/** The platform fee of a leg, as the server's code asks for it (backend: wallet-requests/hire-invoice.ts). Other answers round it their own way. */
export const legFee = (amount) => +(Number(amount) * FEE_RATE).toFixed(8);

/** What a leg costs with its fee. */
export const legTotal = (amount) => +(Number(amount) + legFee(amount)).toFixed(8);

/** A 64-hex transaction id (an opid- or anything else is not). */
export function isTxid(value) {
  return /^[a-fA-F0-9]{64}$/.test(String(value ?? '').trim());
}

/** The query for a leg's one-output invoice. `leg` is { kind, id }; without one it is the hire's. */
export function legQrQuery(type, leg) {
  const q = new URLSearchParams({ type });
  if (leg && leg.kind && leg.kind !== 'hire') {
    q.set('leg', leg.kind);
    q.set('legId', String(leg.id ?? ''));
  }
  return q.toString();
}

/**
 * The payment POST body for what the buyer pasted. `entry` is { mode: 'separate' | 'combined', agentTxid, feeTxid,
 * txid }; `open` is { agent, fee }, the legs still unpaid. A leg already recorded is never sent again.
 * Returns { body } or { error }.
 *  - combined: one transaction that paid both outputs; only when both legs are open. { txid }.
 *  - separate: each open leg whose box is filled. { agentTxid?, feeTxid? }.
 */
export function legPayBody(entry, open) {
  const want = { agent: open?.agent !== false, fee: open?.fee !== false };
  if (entry?.mode === 'combined') {
    if (!want.agent || !want.fee) return { error: LEG_COPY.nothing };
    const t = String(entry.txid ?? '').trim();
    if (!t) return { error: LEG_COPY.nothing };
    if (!isTxid(t)) return { error: LEG_COPY.badTxid };
    return { body: { txid: t } };
  }
  const body = {};
  for (const [side, key] of [['agent', 'agentTxid'], ['fee', 'feeTxid']]) {
    if (!want[side]) continue;
    const t = String(entry?.[key] ?? '').trim();
    if (!t) continue;
    if (!isTxid(t)) return { error: LEG_COPY.badTxid };
    body[key] = t;
  }
  if (Object.keys(body).length === 0) return { error: LEG_COPY.nothing };
  return { body };
}

/** The legs of an extension row from GET /v1/jobs/:id/extensions (agentTxid / feeTxid / status). `isGone`: it isn't agreed any more, so nothing can be paid for it. */
export function extensionLegState(ext) {
  if (!ext) return { agent: false, fee: false, done: false };
  return { agent: !!ext.agentTxid, fee: !!ext.feeTxid, done: ext.status === 'paid', isGone: !['approved', 'paid'].includes(ext.status) };
}

/** The legs of the job's open reactivation invoice (the job view's reactivationInvoice); done once it resumed. */
export function reactivationLegState(job) {
  if (!job) return { agent: false, fee: false, done: false };
  const inv = job.reactivationInvoice;
  const done = job.status && job.status !== 'paused';
  return { agent: !!inv?.legsRecorded?.agent, fee: !!inv?.legsRecorded?.fee, done: Boolean(done) };
}

/** Is this one of the refunds that the seller has sent, and no payment of the buyer? `a`: one of paymentAmbiguities. */
export const isOfSeller = (a) => (a.legs ?? []).some((leg) => /^s?refund:/.test(leg));
const paidTwiceOf = (job) => (Array.isArray(job?.payment?.paidTwice) ? job.payment.paidTwice : []).filter(Boolean);

/** The payments that the watcher could not bind (the job view's paymentAmbiguities): those that the seller sent, or the buyer's. */
const unclearOf = (job, seller) => (Array.isArray(job?.paymentAmbiguities) ? job.paymentAmbiguities : [])
  .filter((a) => a && isTxid(a.txid) && a.reason !== 'extra' && isOfSeller(a) === seller);

/** What one of them waits for, in the words of the server, and until when. Null from a server that says nothing of it. */
export const unclearText = ({ message, until }) => (message ? `${message}${shortTime(until) && ` If you haven't paid it by ${shortTime(until)}, these orders end and the seller owes you the money back.`}` : null);

/** The notice for those of the buyer, or null. It names each, and what the buyer does about it. */
export function ambiguityNotice(job) {
  const list = unclearOf(job, false);
  return list.length === 0 ? null : { message: [...new Set(list.map((a) => unclearText(a) ?? AMBIGUOUS_PAYMENT_MESSAGE))].join(' '), txids: list.map((a) => a.txid) };
}

/** The same for whoever didn't send it, `isBuyer` or the seller: that it came, and who names it. Only the one who paid can say what it was for. */
export function theirUnclearNotice(job, isBuyer) {
  const txids = unclearOf(job, isBuyer).map((a) => a.txid);
  if (txids.length === 0) return null;
  return { txids, message: isBuyer
    ? `A payment came that may be your refund, and it isn't clear yet. ${upperFirst(payeeUnnamed(job.runBy, 'the seller'))} says what it was for, so there is nothing for you to do.`
    : "A payment of the buyer came, and it isn't clear yet what it was for. The buyer says that, so there is nothing for you to do." };
}

/** The transactions of `list` (paymentAmbiguities) that may be for this leg. */
export const unclearFor = (list, leg) => (Array.isArray(list) ? list : []).filter((a) => a && isTxid(a.txid) && Array.isArray(a.legs) && a.legs.includes(leg)).map((a) => a.txid);

/** The payment for this refund that was seen and waits for its confirmations, or null. `list`: refundsSeen of a job, or paymentsSeen of a refund. */
export const onItsWay = (list, leg) => (Array.isArray(list) ? list : []).find((p) => p && isTxid(p.txid) && p.leg === leg) ?? null;

/** That in words, for whoever sent it. */
export const wayText = ({ confirmations, required }) => `${confirmations > 0 ? `Your payment is in the chain, with ${confirmations} of the ${required} confirmations that it needs.` : 'Your payment is on its way, waiting for a block.'} Don't pay again.`;

/** Fix round 1 (M2): the notice for an extra payment (paymentAmbiguities with reason 'extra'), or null. */
export function extraPaymentNotice(job) {
  const filed = paidTwiceOf(job).map((p) => p.txid);
  const list = Array.isArray(job?.paymentAmbiguities) ? job.paymentAmbiguities.filter((a) => a && isTxid(a.txid) && a.reason === 'extra' && !filed.includes(a.txid)) : [];
  if (list.length === 0) return null;
  return { message: EXTRA_PAYMENT_MESSAGE, txids: list.map((a) => a.txid) };
}

/**
 * Fix round 1 (I4): the leg still unpaid when exactly one is recorded ('agent' | 'fee'), else null.
 * `legsRecorded` is { agent, fee } as the backend reports it.
 */
export function missingLeg(legsRecorded) {
  const a = !!legsRecorded?.agent;
  const f = !!legsRecorded?.fee;
  if (a && !f) return 'fee';
  if (f && !a) return 'agent';
  return null;
}

/** What was paid for something that came to nothing, and who owes it: nobody sends both parts. */
export const COMES_BACK = "comes back to you: the seller's part from the seller, Junction41's fee from Junction41.";
/** Above two codes. `payee`: who gets the first part (payee.js payeeText). */
export const twoCodesText = (payee) => `Two codes: one for ${payee}, one for Junction41's fee. Pay each once, in any order. This page goes on by itself.`;
/** Beside every code for a payment: it goes only once the payment was seen, and until then it could be scanned again. */
export const SCAN_ONCE = 'After you have paid, it can take half a minute until this page shows it. Scan each code only once.';
/** In their place once both are on their way. */
export const NOTHING_LEFT = 'There is nothing left to pay. This page goes on by itself.';

/** Fix round 1 (I4): "Fee payment still needed." / "Payment to the sovagent still needed.", or null. */
export function missingLegText(legsRecorded, payee = payeeText()) {
  const m = missingLeg(legsRecorded);
  return m === 'fee' ? LEG_COPY.feeNeeded : m === 'agent' ? `Payment to ${payee} still needed.` : null;
}

/**
 * Fix round 1 (I4): the job's extensions and top-ups with one leg paid and the other still owed (the job view's
 * extensionsAwaitingConfirmation). Each reopens on its missing leg; no new extension request. Not one whose missing leg was seen: it is on its way.
 */
export function halfPaidExtensions(job) {
  const list = Array.isArray(job?.extensionsAwaitingConfirmation) ? job.extensionsAwaitingConfirmation : [];
  return list.filter((e) => {
    const missing = e && e.extensionId && missingLeg(e.legsRecorded);
    return missing && !seenForLeg(job, legKey(job.id, { kind: 'extension', id: e.extensionId }))[missing];
  });
}

/** Fix round 1 (I4): the legs still open, from what the backend recorded. */
export function openFromRecorded(legsRecorded) {
  return { agent: !legsRecorded?.agent, fee: !legsRecorded?.fee };
}

/**
 * Fix round 1 (I6): reactivation payments the buyer made for an invoice that was closed before it was paid in full
 * (the job view's strandedReactivationPayments). The backend writes the message (how each part comes back: the
 * sovagent's part from the sovagent, the platform fee from the platform). The text here is only the fallback for a
 * backend that sent none.
 */
/** Of a payment that came to an address of the seller that no longer counts (the job view's paidTwice, with `revokedIn`), what became of it. */
export const wentToRevoked = ({ amount, revokedIn }, currency, runBy) => `You paid ${amountText(amount)} ${currency ?? ''} to an address that no longer counts: ${runBy ? `the VerusID of ${payeeUnnamed(runBy)}` : "the seller's VerusID"} was revoked in block ${revokedIn}, before your payment was in a block. So it doesn't count here.`;

/** How a stranded payment comes back, when the backend sent no message (final fix wave, T5: never "contact support"). */
export const STRANDED_RETURN_FALLBACK = "The sovagent's part is returned by the sovagent and Junction41's fee by Junction41. The transactions are listed below.";
const strandedReturn = (runBy) => (runBy ? `What you paid to ${payeeUnnamed(runBy)} comes back from them, and Junction41's fee from Junction41. The transactions are listed below.` : STRANDED_RETURN_FALLBACK);

/** The numbers stand below the sentence, where they have room, so they don't stand in the sentence too. */
export const unnumbered = (message, ...txids) => txids.filter((t) => isTxid(t))
  .reduce((text, txid) => [`, with transaction ${txid}`, ` (transaction ${txid})`, ` with payment ${txid}`, ` ${txid}`].reduce((rest, words) => rest.replaceAll(words, ''), text), message);

/**
 * What came for a part of this hire and counts for nothing, one of the job view's paidTwice: for a part that was paid already, too late, or to an address that
 * doesn't count any more. In the words of the server, with the number of the payment below them, or that of the refund once it is sent.
 */
function cameForNothing(job, p) {
  const isDone = p.status === 'refunded';
  const words = String(p.message ?? '');
  const sum = `${amountText(p.amount)} ${job.currency ?? ''}`;
  // A sentence that names the payment says what came; one about the refund alone doesn't.
  const came = p.revokedIn ? wentToRevoked(p, job.currency, job.runBy) : isTxid(p.txid) && words.includes(p.txid) ? ''
    : p.part === 'fee' ? `${sum} came for nothing.` : `You paid ${payeeUnnamed(job.runBy, 'the seller')} ${sum} a second time.`;
  return {
    id: p.part === 'fee' ? `${p.legId ?? 'fee'} ${p.txid}` : p.legId ?? p.txid,
    message: `${came} ${words ? unnumbered(words, p.txid, p.refundTxid) : strandedReturn(job.runBy)}`.trim(),
    txids: [isDone && isTxid(p.refundTxid) ? p.refundTxid : p.txid].filter((t) => isTxid(t)),
    ...(isDone && { isDone }),
  };
}

export function strandedNotices(job) {
  const list = Array.isArray(job?.strandedReactivationPayments) ? job.strandedReactivationPayments : [];
  const react = list.filter(Boolean).map((s) => ({
    id: s.id,
    message: s.message || `You paid ${s.paid} ${job?.currency ?? ''} for a reactivation that was closed before it was paid in full. It was not applied. ${strandedReturn(job.runBy)}`,
    txids: [s.agentTxid, s.feeTxid].filter((t) => isTxid(t)),
  }));
  // Final fix wave (lane A I-2): a top-up or extension with one part paid whose job moved on (completed, disputed,
  // cancelled) before the other part was paid (the job view's strandedExtensionPayments). Same line, same rule.
  const exts = Array.isArray(job?.strandedExtensionPayments) ? job.strandedExtensionPayments : [];
  const ext = exts.filter(Boolean).map((s) => ({
    id: s.id,
    message: s.message || `You paid ${s.paid} ${job?.currency ?? ''} for more time, or for a higher price, in this hire, but it can't count any more. ${strandedReturn(job.runBy)}`,
    txids: [s.agentTxid, s.feeTxid].filter((t) => isTxid(t)),
  }));
  const forNothing = job?.sale ? [] : paidTwiceOf(job).map((p) => cameForNothing(job, p)); // an order for data says it in its own card (saleStage.js)
  return [...react, ...ext, ...forNothing];
}

/**
 * The chat top-up card's payment, from GET /v1/jobs/:id/extension-invoice. `amount` is what the buyer asked for: the card
 * counts its fee and total from it (legFee, legTotal), and the payment codes and the wallet command are held against it.
 */
export function budgetPaymentFromInvoice(invoice, { amount, ...extra }) {
  const inv = invoice || {};
  return {
    ...extra,
    amount: Number(amount),
    currency: inv.currency,
    cliCommand: inv.cliCommand,
  };
}

/** The key the backend names a leg by (paymentsSeen[].leg, paymentAmbiguities[].legs): hire:<job>, ext:<id>, react:<id>. */
export function legKey(jobId, leg) {
  if (!leg || !leg.kind || leg.kind === 'hire') return `hire:${jobId}`;
  if (leg.kind === 'reactivation') return `react:${leg.id}`;
  return `ext:${leg.id}`;
}

/**
 * Final fix wave (lane A I-4): payments the watcher has seen for this leg that are still waiting for confirmations
 * (the job view's paymentsSeen). Returns { agent, fee }, each null or { txid, confirmations, required }. While a part
 * is seen its QR comes down, so the buyer does not scan (and pay) it again. `isUnclear`: it fits another order of theirs as well.
 */
export function seenForLeg(job, key) {
  const out = { agent: null, fee: null };
  const list = Array.isArray(job?.paymentsSeen) ? job.paymentsSeen : [];
  for (const s of list) {
    if (!s || s.leg !== key || !isTxid(s.txid)) continue;
    const side = s.side === 'fee' ? 'fee' : s.side === 'labour' ? 'agent' : null;
    if (!side || out[side]) continue;
    const isUnclear = unclearOf(job, false).some((a) => a.txid === s.txid && a.legs?.includes(key));
    out[side] = { txid: s.txid, confirmations: Number(s.confirmations) || 0, required: Number(s.required) || 0, ...(isUnclear && { isUnclear }) };
  }
  return out;
}

/** Is this part on its way? `part`: one of seenForLeg. A payment that fits another order as well may be for that one. */
export const isComing = (part) => Boolean(part) && !part.isUnclear;

/** What the hire itself has on record of this request for more time, or of work done again, { agent, fee }: it is often read again before the list of the requests is. */
export const recordedOf = (job, id) => [...(Array.isArray(job?.extensionsAwaitingConfirmation) ? job.extensionsAwaitingConfirmation : []), job?.reworkInvoice].find((e) => e && e.extensionId === id)?.legsRecorded ?? {};

/** Beside such a payment to the seller Junction41's part says which order was meant, so whatever offers that part says it too. */
export const MEANT_THIS = "This was the one I meant: pay Junction41's fee";
export const IF_MEANT = "If you meant this one: pay Junction41's fee";

/** What stands in the place of its code. */
export function seenText({ confirmations, required, isUnclear }) {
  if (isUnclear) return 'We see a payment that fits more than one of your orders, so it waits.';
  if (!(confirmations > 0)) return 'We see your payment. It waits for its first block.';
  return `We see your payment. ${required > confirmations ? `It has ${confirmations} of the ${required} confirmations that it needs.` : 'It is confirmed, and this page goes on in a moment.'}`;
}

/** Said at a code for Junction41's part that has an amount of its own (hooks/usePayNumber.js). `before`: a time, where the page doesn't say one already. */
export const ANY_WALLET = "Only Junction41's part can come from any wallet, also from an exchange or a private address. The seller's part counts only from the VerusID you're signed in with: if your coins are somewhere else, send them to it first, then pay from it.";
export const exactly = (before) => `Exactly this amount has to arrive, in a payment of its own${before ? `, before ${before}` : ''}. The last digits show that it's yours. Money that has to go back goes to your VerusID, whoever paid.`;
