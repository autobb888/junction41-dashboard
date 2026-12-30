// Follow-up Task 11a: the "Sign with Verus Mobile" state for a bounty post or apply, or a live-availability
// switch (ActionPhoneSign.jsx draws it). The same rules as useDisputePhone (Task 9), against /v1/action-consent.
//
// The phone-code rules are the complete panel's (Task 7) and the review window's (Task 6): a code is drawn only when the
// user asks; editing what is signed takes a drawn code down (invalidate) and the panel says so; a challenge or status answer
// for an older code is dropped (gen / requestGen); once the phone has signed, the browser confirms, and a confirm that
// failed for a passing reason can be retried. The server builds the message and checks the signature; this hook only
// asks and polls.
import { useState, useRef, useEffect } from 'react';
import { apiFetch } from '../utils/api';
import { safeWalletDeeplink } from '../utils/walletDeeplink';
import {
  requestActionPhoneCode, actionPhoneStatus, confirmActionPhone, actionRefusedMessage, PHONE_POLL_MS,
} from '../utils/actionPhone';
import { afterRefused } from '../utils/phoneAnswer';
import useKeptAnswer from './useKeptAnswer';

/**
 * action: bounty_post | bounty_apply | agent_status | … onDone(data) runs once, when a confirm says the action is in place.
 */
export default function useActionPhone({ action, onDone }) {
  const [challenge, setChallenge] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [stale, setStale] = useState(false); // true: another text is signed now; 'back': the person took the code back
  const [needsSave, setNeedsSave] = useState(false);
  const [saving, setSaving] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const { isAnswered, answerRefused, hear } = useKeptAnswer(challenge?.id);
  const gen = useRef(0); // the drawn code; bumps on every new code or edit
  const requestGen = useRef(0); // the challenge request in flight
  const confirmLock = useRef(false);
  const confirming = useRef(false); // a confirm is in flight: the inputs are locked, and its answer is kept
  const doneOnce = useRef(false);
  const onDoneRef = useRef(onDone);
  useEffect(() => { onDoneRef.current = onDone; });

  function finish(data) {
    if (doneOnce.current) return;
    doneOnce.current = true;
    onDoneRef.current?.(data);
  }

  function invalidate() {
    if (doneOnce.current || confirming.current) return; // done already, or being confirmed: nothing to take down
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

  /** The person takes the code back: no page confirms what the phone approves with it. False when that is done, or being done. */
  function takeBack() {
    if (doneOnce.current || confirming.current) return false;
    invalidate();
    setStale('back');
    return true;
  }

  /** payload: the challenge body ({ action, … }). */
  async function request(payload) {
    const mine = ++requestGen.current;
    confirmLock.current = false;
    setNeedsSave(false);
    setError(null);
    setBusy(true);
    const r = await requestActionPhoneCode(apiFetch, payload);
    if (mine !== requestGen.current) return;
    setBusy(false);
    if (!r.ok) { setError(r.outcome.message); return; }
    if (!safeWalletDeeplink(r.data.deeplink)) { setError('The phone link could not be drawn.'); return; }
    gen.current += 1;
    setStale(false);
    setChallenge({
      id: r.data.challengeId, deeplink: r.data.deeplink,
      message: r.data.message, lines: Array.isArray(r.data.lines) ? r.data.lines : [],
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
      const r = await confirmActionPhone(apiFetch, id, action);
      confirming.current = false;
      setSaving(false);
      // A committed action is kept whatever happened on the page meanwhile.
      if (r.ok) { if (timer) clearInterval(timer); finish(r.data); return; }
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

    // End this code: stop asking, take it down, and say why.
    function end(message) {
      if (timer) clearInterval(timer);
      gen.current += 1;
      setChallenge(null);
      setError(message);
    }

    async function tick() {
      const s = await actionPhoneStatus(apiFetch, id);
      if (!current() || !s) return;
      hear(id, s);
      if (s.status === 'signed_out' || s.status === 'gone') { end(s.message); return; }
      if (s.status === 'awaiting_confirm' || s.status === 'completed') {
        // completed: by another tab, or a confirm whose answer was lost; the confirm again reports it, writing nothing.
        if (timer) clearInterval(timer);
        confirm();
      } else if (s.status === 'expired') {
        end(afterRefused(s.answerRefused, 'This code expired. Show a new phone code and approve it again.'));
      } else if (s.status === 'refused') {
        end(actionRefusedMessage(s.code, action));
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
  }, [challenge, retryToken, action, hear]);

  /** Confirm again after a passing failure (the node could not answer, a rate limit). */
  function retrySave() {
    confirmLock.current = false;
    setNeedsSave(false);
    setError(null);
    setRetryToken((n) => n + 1);
  }

  return { challenge, isAnswered, answerRefused, busy, error, stale, needsSave, saving, request, invalidate, takeBack, retrySave };
}
