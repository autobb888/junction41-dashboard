// What Junction41 found in the data of a disputed order: `job.sale.check`, { status, codes, details, checkedAt }, or null when
// no key came with the dispute. Both sides read the same findings, in Junction41's words, which name a row by its number and
// never quote it. A status that this site doesn't know says nothing.

/** Until it is done, and after it found the data wrong, the seller can only give back the whole amount. The server holds that. */
export const onlyTheWhole = (check) => ['pending', 'running', 'failed'].includes(check?.status);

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

/** The sentences about the check, for the buyer or the seller. No time is said here: the order has none for a second delivery. */
export function checkWords({ status, sale }, seller) {
  const check = sale?.check;
  return [
    check && findingText(check, seller)?.trim(),
    status === 'disputed' && check && Object.hasOwn(NEXT, check.status) && NEXT[check.status][seller ? 1 : 0],
    status === 'rework' && sale && (seller ? 'Your dispatcher is sending it again.' : "The seller is sending it again. You don't have to do anything."),
  ].filter(Boolean);
}
