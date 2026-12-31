import { useState, useEffect, useRef, useCallback } from 'react';
import { apiFetch } from '../utils/api';
import { offersReview, canLeaveReview, shouldAutoOpenReview } from '../utils/jobReview';
import { dropReview, keepReview, keptReview } from '../utils/reviewDraft';
import { datasetQuestionText } from '../utils/datasetAnswer';
import { owesRefund, refundState } from '../utils/disputeNext';
import { isSale, saleView } from '../utils/saleStage';
import { payTo } from '../utils/payCode';
import { isSealed } from '../utils/sealedHire';
import { slowingDown } from '../utils/slowingDown';

const READ_LIMIT_MS = 15_000;

/**
 * The payment of an order opens by itself when its data is ready, and for somebody who reloads in the middle of it. Not where
 * something has to be read first: a payment failed, or can't be matched. An order that a dispatcher made may be paid by that
 * dispatcher at this moment. A sealed one names no order of its own (`sale.hire`), so there its hire says who signed it.
 */
const opensPayment = (job, { state, canPay, step, parts, openedWith }) => (openedWith === 'phone' || (isSealed(job) && job.hire?.form === 'signdata')) && (canPay || step === 3) && state !== 'failed' && (state === 'sealed' || Boolean(parts.fee || parts.agent));

/**
 * One job's data: the job itself (fetched, then polled while it waits on someone), its review, the seller's dataset
 * answer, and when the payment and the review window should open by themselves. Shared by the job page and the swam
 * manager (spec 2026-12-15 §9.2a).
 *
 * `active` false is a project in a background tab: no fetch, no timer, and nothing opens by itself. `refresh` still
 * works there. `initialJob` is a job already in hand (from the list), shown until the first fetch answers.
 */
