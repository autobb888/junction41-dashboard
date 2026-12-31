import { useContext, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import OpenRows from '../components/datasets/OpenRows';
import SaleCard from '../components/datasets/SaleCard';
import DisputeTimeline from '../components/DisputeTimeline';
import EndedHire from '../components/EndedHire';
import GpuRentalAccess from '../components/GpuRentalAccess';
import ComputerAccess from '../components/hires/ComputerAccess';
import { HelpersAllowed } from '../components/hires/Helpers';
import SaveFile from '../components/hires/SaveFile';
import StrongLanguage from '../components/StrongLanguage';
import WorkspacePanel from '../components/WorkspacePanel';
import { HireContext } from '../context/HireContext';
import { hireWords as problemWords } from '../hires/words';
import { boughtWords, datasetAnswerText, datasetQuestionText, hireWords } from '../utils/datasetAnswer';
import { secondsAgo, shortTime } from '../utils/date';
import { deliveryWords } from '../utils/datasetOpen';
import { isDeclined } from '../utils/declined';
import { endedUnpaid } from '../utils/paymentState';
import { payeeUnnamed } from '../utils/payee';
import { isSale, saleView } from '../utils/saleStage';
import { isRental, isSealed } from '../utils/sealedHire';
import { clockClosed, SESSION_ENDED_MESSAGE } from '../utils/sessionLength';
import { TEXTS_REMOVED } from '../utils/textsRemoved';
import { linesShown } from '../utils/visibleText';
import Step, { Result } from './Step';
import { Typed } from './Turn';
import { useSellerName } from './useSellerName';
import WarningBadge from '../components/WarningBadge';

/** Is the sovagent there to accept the hire? */
function acceptText(lastSeenAt) {
  const ago = secondsAgo(lastSeenAt);
  if (ago === null) return 'Waiting for it to accept. It has not been online yet.';
  if (ago < 60) return 'Waiting for it to accept. It is online.';
  const span = ago < 3600 ? `${Math.floor(ago / 60)} min` : ago < 86400 ? `${Math.floor(ago / 3600)} h` : `${Math.floor(ago / 86400)} days`;
  return `Waiting for it to accept. Last seen ${span} ago.`;
}

function SellerName({ node, onLookInside }) {
  const seller = useSellerName(node);
  return <><button type="button" className="swam-name" onClick={() => onLookInside?.(node.id)}>{seller}</button><WarningBadge account={node.verusId} name={seller} /></>;
}

function paidText({ payment: { txid, platformFeeTxid }, runBy }) {
  if (txid && platformFeeTxid) return '';
  return txid ? `${payeeUnnamed(runBy)} but not Junction41's fee` : `Junction41's fee but not ${payeeUnnamed(runBy)}`;
}

/** The small steps of a hire: what each says in a fold, and its rows when the fold is open. */
const SMALL = {
  accepted: { said: () => 'accepted', rows: (job, at) => [['Accepted', shortTime(at)]] },
  paid: {
    said: (job) => `paid ${paidText(job)}`.trim(),
    rows: ({ payment: { txid, platformFeeTxid }, runBy }) => [txid && [`Paid ${payeeUnnamed(runBy)}`, txid], platformFeeTxid && ["Paid Junction41's fee", platformFeeTxid]].filter(Boolean),
  },
  started: { said: () => 'started', rows: (job, at) => [['Started', shortTime(at)]] },
};

/** The small steps that followed at once, on one line that opens. */
function Fold({ cards, job }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <button type="button" className="swam-result swam-fold" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {cards.map((c) => SMALL[c.type].said(job)).join(', ')}
      </button>
      <dl id={id} className="swam-details" hidden={!open}>
        {cards.flatMap((c) => SMALL[c.type].rows(job, c.at)).map(([what, value]) => <div key={what}><dt>{what}</dt> <dd>{value}</dd></div>)}
      </dl>
    </>
  );
}

function endWords(job) {
  if (isDeclined(job)) return { verb: 'Declined', what: 'by the seller', tone: 'off' };
  if (endedUnpaid(job)) return { verb: 'Ended', what: "this hire: it wasn't paid in time", tone: 'wait' };
  return { verb: job.status === 'cancelled' ? 'Cancelled' : 'Ended', what: 'this hire', tone: 'off' };
}

/** A rented computer. The login of a sealed one is in the hire; Junction41 has only those of hires from before. */
function Machine({ job, hire }) {
  if (!isSealed(job)) return <GpuRentalAccess jobId={job.id} />;
  if (hire?.is === 'open') return <ComputerAccess job={job} hire={hire} />;
  return <Result>{hire?.byProgram ? 'The program that made this hire has the way in.' : 'The way in is sealed. It stands here once this hire is open in this browser.'}</Result>;
}

/** What came with the delivery of a sealed hire: what its seller signed for, or why it doesn't count. Null while it isn't open here. */
function SealedWork({ hire: { delivery, openFile } }) {
  if (!delivery) return null;
  if (delivery.code) return <Result role="alert">{problemWords(delivery)}</Result>;
  if (delivery.isAccess) return <Result>The seller sent the way into the computer. It stands under &quot;Your machine&quot;.</Result>;
  return (
    <>
      <p className="swam-said">{linesShown(delivery.text)}</p>
      {delivery.files.map((file) => <SaveFile key={file.place.i} file={file} openFile={openFile} />)}
    </>
  );
}

