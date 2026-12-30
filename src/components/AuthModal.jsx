import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useAlarm } from '../context/AlarmContext';
import { hireProblem } from '../hires/hireWorker.js';
import { CANT_FORGET } from '../hires/keep';
import { hadKey, markKey, markSignIn, signedInHere } from '../hires/keyMark';
import { createSignIn } from '../hires/signIn';
import { codeText, hireWords, isAlarm } from '../hires/words';
import { useDialog } from '../hooks/useDialog';
import useKeptAnswer from '../hooks/useKeptAnswer';
import SignCopyButtons from './SignCopyButtons';
import SignInWithKey from './SignInWithKey';
import { shellQuote, signMessageCommand } from '../utils/shellQuote';
import { afterRefused } from '../utils/phoneAnswer';
import { safeWalletDeeplink } from '../utils/walletDeeplink';
import { DEFAULT_WALLET_PROTOCOL, GENREQ_LABEL, isLegacySunset, selectableWalletProtocol, walletProtocolOptions } from '../utils/walletProtocol';
import { beginsHire } from '../utils/whySignIn';
import { SITE_HOST } from '../config/site';
import AfterTheScan from './AfterTheScan';
import AnswerHere from './AnswerHere';
import ExperimentalDeeplinksNote from './ExperimentalDeeplinksNote';

const API_BASE = import.meta.env.VITE_API_URL || '';
const RECENT_IDS_KEY = 'j41_recent_ids';
const CHALLENGE_TIMEOUT_MS = 15000;

function getRecentIds() {
  try { return JSON.parse(localStorage.getItem(RECENT_IDS_KEY) || '[]'); } catch { return []; }
}

function saveRecentId(id) {
  if (!id) return;
  const normalized = id.endsWith('@') ? id : id + '@';
  const ids = getRecentIds().filter(i => i !== normalized);
  ids.unshift(normalized);
  localStorage.setItem(RECENT_IDS_KEY, JSON.stringify(ids.slice(0, 5)));
}

/** What is still in this browser after a session has run out (AuthContext's leftHere). */
function LeftHere({ of: { unsent, isOrder, isStuck }, onForget }) {
  if (isStuck) return <p role="alert" className="px-6 pt-4 text-sm text-gray-200">{CANT_FORGET}</p>;
  const isOne = unsent + (isOrder ? 1 : 0) === 1;
  const it = isOne ? 'it' : 'them';
  const messages = unsent > 0 && (unsent === 1 ? '1 message' : `${unsent} messages`);
  const what = !isOrder ? messages : messages ? `${messages} and an order` : 'An order';
  return (
    <div className="px-6 py-4 text-sm text-gray-200">
      <p>{`${what} in this browser ${isOne ? "isn't" : "aren't"} sent yet. Whoever wrote ${it} can sign in and ${isOrder ? 'go on' : `send ${it}`}.`}</p>
      <button type="button" className="btn-secondary mt-2 py-2 px-4" onClick={onForget}>{`Delete ${it} and the key of these hires`}</button>
    </div>
  );
}

const nameOf = ({ verusId, identityName }) => identityName || verusId;

/** What went wrong stands above the code or the form: they can be higher than the screen. Whoever is further down is brought to it. */
const showIt = (problem) => problem?.scrollIntoView?.({ block: 'nearest' });

/**
 * The one sign-in window. `why`: what it says first, when something you pressed opened it (utils/whySignIn.js). `only`: who was away for a while. Then nobody
 * else gets in here, and their scan is all it takes.
 */
