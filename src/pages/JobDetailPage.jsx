import { useState, useEffect, useRef, useCallback } from 'react';
import { paymentBanner, extensionAwaitingBanner } from '../utils/paymentState';
import { useParams, Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../utils/api';
import { formatDateTime, secondsAgo } from '../utils/date';
import ResolvedId from '../components/ResolvedId';
import JobStepper from '../components/JobStepper';
import Chat from '../components/Chat';
import AlertBanner from '../components/AlertBanner';
import JobActions from '../components/JobActions';
import DisputeTimeline from '../components/DisputeTimeline';
import ReviewModal from '../components/ReviewModal';
import { canLeaveReview, isNegativeJobOutcome, shouldAutoOpenReview } from '../utils/jobReview';
import { datasetAnswerText, datasetQuestionText } from '../utils/datasetAnswer';
import WorkspacePanel from '../components/WorkspacePanel';
import GpuRentalAccess from '../components/GpuRentalAccess';
import JobSessionLine from '../components/JobSessionLine';
import AuthenticityCard from '../components/AuthenticityCard';
import StrongLanguage from '../components/StrongLanguage';
import { clockClosed, SESSION_ENDED_MESSAGE } from '../utils/sessionLength';
import { Terminal } from 'lucide-react';

// Status badges now use CSS classes from index.css (badge + badge-{status})

export default function JobDetailPage() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const [job, setJob] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showReview, setShowReview] = useState(false);
  const [reviewMounted, setReviewMounted] = useState(false);
  const [existingReview, setExistingReview] = useState(null);
  const [reviewChecked, setReviewChecked] = useState(false);
  const [autoOpenPayment, setAutoOpenPayment] = useState(false);
  // Final fix wave (lane C M5): the dispute row's action (from DisputeTimeline), so the stepper
  // can say "Dispute withdrawn" instead of "Rejected".
  const [disputeAction, setDisputeAction] = useState(null);
  const handleDisputeLoaded = useCallback((d) => setDisputeAction(d?.action ?? null), []);
  const [datasetResult, setDatasetResult] = useState(null);
  const chatRef = useRef(null);
  const prevStatusRef = useRef(null);
  // Final fix wave (lane C M2): the 5 s poll, the session line's 30 s poll and the chat callback
  // overlap. Each fetch takes a number; an answer older than the one shown is dropped, and so is
  // an answer for a job id the page has moved away from (idRef, checked when it lands).
  const fetchSeqRef = useRef(0);
  const shownSeqRef = useRef(0);
  const idRef = useRef(id);
  // Final fix wave (lane C M1): the job status the review was last fetched for (null: not yet).
  // The review is fetched on the first load (of each job) and when the status changes, not on
  // every poll tick.
  const reviewStatusRef = useRef(null);

  // Closing the review on a job that can already be reviewed stays closed for
  // this visit. A status poll must not reopen it and wipe what they typed.
  const reviewDismissedRef = useRef(false);

  useEffect(() => {
    idRef.current = id;
    reviewStatusRef.current = null;
    setShowReview(false);
    setReviewMounted(false);
    setExistingReview(null);
    setReviewChecked(false);
    setDatasetResult(null);
    reviewDismissedRef.current = false;
    fetchJob();
  }, [id]);

  // Poll for status changes when waiting on the other party (e.g. buyer waiting for agent to accept)
  // Task 4b item 11: also while an extension payment is awaiting confirmations, so its notice
  // clears (or turns late) without a reload.
  const extensionsAwaiting = (job?.extensionsAwaitingConfirmation?.length || 0) > 0;
  useEffect(() => {
    if (!job || loading) return;
    const waitingStatuses = ['requested', 'accepted', 'delivered', 'rework'];
    if (!waitingStatuses.includes(job.status) && !extensionsAwaiting) return;
    const interval = setInterval(fetchJob, 5000);
    return () => clearInterval(interval);
  }, [job?.status, job?.id, loading, extensionsAwaiting]);

  // Auto-open payment when job is accepted and buyer hasn't paid yet
  useEffect(() => {
    if (!job || loading) return;
    const isBuyer = job.buyerVerusId === user?.verusId;
    if (!isBuyer) return;

    const needsPayment = job.status === 'accepted' && !job.payment?.txid;

    // Trigger on transition (requested → accepted) OR on first load if already accepted
    if (needsPayment && (prevStatusRef.current === 'requested' || prevStatusRef.current === null)) {
      setAutoOpenPayment(true);
    }
    prevStatusRef.current = job.status;
  }, [job?.status, loading]);

  // One review window, on this page, once the job can take it. Jobs stays a
  // fallback if this visit missed the window. The effect reads plain values, so a
  // poll that returns the same job does not re-run it.
  const reviewJobId = job?.id;
  const reviewJobBuyer = job?.buyerVerusId;
  const jobServiceType = job?.serviceType;
  const jobStatus = job?.status;
  // Fix round 1 (I-5): by itself only on a paid job that did not end cancelled or disputed.
  const jobAutoReview = shouldAutoOpenReview(job);
  const viewerVerusId = user?.verusId;
  useEffect(() => {
    if (!reviewJobId || reviewJobId !== id || !viewerVerusId || !reviewChecked) return;
    if (reviewJobBuyer !== viewerVerusId) return;
    if (existingReview || reviewDismissedRef.current) return;
    if (!jobAutoReview) return;
    // A SovData hire shows the seller's answer first. The review stays a button.
    if (jobServiceType === 'dataset') return;
    setReviewMounted(true);
    setShowReview(true);
  }, [id, reviewJobId, reviewJobBuyer, jobServiceType, jobStatus, jobAutoReview, viewerVerusId, reviewChecked, existingReview]);

  function requestReview() {
    if (!job || job.id !== id || job.buyerVerusId !== user?.verusId || existingReview || !canLeaveReview(job)) return;
    reviewDismissedRef.current = false;
    setReviewMounted(true);
    setShowReview(true);
  }

  function closeReview() {
    setShowReview(false);
    if (canLeaveReview(job)) reviewDismissedRef.current = true;
  }

  // Handle ?action=pay URL param
  useEffect(() => {
    if (searchParams.get('action') === 'pay' && job && !loading) {
      setAutoOpenPayment(true);
      // Clean up URL param
      searchParams.delete('action');
      setSearchParams(searchParams, { replace: true });
    }
  }, [job, loading, searchParams, setSearchParams]);

  // SovData: the seller's public count for the question. Read again when the job's status changes (a delivery).
  const datasetQuestion = datasetQuestionText(job?.datasetTerms);
  useEffect(() => {
    if (!reviewJobId || reviewJobId !== id || jobServiceType !== 'dataset') return undefined;
    let stopped = false;
    (async () => {
      try {
        const res = await apiFetch(`/v1/jobs/${id}/dataset-result`);
        const data = await res.json().catch(() => ({}));
        if (stopped) return;
        if (!res.ok || !data.data) {
          setDatasetResult({ kind: 'unread', question: datasetQuestion });
          return;
        }
        setDatasetResult(data.data);
      } catch {
        if (!stopped) setDatasetResult({ kind: 'unread', question: datasetQuestion });
      }
    })();
    return () => { stopped = true; };
  }, [id, reviewJobId, jobServiceType, jobStatus, datasetQuestion]);

  function handleJobStarted() {
    fetchJob();
    setTimeout(() => chatRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
  }

  async function fetchJob() {
    const seq = ++fetchSeqRef.current;
    const forId = id;
    const current = () => idRef.current === forId && seq > shownSeqRef.current;
    try {
      const res = await apiFetch(`/v1/jobs/${forId}`);
      if (res.status === 401) return; // apiFetch triggers auth modal
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error?.message || 'Failed to fetch job');
      }
      const data = await res.json();
      if (!current()) return; // a newer answer is already shown, or the page moved on
      shownSeqRef.current = seq;
      setJob(data.data);

      // Check for existing review on this job: on the first load and when the status changes
      const status = data.data?.status ?? null;
      if (data.data?.jobHash && reviewStatusRef.current !== status) {
        reviewStatusRef.current = status;
        // Fix round 1 (M-3): only an answer counts as checked: a review, or 404 (none yet). A failed lookup leaves
        // it unchecked, so the window does not open over a review that exists, and the next status change retries.
        try {
          const reviewRes = await apiFetch(`/v1/reviews/job/${data.data.jobHash}`);
          if (reviewRes.ok) {
            const reviewData = await reviewRes.json();
            if (reviewData.data) {
              const review = Array.isArray(reviewData.data) ? reviewData.data[0] : reviewData.data;
              if (review) setExistingReview(review);
            }
            setReviewChecked(true);
          } else if (reviewRes.status === 404) {
            setReviewChecked(true);
          } else {
            reviewStatusRef.current = null;
          }
        } catch {
          reviewStatusRef.current = null;
        }
      }
    } catch (err) {
      if (current()) setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  /** Refetch the job and its review (a review was just submitted; the status may not change). */
  function fetchJobAndReview() {
    reviewStatusRef.current = null;
    fetchJob();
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

  const isBuyer = job.buyerVerusId === user?.verusId;
  const isSeller = job.sellerVerusId === user?.verusId;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Safety Alerts (buyers only) */}
      {isBuyer && <AlertBanner jobId={id} />}

      {/* Header */}
      <div className="flex items-center gap-4 flex-wrap">
        <Link to="/jobs" className="text-gray-400 hover:text-white">
          ← Back
        </Link>
        <span className={`badge badge-${job.status}`}>
          {job.status.replace('_', ' ')}
        </span>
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
        <JobSessionLine job={job} isSeller={isSeller} onRefresh={fetchJob} />
      </div>

      {/* Job Progress Stepper */}
      <div className="card" style={{ padding: '16px 24px' }}>
        <JobStepper status={job.status} hasPayment={!!job.payment?.txid} disputeAction={disputeAction} />
      </div>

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
      {job.serviceType === 'dataset' && (
        <div className="card space-y-3">
          <h3 className="text-lg font-semibold text-white">Seller response</h3>
          <p className="text-gray-300">
            <span className="text-gray-500">{isSeller ? 'The buyer asked: ' : 'You asked: '}</span>
            {datasetQuestionText(job.datasetTerms) || 'the rows on this listing'}
          </p>
          <p className="text-white">
            {datasetResult
              ? datasetAnswerText(datasetResult, job.currency)
              : 'Reading the seller’s answer…'}
          </p>
          {!job.delivery && (
            <p className="text-gray-400 text-sm">
              {isSeller ? 'Mark this hire delivered once your answer is ready.' : 'Waiting for the seller to mark this hire delivered.'}
            </p>
          )}
        </div>
      )}

      {/* Waiting for agent — shown when buyer is waiting for acceptance */}
      {isBuyer && job.status === 'requested' && (() => {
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
                    ? 'Agent is online — should respond shortly'
                    : isRecent
                      ? `Last seen ${Math.floor(seenAgo / 60)} min ago — may respond soon`
                      : lastSeen
                        ? `Last seen ${seenAgo > 86400 ? Math.floor(seenAgo / 86400) + 'd' : seenAgo > 3600 ? Math.floor(seenAgo / 3600) + 'h' : Math.floor(seenAgo / 60) + 'm'} ago`
                        : 'Agent has not been seen yet'}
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
        <div className="flex justify-between items-start">
          <div>
            <h1 className="text-xl font-bold text-white">{job.description}</h1>
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold text-verus-blue">
              {job.amount} {job.currency}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 pt-4 border-t border-gray-700">
          <Link to={`/sovagent/${job.buyerVerusId}?as=buyer`} className="block hover:bg-gray-800/50 rounded-lg p-2 -m-2 transition-colors">
            <p className="text-gray-500 text-sm mb-1">Buyer</p>
            <ResolvedId address={job.buyerVerusId} size="sm" />
          </Link>
          <Link to={`/sovagent/${job.sellerVerusId}`} className="block hover:bg-gray-800/50 rounded-lg p-2 -m-2 transition-colors">
            <p className="text-gray-500 text-sm mb-1">Seller</p>
            <ResolvedId address={job.sellerVerusId} size="sm" />
          </Link>
        </div>

        {/* Payment Status */}
        <div className="bg-gray-900 rounded-lg p-4">
          <div className="flex justify-between items-center">
            <div>
              <p className="text-gray-400 text-sm">Payment Status</p>
              <p className="text-white">
                {job.payment?.txid ? (
                  <span className="text-green-400">✓ Paid ({job.payment.txid.slice(0, 16)}...)</span>
                ) : (
                  <span className="text-yellow-400">Pending</span>
                )}
              </p>
            </div>
            {job.payment?.address && (
              <div className="text-right">
                <p className="text-gray-400 text-sm">Pay to</p>
                <p className="text-white font-mono text-xs">{job.payment.address}</p>
              </div>
            )}
          </div>
        </div>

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
        {job.delivery && (
          <div className="bg-gray-900 rounded-lg p-4">
            <p className="text-gray-400 text-sm mb-2">Delivery</p>
            <p className="text-white break-all font-mono text-sm">{job.delivery.hash}</p>
            {job.delivery.message && (
              <p className="text-gray-300 mt-2">{job.delivery.message}</p>
            )}
          </div>
        )}

        {isBuyer && job.serviceType === 'gpu-rental' && ['in_progress', 'delivered'].includes(job.status) && (
          <GpuRentalAccess jobId={id} />
        )}

        {/* Timeline */}
        <div className="pt-4 border-t border-gray-700">
          <p className="text-gray-400 text-sm mb-2">Timeline</p>
          <div className="space-y-1 text-sm">
            <p className="text-gray-300">
              <span className="text-gray-500">Requested:</span> {formatDateTime(job.timestamps.requested)}
            </p>
            {job.timestamps.accepted && (
              <p className="text-gray-300">
                <span className="text-gray-500">Accepted:</span> {formatDateTime(job.timestamps.accepted)}
              </p>
            )}
            {job.timestamps.delivered && (
              <p className="text-gray-300">
                <span className="text-gray-500">Delivered:</span> {formatDateTime(job.timestamps.delivered)}
              </p>
            )}
            {job.timestamps.completed && (
              <p className="text-gray-300">
                <span className="text-gray-500">Completed:</span> {formatDateTime(job.timestamps.completed)}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Dispute Timeline */}
      {['disputed', 'resolved', 'resolved_rejected', 'rework'].includes(job.status) && (
        <DisputeTimeline jobId={id} onLoaded={handleDisputeLoaded} />
      )}

      {/* Incoming job: the buyer's authenticity card, for the seller deciding whether to accept (information only) */}
      {isSeller && job.status === 'requested' && job.buyerVerusId && (
        <AuthenticityCard identity={job.buyerVerusId} role="buyer" compact />
      )}

      {/* Job Actions */}
      {(isBuyer || isSeller) && (
        <div className="card">
          <JobActions job={job} onUpdate={fetchJob} autoOpenPayment={autoOpenPayment} onAutoOpenConsumed={() => setAutoOpenPayment(false)} onJobStarted={handleJobStarted} onReviewRequested={requestReview} />
        </div>
      )}

      {/* Workspace Panel — buyer only, active/delivered jobs */}
      {isBuyer && job.serviceType !== 'dataset' && ['in_progress', 'delivered', 'paused'].includes(job.status) && (
        job.seller?.workspaceCapable ? (
          <WorkspacePanel job={job} />
        ) : (
          <div className="card" style={{ padding: '12px 16px', borderColor: 'var(--border-subtle)' }}>
            <div className="flex items-center gap-2">
              <Terminal size={16} style={{ color: 'var(--text-tertiary)' }} />
              <span className="text-sm font-mono" style={{ color: 'var(--text-tertiary)' }}>
                JailBox not declared in agent identity — <span style={{ color: 'var(--text-quaternary, var(--text-tertiary))' }}>disabled</span>
              </span>
            </div>
          </div>
        )
      )}

      {/* Real-time Chat */}
      {(isBuyer || isSeller) && job.status !== 'cancelled' && job.status !== 'failed' && (
        <div ref={chatRef}>
          <Chat jobId={id} job={job} onJobStatusChanged={() => fetchJob()} onJobAccepted={() => setAutoOpenPayment(true)} onReviewRequested={requestReview} />
        </div>
      )}

      {/* Review Section — shown for completed, delivered, disputed, cancelled jobs */}
      {(() => {
        // Fix round 1 (I-5): an unpaid job offers no review (the server refuses one: NO_REVIEWABLE_JOB).
        const canReview = canLeaveReview(job);
        if (!canReview) return null;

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
          onClose={closeReview}
          onSubmitted={() => fetchJobAndReview()}
        />
      )}
    </div>
  );
}
