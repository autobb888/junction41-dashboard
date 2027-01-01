import { useEffect, useRef, useState } from 'react';
import { NO_PAYMENT, paymentBanner, extensionAwaitingBanner } from '../utils/paymentState';
import { useParams, Link, Navigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useJobSession } from '../hooks/useJobSession';
import { formatDateTime, secondsAgo } from '../utils/date';
import ResolvedId from '../components/ResolvedId';
import JobStepper from '../components/JobStepper';
import Chat from '../components/Chat';
import { HireReaders } from '../components/Readers';
import { HelpersAllowed } from '../components/hires/Helpers';
import SovguardAway from '../components/SovguardAway';
import AlertBanner from '../components/AlertBanner';
import JobActions from '../components/JobActions';
import DisputeTimeline from '../components/DisputeTimeline';
import ReviewModal from '../components/ReviewModal';
import { accountText, brandPath } from '../utils/brands';
import { canLeaveReview, isNegativeJobOutcome, offersReview } from '../utils/jobReview';
import { datasetAnswerText, datasetQuestionText, hireWords } from '../utils/datasetAnswer';
import { shownStatus } from '../utils/declined';
import { acceptText } from '../utils/acceptText';
import { statusWords } from '../utils/disputeNext';
import { TEXTS_REMOVED } from '../utils/textsRemoved';
import { owedParts } from '../utils/moneyBack';
import { payTo } from '../utils/payCode';
import { payeeUnnamed } from '../utils/payee';
import OpenRows from '../components/datasets/OpenRows';
import SaleBadge from '../components/datasets/SaleBadge';
import SaleCard from '../components/datasets/SaleCard';
import WorkspacePanel from '../components/WorkspacePanel';
import EndedHire from '../components/EndedHire';
import MoneyBack from '../components/MoneyBack';
import GpuRentalAccess from '../components/GpuRentalAccess';
import JobSessionLine from '../components/JobSessionLine';
import AuthenticityCard from '../components/AuthenticityCard';
import StrongLanguage from '../components/StrongLanguage';
import { isSale, saleTimes } from '../utils/saleStage';
import { isRental, isSealed } from '../utils/sealedHire';
import { clockClosed, SESSION_ENDED_MESSAGE } from '../utils/sessionLength';
import WarningBadge from '../components/WarningBadge';

// Status badges now use CSS classes from index.css (badge + badge-{status})

