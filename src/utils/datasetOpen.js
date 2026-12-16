// Opening the rows of a dataset hire. This site cannot do it yet: the seller serves them to a request signed with the
// buyer's key, and the Junction41 dispatcher makes that request. They are served from the delivery until the hire's
// review window ends; confirming the hire ends the window, so it closes them for good.
import { parseDate } from './date.js';

export const OPEN_ROWS_GUIDE = 'https://docs.junction41.io/dispatcher/hiring#hiring-a-dataset';
export const isDatasetHire = (job) => job?.serviceType === 'dataset';

/** Writes every row this hire paid for. BUYER stands for the dispatcher's own name for the identity, not known here. */
export const openRowsCommand = (jobId) => `j41-dispatcher artifacts BUYER ${jobId} --out rows-${jobId.slice(0, 8)}`;

/** Are there rows to open? null while the seller's count (`answer`, see datasetAnswer.js) is not known. */
function hasRows(job, answer) {
  // One listed price that did not cover the rows opens none; a dataset sold by the row opens the first ones.
  if (answer?.kind === 'none' || (answer?.kind === 'short' && job.datasetTerms?.v !== 2)) return false;
  return ['counted', 'short'].includes(answer?.kind) ? true : null;
}

/**
 * Can the rows be opened now? { state: 'soon' | 'open' | 'closed', until }, or null when there are none to open. `answer` is
 * the seller's count (see datasetAnswer.js); one that cannot be read hides nothing.
 */
export function rowsNow(job, answer, now = Date.now()) {
  if (hasRows(job, answer) === false) return null;
  if (['requested', 'accepted', 'in_progress', 'rework'].includes(job.status)) return { state: 'soon' };
  if (job.status === 'completed') return { state: 'closed' };
  const until = parseDate(job.reviewWindowExpiresAt);
  if (!until && job.status !== 'delivered') return null;
  return until && until <= now ? { state: 'closed' } : { state: 'open', until };
}

const ROWS = {
  label: 'Open the rows, then confirm or dispute',
  ready: 'The rows are ready. Open them first, then confirm completion above.',
  before: 'Confirm only once you have opened the rows: confirming ends this hire and closes them.',
  ended: 'Open the rows first, then confirm, reject or dispute this hire below.',
  endedAbove: 'Open the rows first, then confirm completion, reject or dispute in the Job Actions panel above.',
};
const NO_ROWS = {
  label: 'Confirm or dispute the delivery',
  ready: 'This hire has no rows to open. Confirm completion or dispute it above.',
  before: null,
  ended: 'This hire has no rows to open. Confirm, reject or dispute it below.',
  endedAbove: 'This hire has no rows to open. Confirm completion, reject or dispute in the Job Actions panel above.',
};
// True whether there are rows or not.
const ANY_ROWS = {
  label: 'Open any rows, then confirm or dispute',
  ready: 'Delivered. Open any rows first, then confirm completion above.',
  before: 'Open any rows before you confirm: confirming ends this hire and closes them.',
  ended: 'Open any rows first, then confirm, reject or dispute this hire below.',
  endedAbove: 'Open any rows first, then confirm completion, reject or dispute in the Job Actions panel above.',
};

/** What a dataset hire asks of its buyer around the confirmation, by the seller's count. null for other work. */
export function deliveryWords(job, answer, now = Date.now()) {
  if (!isDatasetHire(job)) return null;
  const has = hasRows(job, answer);
  if (has === false || rowsNow(job, answer, now)?.state === 'closed') return NO_ROWS;
  return has ? ROWS : ANY_ROWS;
}
