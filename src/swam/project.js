// The shape every part of the swam manager reads (spec 2026-12-15 §8). In step 1 one job is one project; in step 2
// the backend returns the same shape with children, and the screen does not change.
import { shouldAutoOpenReview } from '../utils/jobReview.js';
import { canPayAgain, pausedSessionPanel } from '../utils/paymentState.js';
import { payeeUnnamedOf } from '../utils/payee.js';
import { reworkPayment } from '../utils/reworkInvoice.js';
import { datasetQuestionText, hireWords } from '../utils/datasetAnswer.js';
import { deliveryWords } from '../utils/datasetOpen.js';
import { isDeclined } from '../utils/declined.js';
import { owesRefund } from '../utils/disputeNext.js';
import { parseDate } from '../utils/date.js';
import { isSkill, isUntold, saidOf } from '../utils/goods.js';
import { ambiguityNotice, legKey, seenForLeg } from '../utils/legPay.js';
import { payTimeIsOver } from '../utils/payBy.js';
import { halfPaidNow, isTimeComing, yesEndsRental } from '../utils/rentalTime.js';
import { isSale, saleView } from '../utils/saleStage.js';
import { awayLine, gotText, isRental, isSealed, readersOf, timeIsOver } from '../utils/sealedHire.js';

const KINDS = { dataset: 'data', 'gpu-rental': 'compute', 'api-endpoint': 'model' };
const FINISHED = ['completed', 'resolved', 'resolved_rejected'];
const CANCELLED = ['cancelled', 'failed'];
const TITLE_MAX = 60;

export function nodeKind(serviceType) {
  return KINDS[serviceType] || 'agent';
}

export function projectTitle(description) {
  const line = String(description ?? '').split('\n').map((l) => l.trim()).find(Boolean);
  if (!line) return 'Untitled project';
  return line.length > TITLE_MAX ? `${line.slice(0, TITLE_MAX - 1)}…` : line;
}

/** The hire payment the buyer still has to send: 'agent', 'fee' or null. A payment seen on the chain counts as sent, and once the time to pay is over none is asked for. */
function unpaidLeg(job) {
  if (job.status !== 'accepted' || !(Number(job.amount) > 0) || payTimeIsOver(job)) return null;
  const seen = (side) => (job.paymentsSeen || []).some((p) => p.side === side);
  if (!job.payment?.txid && !seen('labour')) return 'agent';
  if (!job.payment?.platformFeeTxid && !seen('fee')) return 'fee';
  return null;
}

/**
 * Until when a rented computer runs, in milliseconds, or null where nothing says it. It is delivered for all of its time, and its time to complain
 * is that time. While Junction41's SovGuard is away it stands still.
 */
export function runsUntil(job) {
  if (job.status !== 'delivered' || !isRental(job)) return null;
  return awayLine(job)?.isNow ? Infinity : parseDate(job.reviewWindowExpiresAt)?.getTime() ?? null;
}

/**
 * What this job is waiting on the buyer for, or null. `extra` carries what the job itself does not say: requests that
 * arrive over the chat (in a sealed hire `isPriceAsked`), time asked for or agreed (JobActions reads those), the dispute's current step, whether promised work
 * is late (`isLate`), and the seller's count for a dataset hire.
 */
export function needsYou(job, { budgetRequests = [], isPriceAsked = false, extensionRequests = 0, extensionsToPay = 0, disputeAction = null, isLate = false, datasetAnswer } = {}) {
  const label = needsLabel(job, { budgetRequests, isPriceAsked, extensionRequests, extensionsToPay, disputeAction, isLate, datasetAnswer });
  return label ? { label } : null;
}

function needsLabel(job, { budgetRequests, isPriceAsked, extensionRequests, extensionsToPay, disputeAction, isLate, datasetAnswer }) {
  if (isSale(job)) return saleView(job).needs;
  const leg = unpaidLeg(job);
  if (leg === 'agent') return `Pay ${payeeUnnamedOf(job)}`;
  if (leg === 'fee' && !seenForLeg(job, legKey(job.id)).agent?.isUnclear) return "Pay Junction41's fee"; // else the fee says which order was meant
  if (canPayAgain(job) && !job.payment?.awaitingConfirmation) return 'Pay again';
  // A computer or a model that runs waits for no yes: that would end it.
  if (job.status === 'delivered' && timeIsOver(job) && isTimeComing(job)) return null;
  if (job.status === 'delivered' && !yesEndsRental(job)) {
    return deliveryWords(job, datasetAnswer)?.label ?? (timeIsOver(job) ? `Accept ${gotText(job)}` : 'Confirm or dispute the delivery');
  }
  const rework = reworkPayment(job, true);
  if (rework && (rework.payAgent || rework.payFee)) return 'Pay for the rework';
  if (pausedSessionPanel(job)) return 'Resume the session';
  if (halfPaidNow(job).length > 0) return 'Finish paying for more time';
  if (extensionsToPay > 0) return 'Pay for more time';
  if (ambiguityNotice(job)) return job.paymentAmbiguities.some((a) => a?.message) ? 'About a payment you made' : 'Tell us which payment this was';
  if (isPriceAsked || budgetRequests.some((r) => r.status === 'pending' && r.requester !== 'buyer')) return 'Answer a budget request';
  if (extensionRequests > 0) return 'Answer a request for more time';
  if (job.status === 'disputed' && disputeAction === 'rework') return 'Answer the rework offer';
  if (job.status === 'rework' && isLate) return 'Promised work is late'; // the buyer can complain again
  return null;
}

