// What Junction41 found in the data of a disputed order: `job.sale.check`, { status, codes, details, checkedAt }, or null when
// no key came with the dispute. Both sides read the same findings, in Junction41's words, which name a row by its number and
// never quote it. A status that this site doesn't know says nothing. What the seller answered, and until when they have to send
// the data again, is `job.sale.disputeAnswer` and `job.sale.deliverAgainBy`.
import { shortTime } from './date.js';
import { saidOf } from './goods.js';

/** Until it is done, and after it found the data wrong, the seller can only give back the whole amount. The server holds that. */
export const onlyTheWhole = (check) => ['pending', 'running', 'failed'].includes(check?.status);

/** The data was sent again, because the first was wrong: a dispute without a check of this one would leave the seller free to reject it. */
export const keyIsNeeded = ({ sale }) => sale?.deliveryNumber > 1 && !sale.partsDeletedAt;

/** What it found, and no more than that: "passed" with a code (ROWS_NOT_PROVED) means that not everything could be compared. */
function findingText({ status, codes, details }, seller) {
  const found = (details ?? []).join(' ');
  if (status === 'failed') return `Junction41 checked the data, and it isn't what ${seller ? 'the buyer' : 'you'} ordered. ${found}`;
  if (status !== 'passed') return null;
  return codes?.length > 0 || found
    ? `Junction41 checked the data and found nothing wrong, but it couldn't check everything. ${found}`
    : 'Junction41 checked the data, and every check passed: it fits the order, and it is what the seller published.';
}

const CHECKING = [
  "Junction41 is checking the data with your key. It takes a few minutes. Until that is done the seller can't reject the dispute: they can only give back the whole amount.",
  "Junction41 is checking the data with the buyer's key. It takes a few minutes. Until that is done you can't reject the dispute. You can give back the whole amount at any time.",
];
const QUALITY = 'This is now a dispute about quality.';
const BROKE = "Junction41 couldn't check the data. That says nothing about the data, and nobody is blamed for it. This is a dispute like any other now.";

/** What it means for a dispute that is open: [to the buyer, to the seller]. */
const NEXT = {
  pending: CHECKING,
  running: CHECKING,
  failed: ["The seller can't reject the dispute: they can only give back the whole amount.", "You can't reject the dispute. Give back the whole amount."],
  passed: [QUALITY, QUALITY],
  error: [BROKE, BROKE],
};

/** What the seller has answered. Undefined: a server that doesn't say it. */
function answerText({ disputeAnswer: answer, check }, status, seller) {
  if (status === 'defaulted' && answer?.action === 'refund') return null; // that it isn't paid comes with what follows
  if (answer?.action === 'rejected') return `${seller ? 'You' : 'The seller'} rejected the dispute.`;
  if (answer?.action === 'refund') {
    const sum = answer.refundPercent === 100 ? 'the whole amount' : `${answer.refundPercent}% of the price`;
    return status === 'resolved' ? `${seller ? 'You' : 'The seller'} gave back ${sum}.` : `${seller ? 'You' : 'The seller'} agreed to give back ${sum}. It isn't on record yet.`;
  }
  if (answer !== null || status !== 'disputed' || check?.status === 'failed') return null; // once it was wrong, what comes next needs no answer
  return seller ? "You haven't answered the dispute yet." : "The seller hasn't answered the dispute yet.";
}

const NOT_THE_RIGHT_DATA = ["The seller didn't send the right data, so the whole amount is owed back to you.", "The right data didn't come, so you owe the buyer the whole amount."];
const NEVER_SENT = ["The seller agreed to give back the whole amount and hasn't, so it is owed to you.", "You agreed to give back the whole amount and haven't, so you owe it to the buyer."];
const NO_SALES = "You can't sell anything until it is returned.";

/** The data was wrong: it is being sent again, it was, or its money is owed back. */
function againTexts({ status, sale }, seller) {
  const until = sale.deliverAgainBy && shortTime(sale.deliverAgainBy);
  if (status === 'rework') {
    if (!until) return [seller ? 'Your dispatcher is sending it again.' : "The seller is sending it again. You don't have to do anything."];
    return seller ? [`Send the right data by ${until}. Your dispatcher does it by itself: check that it's running. If the right data doesn't come by then, you owe the buyer the whole amount, and can't sell until it is returned.`]
      : [`The seller is sending it again, and has until ${until}. You don't have to do anything. If the right data doesn't come by then, the whole amount is owed back to you.`];
  }
  if (status === 'defaulted' && sale.disputeAnswer?.action === 'refund') return [NEVER_SENT[seller ? 1 : 0], seller && NO_SALES];
  if (status === 'defaulted') return [sale.check?.status === 'failed' && NOT_THE_RIGHT_DATA[seller ? 1 : 0], seller && NO_SALES];
  if (status !== 'delivered' || !(sale.deliveryNumber > 1) || sale.partsDeletedAt) return [];
  return [seller ? "You have sent the data again. If it's wrong too, you owe the buyer the whole amount."
    : "The seller has sent it again, because the first data was wrong. If this isn't right either, open a dispute and let Junction41 check it: if the check finds that too, the whole amount is owed back to you."];
}

/** Without the data nothing can be checked, whether a key came with the dispute or not (the server's SALE_DATA_DELETED). */
const NOTHING_TO_CHECK = "Junction41 can't check it any more, so this is a dispute like any other.";

/** The sentences about the check and what follows from it, for the buyer or the seller. */
export function checkWords({ status, sale }, seller) {
  if (!sale) return [];
  const { check } = sale;
  const isOpen = status === 'disputed';
  return [
    check && findingText(check, seller)?.trim(),
    isOpen && check && Object.hasOwn(NEXT, check.status) && NEXT[check.status][seller ? 1 : 0],
    isOpen && !check && sale.partsDeletedAt && `${NOTHING_TO_CHECK}${seller ? '' : " A key that you sent with it wasn't kept."}`,
    answerText(sale, status, seller),
    ...againTexts({ status, sale }, seller),
  ].filter(Boolean).map((text) => saidOf(sale, text));
}

/**
 * The same in a word or two, for the steps of the dispute: { label, text, waiting }. `dispute`: as the server has it. The one
 * chance to send the data again is written there as a rework that was offered for nothing and accepted, and nobody did either.
 */
export const disputeStep = (job, dispute, seller) => Object.fromEntries(Object.entries(stepOf(job, dispute, seller)).map(([name, text]) => [name, saidOf(job.sale, text)]));

function stepOf({ status, sale }, dispute, seller) {
  if (dispute.action === 'rework') {
    const until = sale.deliverAgainBy && shortTime(sale.deliverAgainBy);
    if (status === 'rework') return { label: 'Being sent again', text: until ? `The data was wrong. ${seller ? 'You have' : 'The seller has'} until ${until} to send it again.` : 'The data was wrong.' };
    if (['defaulted', 'resolved'].includes(status)) return { label: 'Not sent again', text: 'The data was wrong, and the right data didn\'t come.' };
    return { label: 'Sent again', text: 'The data was wrong, and the seller sent it again.' };
  }
  if (dispute.action !== 'pending' || status !== 'disputed') return {};
  if (['pending', 'running'].includes(sale.check?.status)) return { waiting: 'Junction41 is checking the data…' };
  if (sale.check?.status === 'failed') return { waiting: "The data isn't what was ordered. What comes next follows by itself…" };
  return { waiting: seller ? 'Waiting for your answer…' : 'Waiting for the seller to answer…' };
}