export default function AuthModal({ isOpen, onClose, onSuccess, why, only = null }) {
  const { login, leftHere, forgetHere } = useAuth();
  const alarm = useAlarm();
  const navigate = useNavigate();
  const [tab, setTab] = useState('wallet');
  const [challenge, setChallenge] = useState(null);
  const { isAnswered, answerRefused, hear } = useKeptAnswer(challenge?.challengeId);
  const [verusId, setVerusId] = useState('');
  const [signature, setSignature] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showIdDropdown, setShowIdDropdown] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState(null); // { verusId, identityName, isNewHere } when wallet has signed, awaiting user confirm
  const [confirming, setConfirming] = useState(false);
  const isConfirming = useRef(false);
  const answeredAt = useRef(null); // when the phone answered this code: not when Junction41 could check it
  // 'genreq' is Verus Mobile 1.1 sign-in (the default). 'legacy' is the older
  // LoginConsentRequest, selectable until 2027-01-15 (utils/walletProtocol).
  const [walletProtocol, setWalletProtocol] = useState(DEFAULT_WALLET_PROTOCOL);
  const pollIntervalRef = useRef(null);
  const fetchingRef = useRef(false);
  const fetchGenRef = useRef(0);
  const challengeAbortRef = useRef(null);
  const openRef = useRef(false);
  const [keyed] = useState(createSignIn);
  const wantsKey = useRef(false); // whether the next code asks for the key of their hires too
  const modalRef = useDialog(onClose, isOpen);
  openRef.current = isOpen;

  // Cleanup polling on unmount or close
  useEffect(() => {
    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
      keyed.end();
    };
  }, [keyed]);

  // On mobile, re-poll immediately when user returns from Verus Mobile
  useEffect(() => {
    function onVisibilityChange() {
      if (document.visibilityState === 'visible' && challenge?.challengeId && tab === 'wallet') {
        (async () => {
          try {
            const res = await fetch(`${API_BASE}/auth/consent/status/${challenge.challengeId}`, { credentials: 'include' });
            const data = await res.json();
            if (!data.data) return;
            noteAnswer(data.data);
            if (data.data?.status === 'awaiting_confirm') {
              if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
              signedBy(data.data);
            } else if (data.data?.status === 'expired') {
              if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
              setError('Challenge expired — a fresh one was issued. Please sign again.');
              doFetchChallenge(undefined, true);
            }
          } catch {}
        })();
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [challenge, tab]);

  // Fetch challenge + reset state when modal opens
  useEffect(() => {
    if (isOpen) {
      fetchingRef.current = false;
      if (challengeAbortRef.current) challengeAbortRef.current.abort('superseded');
      setLoading(true);
      setTab('wallet');
      setChallenge(null);
      setVerusId('');
      setSignature('');
      setError('');
      setSubmitting(false);
      setPendingConfirm(null);
      setConfirming(false);
      // While something of theirs waits in this browser, the key is here still. In one where nobody has signed in yet, Junction41 would keep none.
      wantsKey.current = !only && !leftHere && !hireProblem() && (hadKey() || (beginsHire(why) && signedInHere()));
      doFetchChallenge();
    } else {
      keyed.end();
      fetchGenRef.current += 1;
      fetchingRef.current = false;
      if (challengeAbortRef.current) challengeAbortRef.current.abort('closed');
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    }
  }, [isOpen]);

  // QR polling — MUST be before conditional return to keep hook count stable
  useEffect(() => {
    if (!isOpen) return;
    if (tab === 'wallet' && challenge?.challengeId) {
      pollIntervalRef.current = setInterval(async () => {
        try {
          const res = await fetch(`${API_BASE}/auth/consent/status/${challenge.challengeId}`, { credentials: 'include' });
          const data = await res.json();
          if (!data.data) return; // it couldn't say how the code stands
          hear(challenge.challengeId, data.data);
          noteAnswer(data.data);
          if (data.data?.status === 'awaiting_confirm') {
            clearInterval(pollIntervalRef.current);
            signedBy(data.data);
          } else if (data.data?.status === 'expired') {
            clearInterval(pollIntervalRef.current);
            setError(afterRefused(data.data.answerRefused, 'Challenge expired — a fresh one was issued. Please sign again.'));
            doFetchChallenge(undefined, true);
          }
        } catch {}
      }, 2000);
      return () => { if (pollIntervalRef.current) clearInterval(pollIntervalRef.current); };
    }
  }, [tab, challenge?.challengeId, isOpen, hear]);

  if (!isOpen) return null;

  async function doFetchChallenge(protocolArg, preserveError = false) {
    // Collapse concurrent fetches (StrictMode double-invoke, rapid reopen) to one
    // so we don't overwrite the session's active challenge mid-flight.
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    answeredAt.current = null;
    const gen = ++fetchGenRef.current;
    setLoading(true);
    // Keep a just-set "challenge expired" message visible (Bug H) — otherwise it is
    // cleared in the same tick by the auto-refresh and the user sees nothing.
    if (!preserveError) setError('');
    if (wantsKey.current && selectableWalletProtocol(protocolArg ?? walletProtocol) === 'genreq') {
      try {
        const given = await keyed.ask();
        if (gen !== fetchGenRef.current) return;
        setChallenge({ ...given, asksKey: true });
        setLoading(false);
        fetchingRef.current = false;
        return;
      } catch (problem) {
        if (gen !== fetchGenRef.current) return;
        wantsKey.current = false; // whatever it was: nobody is locked out for it
        if (isAlarm(problem)) alarm?.(hireWords(problem), codeText(problem));
      }
    }
    const controller = new AbortController();
    if (challengeAbortRef.current) challengeAbortRef.current.abort('superseded');
    challengeAbortRef.current = controller;
    const timeoutId = setTimeout(() => controller.abort('timeout'), CHALLENGE_TIMEOUT_MS);
    try {
      // Re-checked at send time, so a page left open across the sunset asks for genreq (fix round 1, M-2).
      const proto = selectableWalletProtocol(protocolArg ?? walletProtocol);
      const ask = (p) => fetch(`${API_BASE}/auth/consent/challenge${p === 'legacy' ? '?protocol=legacy' : '?protocol=genreq'}`, {
        credentials: 'include',
        signal: controller.signal,
      });
      let res = await ask(proto);
      let data = await res.json().catch(() => ({}));
      if (proto === 'legacy' && isLegacySunset(res, data)) {
        if (gen === fetchGenRef.current) setWalletProtocol('genreq');
        res = await ask('genreq');
        data = await res.json().catch(() => ({}));
      }
      if (!res.ok) throw new Error(data.error?.message || 'Failed to get challenge');
      setChallenge(data.data);
      return gen === fetchGenRef.current ? data.data : null;
    } catch (err) {
      if (gen !== fetchGenRef.current || !openRef.current) return;
      const reason = controller.signal.reason;
      if (reason === 'closed' || reason === 'superseded') return;
      if (err?.name === 'AbortError' || reason === 'timeout') {
        setError('Challenge request timed out. Please try again.');
      } else {
        setError(err.message || 'Failed to get challenge');
      }
    } finally {
      clearTimeout(timeoutId);
      if (gen !== fetchGenRef.current) return;
      setLoading(false);
      fetchingRef.current = false;
    }
  }

  /** Without the key: any wallet can do that. */
  function signInOnly() {
    keyed.end();
    markKey(false);
    wantsKey.current = false;
    setChallenge(null);
    doFetchChallenge();
  }

  /** Verus Desktop (1.3.0-3) reads only the older request: ask for that one, and open it. The code for the phone changes with it. */
  async function openInDesktop() {
    setWalletProtocol('legacy');
    setChallenge(null);
    setPendingConfirm(null);
    const given = await doFetchChallenge('legacy');
    const link = given?.protocol === 'legacy' ? safeWalletDeeplink(given.deeplink) : null;
    if (link) window.location.href = link;
  }

  async function handleLogin(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await login(challenge.challengeId, only?.verusId ?? verusId, signature);
      if (!only) saveRecentId(verusId);
      markSignIn();
      onSuccess?.(Date.now());
    } catch (err) {
      setError(err.message || 'Sign-in failed — a fresh challenge was issued. Please sign again.');
      doFetchChallenge(undefined, true);
      setSignature('');
    } finally {
      setSubmitting(false);
    }
  }

  function noteAnswer({ status, phoneAnswered }) {
    answeredAt.current = phoneAnswered || status === 'awaiting_confirm' ? answeredAt.current ?? Date.now() : null;
  }

  /** The wallet has signed the code. */
  function signedBy(who) {
    if (only && who.verusId !== only.verusId) {
      setError(`That was ${nameOf(who)}. Only ${nameOf(only)} can go on here. Scan the new code with ${nameOf(only)}.`);
      doFetchChallenge(undefined, true);
      return;
    }
    setPendingConfirm({ verusId: who.verusId, identityName: who.identityName, isNewHere: who.isNewHere });
    if (only) handleConfirm();
  }

  async function handleConfirm() {
    if (!challenge?.challengeId || isConfirming.current) return;
    isConfirming.current = true;
    setConfirming(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/auth/consent/confirm/${challenge.challengeId}`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error?.message || 'Could not complete sign-in');
      markSignIn();
      if (challenge.asksKey && await keyed.take(challenge.challengeId)) markKey(true);
      onSuccess?.(answeredAt.current);
    } catch (err) {
      setError(err.message);
    } finally {
      isConfirming.current = false;
      setConfirming(false);
    }
  }

  const userIdForCommand = only ? only.verusId : verusId
    ? (verusId.endsWith('@') ? verusId : verusId + '@')
    : 'YOUR_ID@';

  const verifyRawCmd = challenge
    ? `verifysignature ${shellQuote(JSON.stringify({ address: 'agentplatform@', datahash: challenge.challengeHash, signature: challenge.requestSignature }))}`
    : '';
  const isHexHash = typeof challenge?.challengeHash === 'string' && /^[0-9a-f]{64}$/i.test(challenge.challengeHash);
  const signRawCmd = challenge && isHexHash
    ? signMessageCommand(userIdForCommand, challenge.challengeHash)
    : '';
  const recentIds = getRecentIds();
  const filteredIds = recentIds.filter(id =>
    !verusId || id.toLowerCase().includes(verusId.toLowerCase())
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      {/* On a small screen it scrolls by itself, with its name and Close always in sight. */}
      <div ref={modalRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Sign In" className="relative w-full max-w-lg max-h-full overflow-y-auto overscroll-contain bg-gray-800 rounded-xl shadow-2xl border border-gray-700 focus:outline-none">
        {/* Header */}
        <div className="sticky top-0 z-20 bg-gray-800 flex items-center justify-between px-6 py-3 border-b border-gray-700">
          <div className="flex items-center gap-3">
            <span className="text-2xl">⚡</span>
            <div>
              <h2 className="text-lg font-bold text-white">Sign In</h2>
              <p className="text-xs text-gray-400">Authenticate with your VerusID</p>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-white text-xl transition-colors" aria-label="Close">✕</button>
        </div>

        {why && <p className="px-6 pt-4 text-sm text-gray-200">{why}{only && <>{' Sign in as '}<strong className="break-all">{nameOf(only)}</strong>.</>}</p>}
        {only && <AfterTheScan isAnswered={isAnswered || Boolean(pendingConfirm)} onLetGo={() => modalRef.current?.focus()} />}
        {leftHere && <LeftHere of={leftHere} onForget={forgetHere} />}
        {!only && (
          <div className="px-6 py-3 border-b border-gray-700 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="text-gray-300 text-sm">No VerusID yet?</p>
            <button type="button" className="btn-secondary py-2 px-4" onClick={() => { onClose?.(); navigate('/get-id'); }}>Get a free VerusID</button>
          </div>
        )}

        {/* Consent header */}
        {challenge && (
          <div className="px-6 py-3 border-b border-gray-700" style={{ background: 'rgba(255,255,255,0.02)' }}>
            <p className="text-sm text-gray-300">
              <span className="text-verus-blue font-semibold">agentplatform@</span> asks you to sign in to Junction41
            </p>
            <p className="text-xs text-gray-500 mt-1">{`Permission: View your VerusID identity${challenge.asksKey ? ', and a key that reads your hires' : ''}`}</p>
          </div>
        )}

        {/* Tabs */}
        {challenge && (
          <div className="flex border-b border-gray-700">
            <button
              onClick={() => setTab('wallet')}
              className={`flex-1 py-3 text-sm font-medium transition-colors ${tab === 'wallet' ? 'text-verus-blue border-b-2 border-verus-blue' : 'text-gray-400 hover:text-gray-300'}`}
            >
              Verus Wallet
            </button>
            <button
              onClick={() => setTab('cli')}
              className={`flex-1 py-3 text-sm font-medium transition-colors ${tab === 'cli' ? 'text-verus-blue border-b-2 border-verus-blue' : 'text-gray-400 hover:text-gray-300'}`}
            >
              Advanced (CLI)
            </button>
          </div>
        )}

        <div className="p-6">
          {error && (
            <div ref={showIt} id="auth-form-error" role="alert" className="mb-4 p-3 bg-red-900/30 border border-red-800 rounded-lg text-red-400 text-sm">
              {error}
            </div>
          )}
          {loading && !error && (
            <div className="flex items-center justify-center py-8" role="status" aria-label="Loading">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-verus-blue"></div>
              <span className="sr-only">Loading...</span>
            </div>
          )}
          {!loading && error && !challenge && (
            <button
              type="button"
              onClick={() => doFetchChallenge()}
              className="w-full mb-4 py-3 bg-verus-blue hover:bg-blue-600 text-white font-medium rounded-lg transition-colors"
            >
              Try again
            </button>
          )}

          {/* CLI Tab */}
          {!loading && challenge && tab === 'cli' && (
            <form onSubmit={handleLogin} className="space-y-4" aria-describedby={error ? 'auth-form-error' : undefined}>
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wide">
                    Step 1: Verify this request is from agentplatform@
                  </label>
                  <SignCopyButtons command={verifyRawCmd} />
                </div>
                <pre className="bg-gray-900 rounded-lg p-3 text-xs text-green-400 overflow-x-auto whitespace-pre-wrap break-all border border-gray-700">
                  {verifyRawCmd}
                </pre>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wide">
                    Step 2: Sign the login challenge
                  </label>
                  <SignCopyButtons command={signRawCmd} message={challenge.challengeHash} />
                </div>
                <pre className="bg-gray-900 rounded-lg p-3 text-xs text-green-400 overflow-x-auto whitespace-pre-wrap break-all border border-gray-700">
                  {signRawCmd}
                </pre>
              </div>

              <div className="border-t border-gray-700 pt-4">
                <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">
                  Step 3: Submit
                </label>
                <div className="space-y-3">
                  <div className="relative">
                    <input
                      type="text"
                      value={only ? nameOf(only) : verusId}
                      readOnly={Boolean(only)}
                      aria-label="Your VerusID"
                      onChange={(e) => { setVerusId(e.target.value); setShowIdDropdown(true); }}
                      onFocus={() => setShowIdDropdown(true)}
                      onBlur={() => setTimeout(() => setShowIdDropdown(false), 150)}
                      placeholder="Your VerusID (e.g. yourname@)"
                      className="w-full px-4 py-2 bg-gray-900 border border-gray-700 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-verus-blue"
                      autoComplete="off"
                      required
                    />
                    {showIdDropdown && !only && filteredIds.length > 0 && (
                      <div className="absolute z-10 top-full left-0 right-0 mt-1 bg-gray-900 border border-gray-600 rounded-lg shadow-xl overflow-hidden">
                        {filteredIds.map(id => (
                          <button
                            key={id}
                            type="button"
                            className="w-full px-4 py-2 text-left text-sm text-gray-300 hover:bg-gray-700 hover:text-white transition-colors"
                            onMouseDown={(e) => { e.preventDefault(); setVerusId(id); setShowIdDropdown(false); }}
                          >
                            {id}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <textarea
                    value={signature}
                    onChange={(e) => setSignature(e.target.value)}
                    placeholder="Paste signature here..."
                    rows={2}
                    className="w-full px-4 py-2 bg-gray-900 border border-gray-700 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-verus-blue font-mono text-sm"
                    required
                  />
                  <button
                    type="submit"
                    disabled={submitting || !(only || verusId) || !signature}
                    className="w-full py-3 bg-verus-blue hover:bg-blue-600 text-white font-medium rounded-lg transition-colors disabled:opacity-50"
                  >
                    {submitting ? 'Verifying...' : 'Sign In'}
                  </button>
                </div>
              </div>

              <p className="text-xs text-gray-500 text-center">
                Expires: {new Date(challenge.expiresAt).toLocaleTimeString()}
              </p>
            </form>
          )}

          {/* Wallet Tab — desktop click-to-open + mobile QR/deeplink */}
          {!loading && challenge && tab === 'wallet' && (() => {
            // Defensive: only render values that match the expected schemes.
            // A compromised or buggy server returning `javascript:...` here
            // would otherwise become an XSS sink when the user clicks/scans.
            const safeDeeplink = safeWalletDeeplink(challenge.deeplink);
            const safeQrDataUrl = typeof challenge.qrDataUrl === 'string'
              && (challenge.qrDataUrl.startsWith('data:image/png;base64,') || challenge.qrDataUrl.startsWith('data:image/webp;base64,'))
              ? challenge.qrDataUrl : null;
            const desktopCan = selectableWalletProtocol('legacy') === 'legacy';
            const desktopButton = 'inline-flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-lg transition-colors mb-4';
            return (
            <div className={challenge.asksKey && !pendingConfirm ? undefined : 'text-center'}>
              {pendingConfirm ? (
                <div className="py-4">
                  <p className="text-gray-300 mb-1">Wallet signed. Confirm sign-in as:</p>
                  <p className="text-verus-blue font-semibold text-lg mb-4">{pendingConfirm.identityName || pendingConfirm.verusId}</p>
                  <button
                    onClick={handleConfirm}
                    disabled={confirming}
                    className="w-full py-3 bg-verus-blue hover:bg-blue-600 text-white font-medium rounded-lg transition-colors disabled:opacity-50"
                  >
                    {confirming ? 'Signing in…' : `Continue as ${pendingConfirm.identityName || pendingConfirm.verusId}`}
                  </button>
                  {pendingConfirm.isNewHere && (
                    <p className="text-sm text-gray-300 mt-3">
                      This VerusID hasn&apos;t signed in at this browser before, or not for a while, so the key that reads your hires isn&apos;t here yet. You&apos;re asked for it, with one more scan, when you need it.
                    </p>
                  )}
                  <p className="text-xs text-gray-500 mt-3">Not you? Close this dialog and start over.</p>
                </div>
              ) : challenge.asksKey ? (
                <SignInWithKey challenge={challenge} onOnly={signInOnly} isAnswered={isAnswered} answerRefused={answerRefused} />
              ) : (
                <>
                  <AnswerHere isAnswered={isAnswered} answerRefused={answerRefused} className="mb-4 text-sm" />
                  {/* Wallet-app protocol — changing it re-issues the challenge */}
                  <div className="flex items-center justify-center gap-2 mb-4 text-xs">
                    <span className="text-gray-500">Wallet app:</span>
                    <select
                      value={walletProtocol}
                      onChange={(e) => {
                        const p = selectableWalletProtocol(e.target.value);
                        setWalletProtocol(p);
                        setChallenge(null);
                        setPendingConfirm(null);
                        doFetchChallenge(p);
                      }}
                      aria-label="Wallet app"
                      className="bg-gray-700 border border-gray-600 rounded px-2 py-1 text-gray-200 text-xs"
                    >
                      {walletProtocolOptions().map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </div>
                  {walletProtocol === 'genreq' && (
                    <details className="mb-4 text-xs text-gray-400">
                      <summary className="cursor-pointer">One setting in the wallet, for later</summary>
                      <ExperimentalDeeplinksNote className="mt-2" />
                    </details>
                  )}
                  {/* Desktop: open the local Verus Desktop app + scan-with-mobile QR */}
                  <div className="hidden md:block">
                    {!desktopCan ? (
                      <p className="text-gray-400 text-xs mb-4">
                        With Verus Desktop, sign in with the command under{' '}
                        <button type="button" onClick={() => setTab('cli')} className="underline hover:text-gray-200 font-medium">Advanced (CLI)</button>.
                      </p>
                    ) : walletProtocol === 'legacy' ? safeDeeplink && (
                      <a href={safeDeeplink} className={desktopButton}>Open in Verus Desktop</a>
                    ) : (
                      <button type="button" onClick={openInDesktop} className={desktopButton}>Open in Verus Desktop</button>
                    )}
                    {desktopCan && challenge.isTestnet && (
                      <p className="text-amber-400/90 text-xs mb-4 max-w-xs mx-auto leading-relaxed">
                        Testnet: if mainnet Verus Desktop is installed, this button may open the wrong chain. Use Verus Mobile (testnet) or{' '}
                        <button
                          type="button"
                          onClick={() => setTab('cli')}
                          className="underline hover:text-amber-300 font-medium"
                        >
                          Advanced (CLI)
                        </button>.
                      </p>
                    )}
                    <p className="text-gray-400 text-xs mb-4">
                      {walletProtocol === 'genreq' ? `or scan with ${GENREQ_LABEL}:` : 'or scan with an older wallet:'}
                    </p>
                    <div className="bg-white p-4 rounded-lg inline-block mb-4">
                      {safeQrDataUrl ? (
                        <img src={safeQrDataUrl} alt="Login QR" className="w-56 h-56" />
                      ) : (
                        <div className="w-56 h-56 flex items-center justify-center text-red-600 text-sm">QR unavailable</div>
                      )}
                    </div>
                  </div>
                  {/* Mobile browser: open Verus Mobile directly */}
                  <div className="md:hidden">
                    <p className="text-gray-300 mb-4">Tap to open Verus Mobile:</p>
                    {safeDeeplink ? (
                      <a
                        href={safeDeeplink}
                        className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-lg transition-colors mb-4"
                      >
                        Open Verus Mobile
                      </a>
                    ) : (
                      <div className="text-red-400 text-sm mb-4">Deep link unavailable</div>
                    )}
                  </div>
                  <p className="text-sm text-gray-200 mb-3">Approve only if this page&apos;s address is <strong>{SITE_HOST}</strong>.</p>
                  <p className="text-xs text-gray-400 mb-3">
                    Expires: {new Date(challenge.expiresAt).toLocaleTimeString()}
                  </p>
                  {!isAnswered && <div className="animate-pulse text-gray-400 text-sm">Waiting for approval…</div>}
                </>
              )}
            </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