/** Is it over without a result? An order for a dataset that wasn't paid in time reads `cancelled`, and can still be completed. */
const isCancelled = (job) => (isSale(job) ? saleView(job).over : CANCELLED.includes(job.status));

function projectState(job, needs) {
  if (needs) return 'needs-you';
  if (job.status === 'disputed' || owesRefund(job)) return 'disputed'; // not over: the money isn't back
  if (FINISHED.includes(job.status)) return 'finished';
  if (isCancelled(job)) return 'cancelled';
  return 'working';
}

/**
 * The review you still owe for this hire: 'pending', 'unknown' (nobody has looked for one yet) or null. It is yours
 * because you hired: what a sovagent hires, that sovagent reviews. A cancelled or disputed hire can be rated, but
 * never has to be.
 */
function owedReview(job, reviewed) {
  if (reviewed === true || !shouldAutoOpenReview(job)) return null;
  return reviewed === false ? 'pending' : 'unknown';
}

function nodeState(job) {
  if (FINISHED.includes(job.status)) return 'finished';
  if (isCancelled(job) || owesRefund(job)) return 'failed';
  return 'working';
}

/** What a data hire is for: the dataset's id (a hire by free text has none), the question, and how many rows the seller counted. */
function nodeDataset(job) {
  const { datasetTerms: terms, sale } = job;
  if (!terms) return null;
  return { id: terms.datasetId ?? null, asked: sale?.buy === 'whole' ? saidOf(sale, 'the whole dataset') : datasetQuestionText(terms), rows: sale?.rows || null };
}

/** Does a sealed order not say what it is for? Junction41 doesn't know whether that is data or a skill, and the browser in which it was ordered or opened does (useSold). */
export const isUntoldSale = (job) => isSealed(job) && isSale(job) && isUntold(job.sale);

/** `extra`: what the job itself doesn't say, as for needsYou, and `sold`, the kind of a sealed order for data or a skill where it is known here. */
export function projectFromJob(given, extra = {}) {
  const job = extra.sold && isUntoldSale(given) ? { ...given, sale: { ...given.sale, kind: extra.sold } } : given;
  const needs = needsYou(job, extra);
  const cost = { amount: job.amount, currency: job.currency };
  const kind = isSkill(job.sale) ? 'skill' : isUntoldSale(job) ? 'goods' : nodeKind(job.serviceType);
  const stateName = isSale(job) ? saleView(job).title : owesRefund(job) ? 'Refund owed' : isDeclined(job) ? 'Declined' : null;
  const named = stateName && { stateName };
  return {
    ...named,
    id: job.id,
    title: projectTitle(hireWords(job)),
    isSealed: isSealed(job),
    canAttach: !isSealed(job) || extra.isWritable === true, // a sealed one is written to where it is open
    readers: readersOf(job),
    state: projectState(job, needs),
    needs,
    review: owedReview(job, extra.reviewed),
    funds: null,
    paid: cost,
    bountyId: job.bountyId ?? null,
    createdAt: job.timestamps?.created ?? null,
    root: {
      ...named,
      id: job.id,
      kind,
      verusId: job.sellerVerusId,
      name: null,
      listing: job.serviceId ?? null,
      dataset: nodeDataset(job),
      talkable: kind === 'agent',
      state: nodeState(job),
      cost,
      record: {
        jobId: job.id,
        jobHash: job.jobHash ?? null,
        payee: payeeUnnamedOf(job),
        agentTxid: job.payment?.txid ?? null,
        feeTxid: job.payment?.platformFeeTxid ?? null,
      },
      hiredBy: 'you',
      askedBy: 'you',
      views: [],
      children: [],
    },
  };
}

/** What this project wants from you, in words, or null. A finished hire can still want its review. */
export function waitsOnYou(project) {
  return project.needs?.label ?? (project.review === 'pending' ? 'Leave a review' : null);
}

/** Every node of a project, the root first. */
export function allNodes(project) {
  return [project.root, ...project.root.children];
}

export const KIND_LABELS = { agent: 'SovAgent', data: 'SovData', skill: 'Skill', goods: 'SovData or skill', compute: 'SovCompute', model: 'SovModel' };
const STATE_LABELS = { working: 'Working', 'needs-you': 'Waiting on you', disputed: 'Disputed', finished: 'Finished', cancelled: 'Cancelled', failed: 'Ended' };
/** The state of a project or a node, in a word or two. An order for a dataset has the name of its stage. */
export const stateLabel = ({ state, stateName }) => stateName ?? STATE_LABELS[state];
