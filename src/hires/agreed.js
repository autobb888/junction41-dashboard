// By what a sealed hire is paid on this page: the price and the address of the order that the person signed, as the worker held them (hire.js,
// `agreed`), and never those that Junction41 gives beside it. Without them nobody is paid.
import { faultWords, hireWords } from './words.js';

const HOLDING = 'Holding the price and the address against what you signed…';
const OPEN_FIRST = 'Open this hire first. This page shows what to pay once it has checked the price and the address against what you signed.';
const NOT_TAKEN = "The seller hasn't taken your order yet, so there is nothing to pay.";
const NOT_READY = 'The seller is getting it ready, so there is nothing to pay yet.';

/** Its keys are in the program that made it, and no wallet has them. */
const BY_PROGRAM = "The program that made this hire pays for it. It can check the price and the address against what was signed, and this page can't.";

/** What stands over the actions of a hire that is open here, or null. */
export function openNote(job, { seller, agreed }) {
  if (job.status === 'requested') return "Your order is sent. Don't pay yet: the seller's program looks at it first.";
  if (job.status === 'accepted' && seller === 'taken' && agreed) return 'The seller took your order. This page checked their answer, the price and the address against what you signed.';
  return null;
}

/** Why this page doesn't let the person pay now, or null. `hire`: what useSealedHire gives, null for a hire that is no sealed one of theirs. */
export function whyNotPaid(job, hire) {
  if (!hire || hire.agreed) return null;
  if (hire.problem) return hireWords(hire.problem);
  if (hire.sale?.fault) return faultWords(hire.sale.fault);
  if (hire.sale && hire.seller === 'taken') return NOT_READY;
  return { looking: HOLDING, locked: hire.byProgram ? BY_PROGRAM : OPEN_FIRST }[hire.is] ?? NOT_TAKEN;
}

/** What was bought, out of the order itself: of a sealed one Junction41 knows only how far it is. `isOpenHere`: this page can open what comes. */
function saleOf({ sale }, hire) {
  if (!sale || !hire.sale?.datasetId) return null;
  const { kind, buy, edition, rows = null, bytes = null } = hire.sale;
  return { sale: { ...sale, kind, buy, edition, rows, bytes, isOpenHere: true } };
}

/** The job as the page may see it that shows this hire: what to pay, and what was bought, are those of the order. */
export function agreedJob(job, hire) {
  if (!hire) return job;
  const known = { ...job, ...saleOf(job, hire) };
  if (!hire.agreed) return { ...known, payment: { ...job.payment, address: null, addressUnknown: true } };
  const { payTo, amount, fee, currency } = hire.agreed;
  return { ...known, amount: Number(amount), currency, payment: { ...job.payment, address: payTo, feeAmount: Number(fee) } };
}