export function useJobSession(id, { user, active = true, initialJob = null }) {
  const [job, setJob] = useState(initialJob);
  const [loading, setLoading] = useState(!initialJob);
  const [error, setError] = useState(null);
  const [misses, setMisses] = useState(0); // reads in a row that brought nothing
  const [showReview, setShowReview] = useState(false);
  const [reviewMounted, setReviewMounted] = useState(false);
  const [existingReview, setExistingReview] = useState(null);
  const [reviewChecked, setReviewChecked] = useState(false);
  const [reviewCheckedAt, setReviewCheckedAt] = useState(null); // the job's status at the last answer about a review
  const [isReviewGoing, setIsReviewGoing] = useState(false); // one waits for the phone together with the yes to the work
  const [reviewDraft, setReviewDraft] = useState(null); // of one that was signed with that yes and couldn't be saved
  const [autoOpenPayment, setAutoOpenPayment] = useState(false);
  const openPayment = useCallback(() => setAutoOpenPayment(true), []);
  const paymentOpened = useCallback(() => setAutoOpenPayment(false), []);
  // Final fix wave (lane C M5): the dispute row (from DisputeTimeline), so the stepper can say "Dispute withdrawn"
  // instead of "Rejected", and the seller's button "Send the refund".
  const [dispute, setDispute] = useState(null);
  const disputeAction = dispute?.action ?? null;
  const handleDisputeLoaded = useCallback((d) => setDispute(d ?? null), []);
  const [datasetResult, setDatasetResult] = useState(null);
  const [unsavedData, setUnsavedData] = useState(false); // of an order: on its way here, or open
  // True once the job has been fetched since it came to the front. The payment opens only on such a job: a copy taken
  // earlier may still say unpaid after the payment was sent from another device.
  const [fresh, setFresh] = useState(false);
  const activeRef = useRef(active);
  activeRef.current = active;
  const prevStatusRef = useRef(null);
  // Final fix wave (lane C M2): the 5 s poll, the session line's 30 s poll and the chat callback
  // overlap. Each fetch takes a number; an answer older than the one shown is dropped, and so is
  // an answer for a job id the page has moved away from (idRef, checked when it lands).
  const fetchSeqRef = useRef(0);
  const shownSeqRef = useRef(0);
  const idRef = useRef(id);
  const ownRef = useRef(initialJob?.buyerVerusId ? id : null); // the job that Junction41 named the buyer of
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
    setReviewCheckedAt(null);
    setDatasetResult(null);
    setDispute(null);
    reviewDismissedRef.current = false;
  }, [id]);

  useEffect(() => {
    if (!active) return;
    setFresh(false);
    fetchJob();
  }, [id, active]);

  // Poll for status changes when waiting on the other party (e.g. buyer waiting for agent to accept)
  // Task 4b item 11: also while an extension payment is awaiting confirmations, so its notice
  // clears (or turns late) without a reload.
  const extensionsAwaiting = (job?.extensionsAwaitingConfirmation?.length || 0) > 0;
  // Also while a refund is to be sent: Junction41 finds the payment by itself, and the code to pay it must go then.
  const refundAwaited = ['agreed', 'owed'].includes(refundState(job, dispute)) || owesRefund(job);
  // And while the server can't tell the seller's address, so that nothing can be paid (utils/payCode.js payTo). That may last,
  // so after a minute it is asked every half minute only.
  // So it is while a running hire of a hosted sovagent names somebody else than its owner.
  const addressUnknown = Boolean(job?.payment?.addressUnknown) || (['in_progress', 'paused'].includes(job?.status) && !isSale(job) && payTo(job).agent === null);
  useEffect(() => {
    if (!active || !job || loading || isSale(job)) return;
    const waitingStatuses = ['requested', 'accepted', 'delivered', 'rework'];
    if (!waitingStatuses.includes(job.status) && !extensionsAwaiting && !refundAwaited && !addressUnknown) return;
    const interval = setInterval(addressUnknown ? slowingDown(fetchJob) : fetchJob, 5000);
    return () => clearInterval(interval);
  }, [job?.status, job?.id, loading, extensionsAwaiting, refundAwaited, addressUnknown, active]);

  // An order for a dataset says how often it can change. Nobody reads a page that is hidden: what it missed is read when
  // it is looked at again.
  const sale = isSale(job);
  const every = sale ? saleView(job).every : 0;
  useEffect(() => {
    if (!active || !every || loading) return undefined;
    const look = () => { if (document.visibilityState !== 'hidden') fetchJob(); };
    const interval = setInterval(addressUnknown ? slowingDown(look) : look, every);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', look); };
  }, [job?.id, loading, every, addressUnknown, active]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-open payment when job is accepted and buyer hasn't paid yet
  useEffect(() => {
    if (!active || !fresh || !job || loading) return;
    const isBuyer = job.buyerVerusId === user?.verusId;
    if (!isBuyer) return;

    const needsPayment = isSale(job) ? opensPayment(job, saleView(job)) : job.status === 'accepted' && !job.payment?.txid;

    // Trigger on transition (requested → accepted) OR on first load if already accepted
    if (needsPayment && (prevStatusRef.current === 'requested' || prevStatusRef.current === null)) {
      setAutoOpenPayment(true);
    }
    prevStatusRef.current = job.status;
  }, [job?.status, loading, active, fresh]);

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
  useEffect(() => { setReviewDraft(keptReview(id, viewerVerusId)); }, [id, viewerVerusId]);
  useEffect(() => { if (existingReview) dropReview(id); }, [id, existingReview]);
  useEffect(() => {
    if (!active || !reviewJobId || reviewJobId !== id || !viewerVerusId || !reviewChecked) return;
    if (reviewJobBuyer !== viewerVerusId) return;
    if (existingReview || reviewDismissedRef.current) return;
    // A review that was signed with the yes to the work comes a moment after the job's new status.
    if (isReviewGoing || reviewCheckedAt !== jobStatus) return;
    if (!jobAutoReview && !reviewDraft) return;
    // A SovData hire shows the seller's answer first. The review stays a button.
    if (jobServiceType === 'dataset') return;
    setReviewMounted(true);
    setShowReview(true);
  }, [id, reviewJobId, reviewJobBuyer, jobServiceType, jobStatus, jobAutoReview, viewerVerusId, reviewChecked, reviewCheckedAt, isReviewGoing, reviewDraft, existingReview, active]);

  function requestReview() {
    if (!job || job.id !== id || job.buyerVerusId !== user?.verusId || existingReview || !offersReview(job)) return;
    reviewDismissedRef.current = false;
    setReviewMounted(true);
    setShowReview(true);
  }

  function closeReview() {
    setShowReview(false);
    if (canLeaveReview(job)) reviewDismissedRef.current = true;
  }

  // The old dataset listing: the seller's public count for the question. Read again when the job's status changes (a delivery).
  const datasetQuestion = datasetQuestionText(job?.datasetTerms);
  useEffect(() => {
    if (!active || !reviewJobId || reviewJobId !== id || jobServiceType !== 'dataset' || sale) return undefined;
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
  }, [id, reviewJobId, jobServiceType, sale, jobStatus, datasetQuestion, active]);

  async function fetchJob() {
    const seq = ++fetchSeqRef.current;
    const forId = id;
    const current = () => idRef.current === forId && seq > shownSeqRef.current;
    // Equal reads wait for the same answer. One that hangs, as when a phone changes its network, must not hold up the
    // payment of an order.
    const limit = sale ? new AbortController() : null;
    const timer = limit && setTimeout(() => limit.abort(), READ_LIMIT_MS);
    try {
      const res = await apiFetch(`/v1/jobs/${forId}`, limit ? { signal: limit.signal } : undefined);
      if (res.status === 401) return; // apiFetch triggers auth modal
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error?.message || 'Failed to fetch job');
      }
      const data = await res.json();
      if (!current()) return; // a newer answer is already shown, or the page moved on
      shownSeqRef.current = seq;
      // Junction41 names the buyer only to the two in a hire. It did before: so the sign-in is over. The page keeps what it
      // has, and asks for something that needs a sign-in, whose 401 brings the window for it (utils/api.js).
      if (data.data?.buyerVerusId) ownRef.current = forId;
      else if (ownRef.current === forId) {
        apiFetch('/v1/me/jobs?role=buyer&limit=1').catch(() => {});
        return;
      }
      setJob(data.data);
      setMisses(0);
      if (activeRef.current) setFresh(true);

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
            setReviewCheckedAt(status);
          } else if (reviewRes.status === 404) {
            setReviewChecked(true);
            setReviewCheckedAt(status);
          } else {
            reviewStatusRef.current = null;
          }
        } catch {
          reviewStatusRef.current = null;
        }
      }
    } catch (err) {
      if (!current()) return;
      setError(err.message);
      setMisses((n) => n + 1);
    } finally {
      clearTimeout(timer);
      setLoading(false);
    }
  }

  /** The next read of the job asks for its review too, though the status may not change. */
  function forgetReview() {
    reviewStatusRef.current = null;
    setReviewCheckedAt(null);
  }
  const keepUnsaved = useCallback((unsaved) => keepReview(id, viewerVerusId, unsaved), [id, viewerVerusId]);
  /** A step that took a review along is done. `unsaved`: { rating, words } of one that has to be signed once more. */
  function reviewOver(unsaved) {
    if (unsaved) keepUnsaved(unsaved);
    else dropReview(id);
    setReviewDraft(unsaved);
    forgetReview();
  }
  /** Refetch the job and its review (a review was just submitted). */
  function fetchJobAndReview() {
    forgetReview();
    fetchJob();
  }

  return {
    job,
    loading,
    error,
    away: misses > 1, // Junction41 gives no news of the job. Once is nothing: the next read is seconds away
    refresh: fetchJob,
    refreshWithReview: fetchJobAndReview,
    review: existingReview,
    reviewChecked,
    datasetResult,
    unsavedData,
    setUnsavedData,
    dispute,
    disputeAction,
    onDisputeLoaded: handleDisputeLoaded,
    autoOpenPayment: autoOpenPayment && fresh,
    openPayment,
    paymentOpened,
    /** For a step that takes a review along (components/hires/SealedSteps.jsx): whether there is one already, `goes(isGoing)` while the phone has it, `keep(review)` while Junction41 can't store it, `over(unsaved)` once it is done. */
    reviewWithStep: { isThere: Boolean(existingReview), goes: setIsReviewGoing, keep: keepUnsaved, over: reviewOver },
    reviewWindow: { mounted: reviewMounted, shown: showReview, draft: reviewDraft, request: requestReview, close: closeReview },
  };
}
