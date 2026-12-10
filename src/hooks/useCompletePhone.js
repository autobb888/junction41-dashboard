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
  requestCompletePhoneCode, completePhoneStatus, confirmCompletePhone, reviewOutcomeText, PHONE_POLL_MS,
} from '../utils/completePhone';

/**
 * onDone({ reviewed }) runs once the job is complete and there is nothing left for the panel to do: reviewed is true
 * when the scan's review was saved. A review that was refused, or that the server could not save just now, keeps the
 * panel open to say so (and, for the latter, to try again) until the buyer moves on.
 */
export default function useCompletePhone({ jobId, onDone }) {
  const [challenge, setChallenge] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [stale, setStale] = useState(false);
  const [needsSave, setNeedsSave] = useState(false);
  const [saving, setSaving] = useState(false);
  const [completed, setCompleted] = useState(null); // { review } once the job is complete but the review needs words
  const [retryToken, setRetryToken] = useState(0);
  const gen = useRef(0); // the drawn code; bumps on every new code or edit
  const requestGen = useRef(0); // the challenge request in flight
  const confirmLock = useRef(false);
  const onDoneRef = useRef(onDone);
  useEffect(() => { onDoneRef.current = onDone; });

  function finish(review) {
    if (!review || review.state === 'recorded') { onDoneRef.current?.({ reviewed: !!review }); return; }
    setCompleted({ review, text: reviewOutcomeText(review) });
    setNeedsSave(review.state === 'pending');
  }

  function invalidate() {
    if (completed) return; // the job is already complete: nothing to take down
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
      setSaving(true);
      setError(null);
      const r = await confirmCompletePhone(apiFetch, id);
      if (mine !== gen.current) return;
      setSaving(false);
      if (r.ok) { if (timer) clearInterval(timer); finish(r.data && r.data.review); return; }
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

    async function tick() {
      const s = await completePhoneStatus(apiFetch, id);
      if (!current() || !s) return;
      if (s.status === 'awaiting_confirm') {
        if (timer) clearInterval(timer);
        confirm();
      } else if (s.status === 'completed') {
        // Completed by another tab or a confirm whose answer was lost: the confirm again reports it, writing nothing.
        if (timer) clearInterval(timer);
        confirm();
      } else if (s.status === 'expired') {
        if (timer) clearInterval(timer);
        gen.current += 1;
        setChallenge(null);
        setError('This code expired. Show a new phone code and approve it again.');
      } else if (s.status === 'refused') {
        if (timer) clearInterval(timer);
        gen.current += 1;
        setChallenge(null);
        setError(s.code === 'INVALID_STATUS' || s.code === 'STATE_CONFLICT'
          ? 'This job can no longer be confirmed: it was completed, disputed or changed in the meantime.'
          : 'That signed confirmation was not accepted. Show a new phone code and approve it again.');
      }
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
  }, [challenge, retryToken]);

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

  /** Leave the panel once the job is complete (the review was refused, or the buyer will not retry it). */
  function dismiss() {
    onDoneRef.current?.({ reviewed: false });
  }

  return { challenge, busy, error, stale, needsSave, saving, completed, request, invalidate, retrySave, dismiss };
}