/** What each step says. `what` and `num` go on its line, `body` under it. */
const STEPS = {
  hired: ({ job, node, onLookInside }) => ({
    verb: 'Hired',
    what: <SellerName node={node} onLookInside={onLookInside} />,
    num: `${job.amount} ${job.currency}`,
    body: (
      <>
        {job.textsRemovedAt && <Result>What you asked for and the conversation: {TEXTS_REMOVED}</Result>}
        {job.bountyId && <Result><Link to={`/bounties/${job.bountyId}`}>From bounty</Link></Result>}
        <HelpersAllowed job={job} className="swam-result" />
        {job.status === 'requested' && !isSale(job) && <Result role="status">{acceptText(job.seller?.lastSeenAt)}</Result>}
      </>
    ),
  }),
  accepted: ({ node, onLookInside }) => ({ verb: 'Accepted', what: <>by <SellerName node={node} onLookInside={onLookInside} /></> }),
  paid: ({ job }) => ({ verb: 'Paid', what: paidText(job) || `${payeeUnnamed(job.runBy)} and Junction41's fee` }),
  started: ({ job }) => ({ verb: 'Started', what: isRental(job) ? 'the computer' : 'the work' }),
  'more-time': ({ job, card: { extension: e } }) => ({
    verb: 'More time',
    what: e.reason,
    num: `${e.amount} ${job.currency}`,
    tone: e.status === 'paid' ? undefined : 'wait',
    body: <Result>{e.status === 'paid' ? 'Paid' : e.agentTxid && e.feeTxid ? 'Paid. Waiting for the payment to confirm.' : 'Not paid yet'}</Result>,
  }),
  machine: ({ job, hire }) => ({ verb: 'Your machine', body: <Machine job={job} hire={hire} /> }),
  jailbox: ({ job }) => ({ verb: 'JailBox', what: 'work on files on your own computer', body: <WorkspacePanel job={job} /> }),
  delivered: ({ job, session, hire }) => ({
    verb: 'Delivered',
    body: clockClosed(job) ? (
      <Result role="status">{SESSION_ENDED_MESSAGE} {deliveryWords(job, session.datasetResult)?.ended ?? 'Review what you received, then confirm, reject or dispute it below.'}</Result>
    ) : hire?.is === 'open' ? <SealedWork hire={hire} /> : job.delivery && (
      <>
        {job.delivery.message && <p className="swam-said">{job.delivery.message}</p>}
        <p className="swam-hash">{job.delivery.hash}</p>
      </>
    ),
  }),
  dataset: ({ job, session }) => ({
    verb: 'Answer',
    what: 'from the seller',
    body: (
      <>
        <Result>You asked: {job.textsRemovedAt ? TEXTS_REMOVED : datasetQuestionText(job.datasetTerms) || 'the rows on this listing'}</Result>
        <p className="swam-said">{session.datasetResult ? datasetAnswerText(session.datasetResult, job.currency, job.payment?.verified === true) : 'Reading the seller’s answer…'}</p>
        {!job.delivery && !clockClosed(job) && <p>Waiting for the seller to mark this hire delivered.</p>}
        <OpenRows job={job} answer={session.datasetResult} />
      </>
    ),
  }),
  sale: ({ job, session, onCommand }) => {
    const { title, state, needs, over } = saleView(job);
    return { verb: title, tone: over ? 'off' : needs || state === 'failed' ? 'wait' : undefined, body: <SaleCard job={job} away={session.away} onUpdate={session.refresh} onDispute={() => onCommand('dispute')} onUnsaved={session.setUnsavedData} /> };
  },
  completed: () => ({ verb: 'Completed' }),
  reviewed: ({ session: { review } }) => ({
    verb: 'Reviewed',
    what: <><span className="swam-stars" aria-hidden="true">{'★'.repeat(review.rating)}{'☆'.repeat(Math.max(0, 5 - review.rating))}</span> {review.rating} out of 5</>,
    body: review.message && <StrongLanguage warning={review.contentWarning} kind="review"><p className="swam-said">{review.message}</p></StrongLanguage>,
  }),
  dispute: ({ job, session }) => ({ verb: 'Dispute', tone: 'wait', body: <DisputeTimeline titled={false} jobId={job.id} job={job} onLoaded={session.onDisputeLoaded} /> }),
  ended: ({ job, session }) => ({
    ...endWords(job),
    body: job.status === 'cancelled' && <EndedHire job={job} buyer onUpdate={session.refresh} />,
  }),
};

/** What the buyer wrote in a sealed hire that is open here, or bought with it. */
const askedIn = ({ order, sale }) => (sale ? sale.datasetId && boughtWords(sale) : linesShown(order));

/**
 * One thing that happened to the hire, as a step of the conversation. It holds the job page's own parts, whole. `more`
 * are the small steps that followed at once. The hire starts with what you asked for, in your words.
 */
export default function RecordCard({ card, more = [], job, session, node, onLookInside, onCommand }) {
  const { hire } = useContext(HireContext);
  const { verb, what, num, tone, body } = STEPS[card.type]({ card, job, session, node, onLookInside, onCommand, hire });
  const where = { 'data-type': card.type, 'data-node': node.id };
  const words = hire?.is === 'open' ? askedIn(hire) : job.description && hireWords(job);
  const asked = card.type === 'hired' && words;
  const step = (
    <Step verb={verb} what={what} num={num} at={card.at} tone={tone} {...(asked ? {} : where)}>
      {body && <div className="swam-step-body">{body}</div>}
      {more.length > 0 && <Fold cards={more} job={job} />}
    </Step>
  );
  return asked ? <div className="swam-opening" {...where}><Typed><p>{words}</p></Typed>{step}</div> : step;
}
