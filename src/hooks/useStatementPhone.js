// Follow-up Task 5: the Verus Mobile statement path's state (StatementPhoneSign.jsx draws it).
//
// The phone-code rules are the review window's (ReviewModal, Task 6 fix round 1): a code is drawn only when the person
// asks; an edit takes a drawn code down (invalidate) and the page says so; a challenge or a status answer for an older
// code is dropped (gen / requestGen); once the phone has signed, the browser confirms, and a confirm that failed for a
// passing reason can be retried. The server builds the message and checks the signature; this hook only asks and polls.
import { useState, useRef, useEffect } from 'react';
import { apiFetch } from '../utils/api';
import { safeWalletDeeplink } from '../utils/walletDeeplink';
import {
  requestStatementPhoneCode, statementPhoneStatus, confirmStatementPhone, phoneRefusedMessage, PHONE_POLL_MS,
} from '../utils/authenticityStatement';
import { afterRefused } from '../utils/phoneAnswer';
import useKeptAnswer from './useKeptAnswer';

const ADDED = 'Your statement was added. It is public and permanent.';

/** The phone path's state, owned by the statement form so an edit there can take the code down. */
export default function useStatementPhone({ target, onChanged }) {
  const [challenge, setChallenge] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [stale, setStale] = useState(false);
  const [needsSave, setNeedsSave] = useState(false);
  const [saving, setSaving] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const { isAnswered, answerRefused, hear } = useKeptAnswer(challenge?.id);
  const gen = useRef(0); // the drawn code; bumps on every new code or edit
  const requestGen = useRef(0); // the challenge request in flight
  const confirmLock = useRef(false);
  const confirming = useRef(false); // a confirm is in flight: the text is locked, and its answer is kept (final fix, D I-2)
  const onChangedRef = useRef(onChanged);
  useEffect(() => { onChangedRef.current = onChanged; });

  function invalidate() {
    if (confirming.current) return; // being confirmed: nothing to take down; the answer decides
    if (challenge || busy) setStale(true);
    gen.current += 1;
    requestGen.current += 1;
    confirmLock.current = false;
    setChallenge(null);
    setBusy(false);
    setNeedsSave(false);
    setError(null);
  }

  async function request(text) {
    const mine = ++requestGen.current;
    confirmLock.current = false;
    setNeedsSave(false);
    setError(null);
    setBusy(true);
    const r = await requestStatementPhoneCode(apiFetch, { target, text });
    if (mine !== requestGen.current) return;
    setBusy(false);
    if (!r.ok) {
      if (r.outcome.kind === 'closed' || r.outcome.kind === 'exists') { onChangedRef.current?.(r.outcome.message); return; }
      setError(r.outcome.message);
      return;
    }
    if (!safeWalletDeeplink(r.data.deeplink)) { setError('The phone link could not be drawn.'); return; }
    gen.current += 1;
    setStale(false);
    setChallenge({ id: r.data.challengeId, deeplink: r.data.deeplink, message: r.data.message, note: r.data.note });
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
      const r = await confirmStatementPhone(apiFetch, id);
      confirming.current = false;
      setSaving(false);
      // A saved statement is kept whatever happened on the page meanwhile (the Task 7 shape, useCompletePhone): it is
      // public and permanent, so the page must never say "it was not saved" about one the server stored.
      if (r.ok) { if (timer) clearInterval(timer); onChangedRef.current?.(ADDED); return; }
      if (mine !== gen.current) return;
      const k = r.outcome.kind;
      if (k === 'closed' || k === 'exists') { onChangedRef.current?.(r.outcome.message); return; }
      if (k === 'expired' || k === 'resign' || k === 'refetch' || k === 'invalid' || k === 'signedout') {
        gen.current += 1;
        setChallenge(null);
        setError(r.outcome.message);
        return;
      }
      confirmLock.current = false;
      setNeedsSave(true);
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
      const s = await statementPhoneStatus(apiFetch, id);
      if (!current() || !s) return;
      hear(id, s);
      if (s.status === 'signed_out' || s.status === 'gone') { end(s.message); return; } // m-7: no polling a dead session
      if (s.status === 'awaiting_confirm') {
        if (timer) clearInterval(timer);
        confirm();
      } else if (s.status === 'completed') {
        if (timer) clearInterval(timer);
        onChangedRef.current?.(ADDED);
      } else if (s.status === 'expired') {
        end(afterRefused(s.answerRefused, 'This code expired. Show a new phone code and approve it again.'));
      } else if (s.status === 'refused') {
        end(phoneRefusedMessage(s.code));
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
  }, [challenge, retryToken, hear]);

  function retrySave() {
    confirmLock.current = false;
    setNeedsSave(false);
    setRetryToken((n) => n + 1);
  }

  return { challenge, isAnswered, answerRefused, busy, error, stale, needsSave, saving, request, invalidate, retrySave };
}

