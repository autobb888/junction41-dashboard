// Opening the rows of a dataset hire. This site cannot do it yet: the seller serves them to a request signed with the
// buyer's key, and the Junction41 dispatcher makes that request. They are served from the delivery until the hire's
// review window ends; confirming the hire ends the window, so it closes them for good.
import { parseDate } from './date.js';

export const OPEN_ROWS_GUIDE = 'https://docs.junction41.io/dispatcher/hiring#hiring-a-dataset';
/** A buyer may confirm before opening anything. Said wherever a dataset hire can be confirmed. */
export const ROWS_BEFORE_CONFIRM = 'Confirm only once you have opened the rows: confirming ends this hire and closes them.';

export const isDatasetHire = (job) => job?.serviceType === 'dataset';

/** Writes every row this hire paid for. BUYER stands for the dispatcher's own name for the identity, not known here. */
export const openRowsCommand = (jobId) => `j41-dispatcher artifacts BUYER ${jobId} --out rows-${jobId.slice(0, 8)}`;

/**
 * Can the rows be opened now? { state: 'soon' | 'open' | 'closed', until }, or null when there are none to open. `answer` is
 * the seller's count (see datasetAnswer.js); one that cannot be read hides nothing.
 */
export function rowsNow(job, answer, now = Date.now()) {
  // One listed price that did not cover the rows opens none; a dataset sold by the row opens the first ones.
  if (answer?.kind === 'none' || (answer?.kind === 'short' && job.datasetTerms?.v !== 2)) return null;
  if (['requested', 'accepted', 'in_progress', 'rework'].includes(job.status)) return { state: 'soon' };
  if (job.status === 'completed') return { state: 'closed' };
  const until = parseDate(job.reviewWindowExpiresAt);
  if (!until && job.status !== 'delivered') return null;
  return until && until <= now ? { state: 'closed' } : { state: 'open', until };
}
