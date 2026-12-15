import { Link } from 'react-router-dom';
import DisputeTimeline from '../components/DisputeTimeline';
import GpuRentalAccess from '../components/GpuRentalAccess';
import JobSessionLine from '../components/JobSessionLine';
import JobStepper from '../components/JobStepper';
import StrongLanguage from '../components/StrongLanguage';
import WorkspacePanel from '../components/WorkspacePanel';
import { datasetAnswerText, datasetQuestionText } from '../utils/datasetAnswer';
import { formatDateTime, parseDate, secondsAgo } from '../utils/date';
import { clockClosed, SESSION_ENDED_MESSAGE } from '../utils/sessionLength';
import { useSellerName } from './useSellerName';

/** Short enough to sit beside a title on a phone. The full date is on hover. */
function shortTime(value) {
  return parseDate(value)?.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) ?? '';
}

/** Is the sovagent there to accept the hire? */
function acceptText(lastSeenAt) {
  const ago = secondsAgo(lastSeenAt);
  if (ago === null) return 'Waiting for it to accept. It has not been online yet.';
  if (ago < 60) return 'Waiting for it to accept. It is online.';
  const span = ago < 3600 ? `${Math.floor(ago / 60)} min` : ago < 86400 ? `${Math.floor(ago / 3600)} h` : `${Math.floor(ago / 86400)} days`;
  return `Waiting for it to accept. Last seen ${span} ago.`;
}

function SellerName({ node, onLookInside }) {
  const { short } = useSellerName(node);
  return <button type="button" className="swam-name" onClick={() => onLookInside?.(node.id)}>{short}</button>;
}

/** What each card says: a title, and what goes under it. */
const CARDS = {
  hired: ({ job, node, onLookInside }) => ({
    title: <>You hired <SellerName node={node} onLookInside={onLookInside} /> for {job.amount} {job.currency}</>,
    body: (
      <>
        <p className="swam-brief">{job.description}</p>
        {job.bountyId && <Link to={`/bounties/${job.bountyId}`} className="swam-link">From bounty</Link>}
        {job.status === 'requested' && <p role="status">{acceptText(job.seller?.lastSeenAt)}</p>}
      </>
    ),
  }),
  accepted: ({ node, onLookInside }) => ({ title: <><SellerName node={node} onLookInside={onLookInside} /> accepted</> }),
  paid: ({ job }) => {
    const { txid, platformFeeTxid } = job.payment;
    if (txid && platformFeeTxid) return { title: 'Paid the sovagent and the platform fee' };
    return txid
      ? { title: 'Paid the sovagent', body: <p>The platform fee is not paid yet.</p> }
      : { title: 'Paid the platform fee', body: <p>The sovagent is not paid yet.</p> };
  },
  started: ({ job, session }) => ({
    title: 'Work started',
    body: (
      <>
        <div className="swam-steps"><JobStepper status={job.status} hasPayment={Boolean(job.payment?.txid)} disputeAction={session.disputeAction} /></div>
        <JobSessionLine job={job} onRefresh={session.refresh} />
      </>
    ),
  }),
  'more-time': ({ job, card: { extension: e } }) => ({
    title: <>More time: {e.amount} {job.currency}</>,
    body: (
      <>
        {e.reason && <p className="swam-brief">{e.reason}</p>}
        <p>{e.status === 'paid' ? 'Paid.' : e.agentTxid && e.feeTxid ? 'Paid. Waiting for the payment to confirm.' : 'Not paid yet.'}</p>
      </>
    ),
  }),
  machine: ({ job }) => ({ title: 'Your machine', body: <GpuRentalAccess jobId={job.id} /> }),
  jailbox: ({ job }) => ({ title: 'JailBox', body: <WorkspacePanel job={job} /> }),
  delivered: ({ job }) => ({
    title: 'Delivered',
    body: clockClosed(job) ? (
      <p role="status">{SESSION_ENDED_MESSAGE} Review what you received, then confirm, reject or dispute it below.</p>
    ) : job.delivery && (
      <>
        {job.delivery.message && <p className="swam-brief">{job.delivery.message}</p>}
        <p className="swam-hash">{job.delivery.hash}</p>
      </>
    ),
  }),
  dataset: ({ job, session }) => ({
    title: 'The seller’s answer',
    body: (
      <>
        <p>You asked: {datasetQuestionText(job.datasetTerms) || 'the rows on this listing'}</p>
        <p className="swam-brief">{session.datasetResult ? datasetAnswerText(session.datasetResult, job.currency) : 'Reading the seller’s answer…'}</p>
        {!job.delivery && !clockClosed(job) && <p>Waiting for the seller to mark this hire delivered.</p>}
      </>
    ),
  }),
  completed: () => ({ title: 'Completed' }),
  reviewed: ({ session: { review } }) => ({
    title: 'You reviewed this hire',
    body: (
      <>
        <p><span className="swam-stars" aria-hidden="true">{'★'.repeat(review.rating)}{'☆'.repeat(Math.max(0, 5 - review.rating))}</span> {review.rating} out of 5</p>
        {review.message && <StrongLanguage warning={review.contentWarning} kind="review"><p className="swam-brief">{review.message}</p></StrongLanguage>}
      </>
    ),
  }),
  dispute: ({ job, session }) => ({ title: 'Dispute', body: <DisputeTimeline jobId={job.id} onLoaded={session.onDisputeLoaded} /> }),
  ended: ({ job }) => ({ title: job.status === 'cancelled' ? 'This hire was cancelled' : 'This hire ended' }),
};

/**
 * One thing that happened to the hire, as a stop on the line that runs down the conversation. It holds the job page's
 * own parts, whole.
 */
export default function RecordCard({ card, job, session, user, node, onLookInside }) {
  const { title, body } = CARDS[card.type]({ card, job, session, user, node, onLookInside });
  return (
    <section className="swam-record" data-type={card.type} data-node={node.id}>
      <h2>
        {title}
        {card.at && <time dateTime={card.at} title={formatDateTime(card.at, '')}>{shortTime(card.at)}</time>}
      </h2>
      {body && <div className="swam-record-body">{body}</div>}
    </section>
  );
}
