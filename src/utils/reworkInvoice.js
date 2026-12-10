// WS5 (2026-12-05): a priced rework is paid before it starts. The platform exposes the open
// rework invoice on the job (`reworkInvoice`); the buyer pays it through the extension pay
// panel, and the sovagent starts the rework once it is paid.
//
// Fix round 1 (I5): never invite a second on-chain payment. A late payment ('unpaid') or a
// payment whose legs are both recorded is "confirming"; with one leg recorded, only the
// missing leg is offered.
import { firstQuotedArg, sendCurrencyCommand } from './shellQuote.js';

// Final fix wave (lane C M4): what the confirming panel says. A late payment (the invoice is
// 'unpaid', or a recorded leg reads late: reworkInvoice.paymentLate) is not "received".
export const REWORK_COPY = {
  confirming: "Payment received, confirming. The sovagent starts the rework once it is mined. Don't send it again.",
  late: "Rework payment not mined in time. The rework is on hold until it confirms. Don't send it again.",
  partLate: 'The leg already sent is not mined yet. The rework starts once both legs confirm.',
};

/**
 * Task 6 (T2 parked minor): the pay panel's line when no wallet command can be built (the invoice lacks the leg's
 * address or the sender name could not be read). It replaced an empty code block and a `./verus -testnet null` copy.
 */
export const PAY_COMMAND_MISSING = "The wallet command couldn't be built from this invoice. Reload the page. If it stays missing, send the amounts above from your wallet and paste the txid below.";

/** The confirming panel's text for a reworkPayment() result. */
export function reworkStatusText(rework) {
  return rework && rework.late ? REWORK_COPY.late : REWORK_COPY.confirming;
}

/**
 * Pay-panel data for the buyer's open rework invoice, or null when there is nothing to show.
 * { extensionId, amount, fee, total, payAgent, payFee, confirming, late }
 */
export function reworkPayment(job, isBuyer) {
  if (!job || !isBuyer || job.status !== 'rework') return null;
  const inv = job.reworkInvoice;
  if (!inv || !inv.extensionId || inv.status === 'paid') return null;
  const amount = Number(inv.amount);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const fee = Number.isFinite(Number(inv.fee)) ? Number(inv.fee) : +(amount * 0.05).toFixed(8);
  const legs = inv.legsRecorded || {};
  const late = inv.status === 'unpaid';
  const payAgent = !late && !legs.agent;
  const payFee = !late && !legs.fee;
  return {
    extensionId: inv.extensionId,
    amount,
    fee,
    total: +(amount + fee).toFixed(8),
    payAgent,
    payFee,
    confirming: !payAgent && !payFee,
    late: late || inv.paymentLate === true,
  };
}

/** The sendcurrency command for only the legs still missing (null when none are). */
export function reworkLegCommand(invoice, { payAgent, payFee }) {
  if (!invoice) return null;
  if (payAgent && payFee) return invoice.cliCommand;
  if (!payAgent && !payFee) return null;
  const want = payAgent ? invoice.agentPayment?.address : invoice.feePayment?.address;
  const param = (invoice.sendcurrencyParams || []).find((p) => p && p.address === want);
  // The backend quotes the sender with shellQuote (Task 2 fix round 1, I-2); firstQuotedArg also reads an older
  // backend's plain double-quoted name, and the leg command is re-quoted either way.
  const sender = firstQuotedArg(invoice.cliCommand, 'sendcurrency');
  if (!param || !sender) return null;
  return sendCurrencyCommand(sender, [param]);
}

/** The payment POST body for only the legs still missing. */
export function reworkPayBody(txid, { payAgent, payFee }) {
  const body = {};
  if (payAgent) body.agentTxid = txid;
  if (payFee) body.feeTxid = txid;
  return body;
}

/** A rework invoice row (GET /extensions `kind`) is not an extension to pay from the extension flow. */
export function isReworkExtension(ext) {
  return !!(ext && ext.kind === 'rework');
}