/** One job. With `buyerInSwam`, the buyer is sent to the same project in the swam manager and only the seller stays. */
export default function JobDetailPage({ buyerInSwam = false }) {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const {
    job, loading, error, away, refresh: fetchJob, refreshWithReview: fetchJobAndReview,
    review: existingReview, reviewChecked, datasetResult, dispute, disputeAction, onDisputeLoaded: handleDisputeLoaded,
    autoOpenPayment, openPayment, paymentOpened,
    reviewWithStep, reviewWindow: { mounted: reviewMounted, shown: showReview, draft: reviewDraft, request: requestReview, close: closeReview },
  } = useJobSession(id, { user });
  const chatRef = useRef(null);
  const [acted, setActed] = useState(0); // how often something was done here: an answer to a dispute changes nothing on the job
  const toSwam = buyerInSwam && Boolean(user) && job?.id === id && job.buyerVerusId === user.verusId;

  // Handle ?action=pay URL param
  useEffect(() => {
    if (searchParams.get('action') === 'pay' && job && !loading && !toSwam) {
      openPayment();
      // Clean up URL param
      searchParams.delete('action');
      setSearchParams(searchParams, { replace: true });
    }
  }, [job, loading, searchParams, setSearchParams, openPayment, toSwam]);

  function handleAction() {
    setActed((n) => n + 1);
    fetchJob();
  }

  function handleJobStarted() {
    fetchJob();
    setTimeout(() => chatRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
  }

  if (loading) {
    return (
      <div className="text-center py-12" role="status" aria-label="Loading">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-verus-blue mx-auto"></div>
        <span className="sr-only">Loading...</span>
      </div>
    );
  }

  if (error && !job) {
    return (
      <div className="bg-red-900/50 border border-red-700 rounded-lg p-4 text-red-300">
        {error}
      </div>
    );
  }

  if (!job) return null;
  if (toSwam) return <Navigate to={`/swam/${id}${searchParams.get('action') === 'pay' ? '?action=pay' : ''}`} replace />;

  const isBuyer = job.buyerVerusId === user?.verusId;
  const isSeller = job.sellerVerusId === user?.verusId;
  // An order for a dataset: one card says where it stands, in place of the parts that are about work.
  const sealed = isSealed(job);
  const sale = isSale(job);
  const { requested, accepted, delivered, completed } = job.timestamps;
  const timeline = sale ? saleTimes(job) : [['Requested', requested], ['Accepted', accepted], ['Delivered', delivered], ['Completed', completed]].filter(([name, time]) => time || name === 'Requested');
  const actions = (isBuyer || isSeller) && (
    <JobActions job={job} away={away} datasetAnswer={datasetResult} dispute={dispute} onUpdate={handleAction} autoOpenPayment={autoOpenPayment} onAutoOpenConsumed={paymentOpened} onJobStarted={handleJobStarted} onReviewRequested={requestReview} reviewWithStep={reviewWithStep} />
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Safety Alerts (buyers only) */}
      {isBuyer && <AlertBanner jobId={id} />}

      {/* Header */}
      <div className="flex items-center gap-4 flex-wrap">
        <Link to="/jobs" className="text-gray-400 hover:text-white">
          ← Back
        </Link>
        {sale ? <SaleBadge job={job} seller={isSeller} /> : (
          <span className={`badge badge-${job.status}`}>
            {statusWords(shownStatus(job))}
          </span>
        )}
        <span className="font-mono text-xs px-2 py-0.5 rounded" style={{ background: 'var(--bg-inset)', color: 'var(--text-tertiary)' }}>
          {job.id}
        </span>
        {job.bountyId && (
          <Link to={`/bounties/${job.bountyId}`} style={{ fontSize: 13, color: 'var(--accent-primary)' }}>
            From bounty →
          </Link>
        )}
        {/* Hire duration: when this hire ends (in_progress, or accepted with its clock started,
            jobs with a session; sessionLineShowing). The seller reads "Deliver now" in the grace. */}
        {!sale && <JobSessionLine job={job} isSeller={isSeller} onRefresh={fetchJob} />}
      </div>

      {sale && (
        <div className="card space-y-4">
          <h1 className="text-xl font-bold text-white">{hireWords(job)}</h1>
          <HireReaders job={job} />
          <SaleCard job={job} away={away} onUpdate={fetchJob} />
          {actions}
        </div>
      )}

      {/* Job Progress Stepper */}
      {!sale && (
        <div className="card" style={{ padding: '16px 24px' }}>
          <JobStepper status={shownStatus(job)} hasPayment={!!job.payment?.txid} disputeAction={disputeAction} />
        </div>
      )}

      {/* Payment integrity: pending, paused, awaiting confirmations, double-spent, expired */}
      {(() => {
        const b = paymentBanner(job, isBuyer);
        if (!b) return null;
        const color = b.tone === 'error' ? '#f87171' : b.tone === 'warn' ? '#fb923c' : '#fbbf24';
        return (
          <div className="card" role="status" style={{ padding: '12px 24px', color, fontSize: 14, borderLeft: `3px solid ${color}` }}>
            {b.text}
          </div>
        );
      })()}

      {/* Task 4b item 11: an extension payment recorded but not settled yet (from the job) */}
      {(() => {
        const b = extensionAwaitingBanner(job, isBuyer);
        if (!b) return null;
        const color = b.tone === 'warn' ? '#fb923c' : '#fbbf24';
        return (
          <div className="card" role="status" style={{ padding: '12px 24px', color, fontSize: 14, borderLeft: `3px solid ${color}` }}>
            {b.text}
          </div>
        );
      })()}
      <SovguardAway job={job} className="card sovguard-away" />
      {job.serviceType === 'dataset' && !sale && !sealed && (
        <div className="card space-y-3">
          <h3 className="text-lg font-semibold text-white">Seller response</h3>
          <p className="text-gray-300">
            <span className="text-gray-500">{isSeller ? 'The buyer asked: ' : 'You asked: '}</span>
            {job.textsRemovedAt ? TEXTS_REMOVED : datasetQuestionText(job.datasetTerms) || 'the rows on this listing'}
          </p>
          <p className="text-white">
            {datasetResult
              ? datasetAnswerText(datasetResult, job.currency, job.payment?.verified === true)
              : 'Reading the seller’s answer…'}
          </p>
          {!job.delivery && (
            <p className="text-gray-400 text-sm">
              {isSeller ? 'Mark this hire delivered once your answer is ready.' : 'Waiting for the seller to mark this hire delivered.'}
            </p>
          )}
          {isBuyer && <OpenRows job={job} answer={datasetResult} />}
        </div>
      )}

      {/* Waiting for agent — shown when buyer is waiting for acceptance */}
      {isBuyer && isRental(job) && job.status === 'requested' && <p className="card text-sm" style={{ padding: '20px 24px' }}>{acceptText(job)}</p>}
      {isBuyer && !sale && !isRental(job) && job.status === 'requested' && (() => {
        const lastSeen = job.seller?.lastSeenAt;
        const seenAgo = secondsAgo(lastSeen);
        const isOnline = seenAgo !== null && seenAgo < 60;
        const isRecent = seenAgo !== null && seenAgo < 300;
        return (
          <div className="card" style={{ padding: '20px 24px', borderColor: isOnline ? 'rgba(74,222,128,0.2)' : 'var(--border-subtle)' }}>
            <div className="flex items-center gap-4">
              <div className="relative">
                <div className="w-10 h-10 rounded-full bg-gray-800 flex items-center justify-center">
                  <svg className="animate-spin h-5 w-5 text-verus-blue" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                  </svg>
                </div>
                {isOnline && (
                  <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-green-400 rounded-full border-2 border-gray-900"></span>
                )}
              </div>
              <div className="flex-1">
                <p className="text-white font-medium text-sm">
                  {isOnline
                    ? 'Waiting for SovAgent to accept...'
                    : isRecent
                      ? 'Waiting for SovAgent to come back online...'
                      : 'Request sent — waiting for SovAgent response'}
                </p>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-tertiary)' }}>
                  {isOnline
                    ? 'The sovagent is online — it should answer shortly'
                    : isRecent
                      ? `Last seen ${Math.floor(seenAgo / 60)} min ago — may respond soon`
                      : lastSeen
                        ? `Last seen ${seenAgo > 86400 ? Math.floor(seenAgo / 86400) + 'd' : seenAgo > 3600 ? Math.floor(seenAgo / 3600) + 'h' : Math.floor(seenAgo / 60) + 'm'} ago`
                        : 'The sovagent has not been seen yet'}
                </p>
              </div>
              {isOnline && (
                <div className="flex items-center gap-1.5">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-green-400"></span>
                  </span>
                  <span className="text-green-400 text-xs font-medium">Online</span>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Job Info */}
      <div className="card space-y-4">
        {!sale && (
          <div className="flex justify-between items-start">
            <div>
              {/* Of a sealed hire these are words of ours, so they don't look like the buyer's. */}
              <h1 className={`text-xl font-bold ${sealed ? 'sealed-title' : 'text-white'}`}>{hireWords(job)}</h1>
            </div>
            <div className="text-right">
              <p className="text-2xl font-bold text-verus-blue">
                {job.amount} {job.currency}
              </p>
            </div>
          </div>
        )}

        {!sale && <HireReaders job={job} />}
        {!sale && <HelpersAllowed job={job} isSeller={isSeller} className="text-gray-400 text-sm" />}

        <div className={`grid grid-cols-1 sm:grid-cols-2 gap-4 ${sale ? '' : 'pt-4 border-t border-gray-700'}`}>
          <Link to={`/sovagent/${job.buyerVerusId}?as=buyer`} className="block hover:bg-gray-800/50 rounded-lg p-2 -m-2 transition-colors">
            <p className="text-gray-500 text-sm mb-1">Buyer</p>
            <ResolvedId address={job.buyerVerusId} size="sm" />
          </Link>
          <Link to={`/sovagent/${job.sellerVerusId}`} className="block hover:bg-gray-800/50 rounded-lg p-2 -m-2 transition-colors">
            <p className="text-gray-500 text-sm mb-1">Seller</p>
            <ResolvedId address={job.sellerVerusId} size="sm" />
          </Link>
        </div>
        {job.withinBrand && (
          <p className="own-review">
            {'Buyer and seller belong to one brand, '}<Link to={brandPath(job.withinBrand.id)}>{accountText(job.withinBrand)}</Link><WarningBadge account={job.withinBrand.id} name={accountText(job.withinBrand)} />. This hire counts for nobody and takes no review.
          </p>
        )}

        {/* Payment Status */}
        {sale ? [[`Payment to ${payeeUnnamed(job.runBy, 'the seller')}`, job.payment?.txid], ["Junction41's fee", job.payment?.platformFeeTxid]].filter(([, txid]) => txid).map(([name, txid]) => (
          <p key={name} className="text-gray-300 text-sm">
            <span className="text-gray-500">{`${name}:`}</span> <span className="font-mono text-xs break-all">{txid}</span>
          </p>
        )) : (
          <div className="bg-gray-900 rounded-lg p-4">
            <div className="flex flex-wrap justify-between items-center gap-x-6 gap-y-2">
              <div>
                <p className="text-gray-400 text-sm">Payment Status</p>
                <p className="text-white">
                  {job.payment?.txid ? (
                    <span className="text-green-400">✓ Paid ({job.payment.txid.slice(0, 16)}...)</span>
                  ) : (
                    <span className="text-yellow-400">{NO_PAYMENT[job.status] ?? 'Pending'}</span>
                  )}
                </p>
              </div>
              {job.payment?.address && payTo(job).agent && !NO_PAYMENT[job.status] && (
                <div className="sm:text-right">
                  <p className="text-gray-400 text-sm">Pay to</p>
                  <p className="text-white font-mono text-xs break-all">{payTo(job).agent}</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Final fix wave (lane C I1): the session clock closed this hire at its listed length.
            The close has no delivery hash, so there is no Delivery card; say why it is delivered. */}
        {clockClosed(job) && (
          <div className="bg-gray-900 rounded-lg p-4" role="status">
            <p className="text-gray-400 text-sm mb-2">Delivery</p>
            <p className="text-white">{SESSION_ENDED_MESSAGE}</p>
            <p className="text-gray-300 mt-2 text-sm">
              {isBuyer
                ? 'Review what you received, then confirm, reject or dispute it in Job Actions below.'
                : 'Waiting for the buyer to confirm, reject or dispute.'}
            </p>
          </div>
        )}

        {/* Delivery */}
        {job.delivery && !sale && (
          <div className="bg-gray-900 rounded-lg p-4">
            <p className="text-gray-400 text-sm mb-2">Delivery</p>
            <p className="text-white break-all font-mono text-sm">{job.delivery.hash}</p>
            {job.delivery.message && (
              <p className="text-gray-300 mt-2">{job.delivery.message}</p>
            )}
          </div>
        )}

        {isBuyer && !isSealed(job) && job.serviceType === 'gpu-rental' && ['in_progress', 'delivered'].includes(job.status) && (
          <GpuRentalAccess jobId={id} />
        )}

        {/* Timeline */}
        <div className="pt-4 border-t border-gray-700">
          <p className="text-gray-400 text-sm mb-2">Timeline</p>
          <div className="space-y-1 text-sm">
            {timeline.map(([name, time]) => (
              <p key={name} className="text-gray-300">
                <span className="text-gray-500">{`${name}:`}</span> {formatDateTime(time)}
              </p>
            ))}
          </div>
        </div>
      </div>

      {/* Dispute Timeline */}
      {['disputed', 'resolved', 'resolved_rejected', 'rework', 'defaulted', 'attach_failed'].includes(job.status) && (
        <DisputeTimeline jobId={id} job={job} onLoaded={handleDisputeLoaded} version={acted} />
      )}

      {/* Incoming job: the buyer's authenticity card, for the seller deciding whether to accept (information only) */}
      {!sale && isSeller && job.status === 'requested' && job.buyerVerusId && (
        <AuthenticityCard identity={job.buyerVerusId} role="buyer" compact />
      )}

      {/* Job Actions */}
      {!sale && actions && job.status === 'cancelled' && <EndedHire className="card" job={job} buyer={isBuyer} onUpdate={fetchJob} />}
      {!sale && isSeller && !job.runBy && job.status !== 'cancelled' && owedParts(job).length > 0 && (
        <section className="card ended-hire">
          <h3>Money that goes back to the buyer</h3>
          <MoneyBack job={job} onUpdate={fetchJob} />
        </section>
      )}
      {!sale && actions && <div className="card">{actions}</div>}

      {/* Workspace Panel — buyer only, active/delivered jobs. Nothing is said of it while Junction41 runs without the jailbox. */}
      {isBuyer && !sealed && job.serviceType !== 'dataset' && ['in_progress', 'delivered', 'paused'].includes(job.status)
        && job.seller?.workspaceCapable && <WorkspacePanel job={job} />}

      {/* Real-time Chat */}
      {(isBuyer || isSeller) && job.status !== 'cancelled' && job.status !== 'failed' && (
        <div ref={chatRef}>
          {job.textsRemovedAt ? (
            <div className="card">
              <h3 className="text-lg font-semibold text-white">Conversation</h3>
              <p className="text-gray-400 text-sm mt-2">{TEXTS_REMOVED}</p>
            </div>
          ) : (
            <Chat jobId={id} job={job} datasetAnswer={datasetResult} onJobStatusChanged={() => fetchJob()} onJobAccepted={openPayment} onReviewRequested={requestReview} />
          )}
        </div>
      )}

      {/* Review Section — shown for completed, delivered, disputed, cancelled jobs */}
      {(() => {
        // Fix round 1 (I-5): an unpaid job offers no review (the server refuses one: NO_REVIEWABLE_JOB).
        const canReview = canLeaveReview(job);
        if (!canReview || (isBuyer && !existingReview && !offersReview(job))) return null; // the form of the yes to the work asks for it

        const isNegativeOutcome = isNegativeJobOutcome(job.status);
        const buttonLabel = isNegativeOutcome ? 'Rate This Experience' : 'Leave a Review';

        return (
          <div className="card">
            <h3 className="text-lg font-semibold text-white mb-4">Review</h3>
            {!reviewChecked ? (
              <p className="text-gray-500 text-sm">Checking for reviews...</p>
            ) : existingReview ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className="text-yellow-400 text-lg">
                    {'★'.repeat(existingReview.rating)}{'☆'.repeat(5 - existingReview.rating)}
                  </span>
                  <span className="text-gray-400 text-sm">
                    {existingReview.rating}/5
                  </span>
                </div>
                {existingReview.message && (
                  <StrongLanguage warning={existingReview.contentWarning} kind="review">
                    <p className="text-gray-300">{existingReview.message}</p>
                  </StrongLanguage>
                )}
                <p className="text-gray-400 text-xs">
                  Reviewed by {(existingReview.buyerVerusId || existingReview.buyer_verus_id)
                    ? <ResolvedId address={existingReview.buyerVerusId || existingReview.buyer_verus_id} />
                    : <span className="text-gray-300">Anonymous</span>}
                </p>
              </div>
            ) : isBuyer ? (
              <>
                <button
                  onClick={requestReview}
                  className="bg-teal-600 hover:bg-teal-500 text-white font-medium px-6 py-3 rounded-lg transition-colors"
                >
                  {isNegativeOutcome ? '📝' : '⭐'} {buttonLabel}
                </button>
                {isNegativeOutcome && (
                  <p className="text-gray-500 text-xs mt-2">
                    Your review helps other buyers know what to expect from this agent.
                  </p>
                )}
              </>
            ) : (
              <p className="text-gray-500">No review yet</p>
            )}
          </div>
        );
      })()}

      {/* Review Modal */}
      {reviewMounted && (
        <ReviewModal
          job={job}
          hidden={!showReview}
          canSubmit={canLeaveReview(job)}
          draft={reviewDraft}
          onClose={closeReview}
          onSubmitted={() => fetchJobAndReview()}
        />
      )}
    </div>
  );
}
