// Follow-up Task 7: the "Confirm with Verus Mobile" panel's state (CompletePhoneSign.jsx draws it).
//
// The phone-code rules are the review window's and the statement form's (Task 6 fix round 1, Task 5): a code is drawn
// only when the buyer asks; changing the stars or the note takes a drawn code down (invalidate) and the panel says so;
// a challenge or status answer for an older code is dropped (gen / requestGen); once the phone has signed, the browser
// confirms, and a confirm that failed for a passing reason can be retried. The server builds both messages and checks
// both signatures; this hook only asks and polls.
import { useState, useRef, useEffect } from 'react';
import { apiFetch } from '../utils/api';
import { safeWalletDeeplink } from '../utils/walletDeeplink';
import {
  requestCompletePhoneCode, completePhoneStatus, confirmCompletePhone, reviewOutcomeText, completeRefusedMessage, PHONE_POLL_MS,
} from '../utils/completePhone';
import { afterRefused } from '../utils/phoneAnswer';
import useKeptAnswer from './useKeptAnswer';

/**
 * onCompleted() runs as soon as a confirm says the job is complete (the page refreshes the job; fix round 1, I-2).
 * onDone({ reviewed }) runs once there is nothing left for the panel to do: reviewed is true when the scan's review was
 * saved, or the job already had a rating. A review that was refused, that the server could not save just now, or that
 * ran out of time keeps the panel open to say so (and, for "just now", to try again) until the buyer moves on.
 */
export default function useCompletePhone({ jobId, onDone, onCompleted }) {
  const [challenge, setChallenge] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [stale, setStale] = useState(false);
  const [needsSave, setNeedsSave] = useState(false);
  const [saving, setSaving] = useState(false);
  const [completed, setCompleted] = useState(null); // { review } once the job is complete but the review needs words
  const [retryToken, setRetryToken] = useState(0);
  const { isAnswered, answerRefused, hear } = useKeptAnswer(challenge?.id);
  const gen = useRef(0); // the drawn code; bumps on every new code or edit
  const requestGen = useRef(0); // the challenge request in flight
  const confirmLock = useRef(false);
  const confirming = useRef(false); // a confirm is in flight: the review is locked, and its answer is kept
  const completedOnce = useRef(false);
  const onDoneRef = useRef(onDone);
  const onCompletedRef = useRef(onCompleted);
  useEffect(() => { onDoneRef.current = onDone; onCompletedRef.current = onCompleted; });

  function finish(review) {
    if (!completedOnce.current) { completedOnce.current = true; onCompletedRef.current?.(); }
    if (!review || review.state === 'recorded') { onDoneRef.current?.({ reviewed: !!review }); return; }
    setCompleted({ review, text: reviewOutcomeText(review) });
    setNeedsSave(review.state === 'pending');
  }

  function invalidate() {
    if (completed || confirming.current) return; // complete already, or being confirmed: nothing to take down
    // Only a drawn code can have been approved; an edit while one is being prepared just drops the late answer.
    if (challenge) setStale(true);
    gen.current += 1;
    requestGen.current += 1;
    confirmLock.current = false;
    setChallenge(null);
    setBusy(false);
    setNeedsSave(false);
    setError(null);
  }

  async function request(review) {
    const mine = ++requestGen.current;
    confirmLock.current = false;
    setNeedsSave(false);
    setError(null);
    setBusy(true);
    const r = await requestCompletePhoneCode(apiFetch, jobId, review);
    if (mine !== requestGen.current) return;
    setBusy(false);
    if (!r.ok) { setError(r.outcome.message); return; }
    if (!safeWalletDeeplink(r.data.deeplink)) { setError('The phone link could not be drawn.'); return; }
    gen.current += 1;
    setStale(false);
    setChallenge({
      id: r.data.challengeId, deeplink: r.data.deeplink,
      completionMessage: r.data.completionMessage, reviewMessage: r.data.reviewMessage || null,
    });
  }

  useEffect(() => {
    const id = challenge?.id;
    if (!id) return undefined;
    const mine = gen.current;
    let stopped = false;
    let timer = null;
    const current = () => !stopped && mine === gen.current;

    async function confirm() {
      if (!current() || confirmLock.current) return;
      confirmLock.current = true;
      confirming.current = true;
      setSaving(true);
      setError(null);
      const r = await confirmCompletePhone(apiFetch, id);
      confirming.current = false;
      setSaving(false);
      // A completed job is kept whatever happened on the page meanwhile (as the review window keeps a saved review).
      if (r.ok) { if (timer) clearInterval(timer); finish(r.data && r.data.review); return; }
      if (mine !== gen.current) return;
      const k = r.outcome.kind;
      if (k === 'retry' || (k === 'error' && r.status === 429)) {
        confirmLock.current = false;
        setNeedsSave(true);
        setError(r.outcome.message);
        return;
      }
      gen.current += 1;
      setChallenge(null);
      setError(r.outcome.message);
    }

    // End this code: stop asking, take it down (the effect's cleanup then drops the tab listener), and say why.
    function end(message) {
      if (timer) clearInterval(timer);
      gen.current += 1;
      setChallenge(null);
      setError(message);
    }

    async function tick() {
      const s = await completePhoneStatus(apiFetch, id);
      if (!current() || !s) return;
      hear(id, s);
      if (s.status === 'signed_out' || s.status === 'gone') { end(s.message); return; } // m-1: no polling a dead code
      if (s.status === 'awaiting_confirm') {
        if (timer) clearInterval(timer);
        confirm();
      } else if (s.status === 'completed') {
        // Completed by another tab or a confirm whose answer was lost: the confirm again reports it, writing nothing.
        if (timer) clearInterval(timer);
        confirm();
      } else if (s.status === 'expired') {
        end(afterRefused(s.answerRefused, 'This code expired. Show a new phone code and approve it again.'));
      } else if (s.status === 'refused') {
        end(completeRefusedMessage(s.code));
      }
      // 'pending' and 'confirming' keep polling: a stalled confirm is settled by the server (refused or completed).
    }

    tick();
    timer = setInterval(tick, PHONE_POLL_MS);
    const onVis = () => { if (document.visibilityState === 'visible') tick(); };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis);
    return () => {
      stopped = true;
      clearInterval(timer);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis);
    };
  }, [challenge, retryToken, hear]);

  /**
   * Confirm again: the completion when it failed for a passing reason, or, once the job is complete, only the review
   * (the poll then reads "completed" and the confirm retries the review alone on the server, completing nothing again).
   */
  function retrySave() {
    confirmLock.current = false;
    setNeedsSave(false);
    setError(null);
    setRetryToken((n) => n + 1);
  }

  /**
   * Leave the panel once the job is complete (the review was refused, ran out of time, or the buyer will not retry it).
   * The review window opens afterwards, unless the job already has a rating.
   */
  function dismiss() {
    const rated = completed?.review?.state === 'refused' && completed.review.code === 'RATING_ALREADY_SET';
    onDoneRef.current?.({ reviewed: rated });
  }

  return { challenge, isAnswered, answerRefused, busy, error, stale, needsSave, saving, completed, request, invalidate, retrySave, dismiss };
}
