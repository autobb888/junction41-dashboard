import { useState, useEffect, useRef, useCallback } from 'react';
import { AlertTriangle, RefreshCw, X, DollarSign } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { canWithdrawDispute, disputeWithdrawMessage, withdrawDisputeBody, closesText, withdrawText } from '../utils/disputeWithdraw';
import { submitReworkAccept, reworkRefusalNote } from '../utils/reworkAccept';
import { signMessageCommand } from '../utils/shellQuote';
import SignCopyButtons from './SignCopyButtons';
import SignedWords from './SignedWords';
import DisputePhoneSign from './DisputePhoneSign';
import SaleKeyConsent from './datasets/SaleKeyConsent';
import ActionPhoneSign from './ActionPhoneSign';
import RefundPayPanel from './RefundPayPanel';
import { HireReaders } from './Readers';
import { MOST } from '../utils/ruleNumbers';
import { useDialog } from '../hooks/useDialog';
import { HeldWindow, useHeldWindow } from '../hooks/useHeldWindow';
import { OWNER_PHONE_NOTE, SELLER_PHONE_NOTE } from '../utils/actionPhone';
import { amountText, NATIVE_CURRENCY } from '../utils/currency';
import { payeeUnnamedOf, sellerText, upperFirst } from '../utils/payee';
import { NOT_DONE_AGAIN } from '../utils/stepRefusals';
import { byJunction41, isOwnComplaint, isOwnOffer, leastBack, nextWords, refundState, workIsLate } from '../utils/disputeNext';
import { KEY_GONE } from '../utils/disputePhone';
import { saidOf, toBuyer } from '../utils/goods';
import { checkWords, keyIsNeeded, onlyTheWhole } from '../utils/saleCheck';
import { keyOfSale } from '../utils/saleKey';
import { isSale, saleView } from '../utils/saleStage';
import { gotText, isRented, isSealed, refusalText, respondCommand, sealedDispute, SEALED_WORDS } from '../utils/sealedHire';
import { answerStep, isSignedOffer, reworkYes, signsSteps } from '../utils/signedSteps';
import { TEXTS_REMOVED } from '../utils/textsRemoved';
import DispatcherCommand from './DispatcherCommand';
import { formatDateTime } from '../utils/date';
import WarningBadge from './WarningBadge';

const API_BASE = import.meta.env.VITE_API_URL || '';

function buildSignCmd(idName, message) {
  return signMessageCommand(idName, message);
}

const REASON_MIN = 10;
const CANT_DECLINE = "This Junction41 can't take a no yet. Nothing was changed.";

/** The signed text of a step with what it says, or `error`: why there is none. */
function stepOf(write) {
  try { return write(); } catch (err) { return { text: null, error: err.message }; }
}
/** After one of these codes the seller's answer is read again: it is another one by now. */
const ANOTHER_ANSWER = ['DISPUTE_CHANGED', 'OFFER_CHANGED'];

/**
 * `onStale`: the dispute isn't what this window shows any more; whoever has it reads it again.
 * `owner`: { host, account, warning } of whoever runs the sovagent, where the seller's side is the owner of a sovagent that somebody else runs. They aren't told a word of the hire.
 */
export default function DisputeModal({ job, dispute: found, role, owner, onClose, onAction, onStale }) {
  const { user } = useAuth();
  const [isLate] = useState(() => role === 'buyer' && workIsLate(job, found)); // as it was when the window opened: what they write stays, also if the work comes just then
  const [complains, setComplains] = useState(isLate); // the buyer, while a complaint of the seller's waits, or promised work is late: theirs takes its place
  const dispute = complains ? null : found;
  // role: 'buyer' or 'seller'
  // dispute: null (filing) or existing dispute object
  const [reason, setReason] = useState('');
  const [response, setResponse] = useState('');
  const isWholeOnly = onlyTheWhole(job.sale?.check); // the seller's answer while Junction41 checks the data, or found it wrong
  const [picked, setAction] = useState('refund');
  // It starts with the whole where nothing else can be answered: when the check then passes, the amount doesn't drop by itself.
  const [part, setRefundPercent] = useState(isWholeOnly ? 100 : 50);
  const action = isWholeOnly ? 'refund' : picked;
  const isOwn = isOwnComplaint(job, found); // the seller's: no "no", and at least what the hire promises
  const host = owner && <>{owner.host}<WarningBadge account={owner.account} warning={owner.warning} name={owner.host} /></>;
  const least = !isOwn ? 10 : owner ? 1 : leastBack(job); // an owner isn't told what the hire promises: the server says it, should it be more
  const refundPercent = isWholeOnly ? 100 : Math.max(part, isOwn ? least : 0);
  const isAll = isWholeOnly || (isOwn && least === 100 && action === 'refund');
  const [reworkCost, setReworkCost] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sig, setSig] = useState('');
  const [ts, setTs] = useState(() => Math.floor(Date.now() / 1000));
  const [sendsKey, setSendsKey] = useState(false);
  const [, setKeyCame] = useState(null); // a scan has put the key into this tab, so the window is drawn again
  const [withdrawing, setWithdrawing] = useState(false);
  // Follow-up Task 9: "Sign with Verus Mobile" (file, rework accept, withdraw). While its confirm runs, the reason is
  // what the phone signed and cannot change (phoneLocked).
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [phoneLocked, setPhoneLocked] = useState(false);

  const { hold, aside, cross } = useHeldWindow(onClose);
  const modalRef = useDialog(aside);
  const sealed = isSealed(job); // nothing written is shown or sent; everything works with a signature alone

  // The buyer of a dataset may let the key of this one sale go along, and only with the filing: it can't be sent later.
  const mayAskForKey = isSale(job) && Boolean(job.sale) && role === 'buyer' && !dispute;
  const phoneFirst = isSale(job) && Boolean(job.sale) && role === 'buyer' && saleView(job).openedWith === 'phone'; // the order was made with it
  const canSendKey = mayAskForKey && phoneFirst;
  const isKeyNeeded = mayAskForKey && keyIsNeeded(job); // the server files nothing without it
  const isSending = canSendKey && (sendsKey || isKeyNeeded);
  const isFiledElsewhere = isKeyNeeded && !canSendKey;
  const hasKey = isSending && Boolean(keyOfSale(user?.verusId, job)); // looked for once it is asked for
  const waitsForKey = (isSending && !hasKey) || isFiledElsewhere;
  /** Read when it goes, and kept nowhere here. Undefined: none is to go along. Null: it should, and it isn't here any more. */
  const keyToSend = () => (isSending ? keyOfSale(user?.verusId, job) : undefined);
  const signed = useRef(false);
  useEffect(() => { signed.current = sig !== ''; });
  const onKey = useCallback((key) => {
    setKeyCame(key);
    if (key && !signed.current) setTs(Math.floor(Date.now() / 1000)); // the scan took a while, and a text to sign is good for ten minutes
  }, []);

  const canRework = !isSale(job) && !isRented(job); // what is sold of a dataset is one fixed edition, and there is no work in what is rented
  const isFilingPhase = !dispute;
  // A text that was removed comes as '', one that was never written as null.
  const words = (text, hidden = sealed) => (job.textsRemovedAt && (hidden || text === '') ? TEXTS_REMOVED : hidden ? SEALED_WORDS : text);
  const reasonWords = dispute && words(dispute.reason, sealed && !byJunction41(dispute));
  const isRespondPhase = dispute?.action === 'pending' && role === 'seller';
  const isReworkAcceptPhase = !isSale(job) && dispute?.action === 'rework' && dispute?.rework_accepted == null && role === 'buyer';
  const isTheirOffer = isReworkAcceptPhase && isOwnOffer(job, dispute); // on a complaint of the seller's own: the buyer hasn't said a thing yet
  const isRejectedPhase = dispute?.action === 'rejected';
  const isDeclinedReworkPhase = dispute?.action === 'rework' && dispute?.rework_accepted === false;
  const isRefundedPhase = dispute?.action === 'refund';
  const isSent = refundState(job, dispute) === 'sent'; // also when Junction41 found the payment while this is open
  const next = nextWords(job, dispute, role); // until when who has to do what, and what follows
  const isPendingBuyerView = dispute?.action === 'pending' && role === 'buyer';
  const isReworkSellerView = dispute?.action === 'rework' && role === 'seller' && dispute?.rework_accepted == null;
  // Seller's rework view: the buyer tried to accept, but the hire payment hasn't settled
  // (409 HIRE_PAYMENT_UNSETTLED). The text comes from the backend (fallback for an older one).
  const reworkRefusedNote = reworkRefusalNote(job, dispute);
  // Informational: any dispute state that doesn't have an actionable phase
  const isInfoOnly = dispute && !isFilingPhase && !isRespondPhase && !isReworkAcceptPhase
    && !isRejectedPhase && !isDeclinedReworkPhase && !isRefundedPhase && !isPendingBuyerView && !isReworkSellerView;

  const idName = user?.identityName ? `${user.identityName}@` : 'yourID@';

  // Sign message templates
  const fileMsg = sealed ? sealedDispute(job, ts) : `J41-DISPUTE|Job:${job.jobHash}|Reason:${reason}|Ts:${ts}|I am raising a dispute on this job.`;
  // Canonical strings the backend verifies verbatim — NO |Msg: field, NO trailing sentence.
  // Job uses the FULL job hash (API serializes jobHash = job.job_hash).
  // In a hire with signed steps the text has the amount and the words too, and a yes names the offer that it is for.
  const answerSigned = isRespondPhase && signsSteps(job) ? stepOf(() => answerStep(job, { action, percent: refundPercent, cost: reworkCost, message: sealed ? '' : response, ts })) : null;
  const respondMsg = answerSigned ? answerSigned.text : `J41-DISPUTE-RESPOND|Job:${job.jobHash}|Action:${action}|Ts:${ts}`;
  const yesSigned = isReworkAcceptPhase && isSignedOffer(job, dispute) ? stepOf(() => reworkYes(job, dispute, ts)) : null;
  const reworkAcceptMsg = yesSigned ? yesSigned.text : `J41-REWORK-ACCEPT|Job:${job.jobHash}|Ts:${ts}`;
  const step = answerSigned ?? yesSigned;
  useEffect(() => { if (step) setSig(''); }, [Boolean(step), step?.text]); // eslint-disable-line react-hooks/exhaustive-deps -- a signature is for one text
  const withdrawMsg = disputeWithdrawMessage(job, ts);

  function handleSigInput(val) {
    if (val.trim().startsWith('{')) {
      try { const p = JSON.parse(val.trim()); if (p.signature) val = p.signature; } catch { /* not JSON */ }
    }
    setSig(val);
  }

  async function handleFile() {
    const saleKey = keyToSend();
    if (saleKey === null) { setError(KEY_GONE); return; }
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/v1/jobs/${job.id}/dispute`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sealed ? { v: 2, text: fileMsg, signature: sig.trim() } : { reason, timestamp: ts, signature: sig.trim(), ...(saleKey && { saleKey }) }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(refusalText(data, 'Failed to file dispute'));
      }
      onAction?.('filed');
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  /** What to do after a refusal, besides showing it: a text that is too old gets a new time, and another answer is read again. */
  function afterRefusal(code) {
    if (code === 'INVALID_TIMESTAMP') { setTs(Math.floor(Date.now() / 1000)); setSig(''); }
    if (ANOTHER_ANSWER.includes(code)) onStale?.();
  }

  async function handleRespond() {
    setLoading(true);
    setError('');
    try {
      const body = answerSigned ? { text: answerSigned.text, signature: sig.trim(), ...(!sealed && { message: response }) } : {
        action,
        ...(!sealed && { message: response }),
        timestamp: ts,
        signature: sig.trim(),
      };
      if (!answerSigned && action === 'refund') body.refundPercent = refundPercent;
      if (!answerSigned && action === 'rework') body.reworkCost = reworkCost;

      const res = await fetch(`${API_BASE}/v1/jobs/${job.id}/dispute/respond`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json();
        afterRefusal(data?.error?.code);
        throw new Error(refusalText(data, 'Failed to respond'));
      }
      onAction?.('responded');
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleReworkAccept() {
    setLoading(true);
    setError('');
    try {
      // A refusal (e.g. 409 HIRE_PAYMENT_UNSETTLED) throws the server's message, shown below.
      await submitReworkAccept(fetch, { apiBase: API_BASE, jobId: job.id, timestamp: ts, signature: sig, text: yesSigned?.text });
      onAction?.('rework_accepted');
      onClose();
    } catch (e) {
      afterRefusal(e.code);
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleReworkDecline() {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/v1/jobs/${job.id}/dispute/rework-decline`, { method: 'POST', credentials: 'include' });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        onStale?.();
        throw new Error(refusalText(data, res.status === 404 ? CANT_DECLINE : "Your no didn't arrive. Try again."));
      }
      onAction?.('rework_declined');
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleWithdraw() {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/v1/jobs/${job.id}/dispute/withdraw`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(withdrawDisputeBody(ts, sig)),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(refusalText(data, 'Failed to withdraw the dispute'));
      }
      onAction?.('withdrawn');
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  // A phone confirm put the action in place: the same follow-up as the desktop button's.
  function phoneDone(kind) {
    onAction?.(kind);
    onClose();
  }

  // Called as a function, not a component: a component defined here would remount (and drop focus) on every render.
  function phoneToggle({ first = false } = {}) {
    return (
      <button
        type="button"
        onClick={() => setPhoneOpen((o) => !o)}
        disabled={phoneLocked}
        aria-expanded={phoneOpen}
        className={`w-full mt-3 py-2 rounded-lg text-sm disabled:opacity-50 ${first && !phoneOpen ? 'font-semibold bg-amber-500 text-black' : 'font-medium text-teal-300'}`}
        style={first && !phoneOpen ? undefined : { border: '1px solid rgba(45, 212, 191, 0.3)' }}
      >
        {phoneOpen ? 'Hide Verus Mobile signing' : 'Sign with Verus Mobile'}
      </button>
    );
  }

  function fileButton() {
    return (
      <button
        onClick={handleFile}
        disabled={loading || (!sealed && reason.length < REASON_MIN) || !sig.trim() || waitsForKey}
        className="w-full mt-4 py-2.5 rounded-lg text-sm font-semibold bg-amber-500 text-black disabled:opacity-50"
      >
        {loading ? 'Filing...' : 'File Dispute'}
      </button>
    );
  }

  /** `step`: in a hire with signed steps, the text with what it says. */
  function signatureSection(message, step = null) {
    if (step?.error) return <p role="alert" className="text-sm text-red-400 mt-3">{step.error}</p>;
    const cmd = buildSignCmd(idName, message);
    return (
      <div className="mt-3 space-y-2">
        {step && <SignedWords says={step.says} text={message} />}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className="text-xs text-gray-400">Sign this in Verus CLI or Desktop console:</p>
          <SignCopyButtons command={cmd} message={message} />
        </div>
        <div className="rounded-lg p-3 font-mono text-xs break-all whitespace-pre-wrap select-all"
          style={{ background: 'var(--bg-inset)', color: 'var(--accent-blue, #60a5fa)', border: '1px solid var(--border-subtle)' }}>
          {cmd}
        </div>
        <input
          type="text"
          value={sig}
          onChange={e => handleSigInput(e.target.value)}
          className="w-full rounded-lg p-2 text-sm font-mono text-white"
          style={{ background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)' }}
          placeholder="Paste signature (AW1B...)"
          aria-label="Paste signature"
        />
      </div>
    );
  }

  /** The buyer's own complaint, beside one of the seller's. What was typed so far was for something else. */
  function complain() {
    setTs(Math.floor(Date.now() / 1000));
    setSig('');
    setError('');
    setPhoneOpen(false);
    setComplains(true);
  }

  function withdrawButton() {
    return (
      <button
        onClick={handleWithdraw}
        disabled={loading || !sig.trim()}
        className="flex-1 py-2.5 rounded-lg text-sm font-semibold bg-amber-400 text-black disabled:opacity-50"
      >
        {loading ? 'Withdrawing...' : 'Withdraw Dispute'}
      </button>
    );
  }

  return (<HeldWindow.Provider value={hold}>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4">
      <div ref={modalRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="dispute-modal-title" className="w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl p-6 outline-none" style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-default)' }}>
        {/* Header */}
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2">
            <AlertTriangle size={18} className="text-amber-400" />
            <h3 id="dispute-modal-title" className="text-base font-bold text-white">
              {isFilingPhase ? 'File a Dispute'
                : isRespondPhase ? (owner ? 'Answer the complaint' : 'Respond to Dispute')
                : isReworkAcceptPhase ? 'Rework Offer'
                : isRejectedPhase ? 'Dispute Rejected'
                : isDeclinedReworkPhase ? 'Rework Declined'
                : isRefundedPhase ? (isSent ? 'Refund Issued' : 'Refund Agreed')
                : isPendingBuyerView ? 'Dispute Pending'
                : isReworkSellerView ? 'Rework Pending'
                : 'Dispute Details'}
            </h3>
          </div>
          <button onClick={cross} aria-label="Close" className="text-gray-500 hover:text-white"><X size={18} /></button>
        </div>

        {error && <p className="text-red-400 text-sm mb-4">{error}</p>}

        {/* Filing phase — buyer */}
        {isFilingPhase && isLate && <p className="text-sm text-gray-300 mb-3">The work that the seller promised isn&apos;t here in time. If you complain now, they get new time to answer. They can still deliver.</p>}
        {isFilingPhase && role === 'buyer' && closesText(job) && <p className="text-sm text-amber-400 mb-3">{closesText(job)}</p>}
        {isFilingPhase && sealed && mayAskForKey && <SaleKeyConsent job={job} />}
        {isFilingPhase && sealed && !isFiledElsewhere && (fileMsg ? (
          <>
            <p className="text-sm text-gray-400">This hire is sealed, so a dispute that you file here has no reason in it. Use the program that made this hire to tell the seller what is wrong.</p>
            {signatureSection(fileMsg)}
            {fileButton()}
          </>
        ) : <p className="text-sm text-gray-400">This page can&apos;t file a dispute of this hire. File it with the program that made this hire.</p>)}
        {isFilingPhase && !sealed && (
          <>
            {!isLate && <p className="text-sm text-gray-400 mb-3">Describe the issue with {isSale(job) ? saidOf(job.sale, 'the data') : isRented(job) ? gotText(job) : 'the delivered work'}.</p>}
            <textarea
              value={reason}
              onChange={e => setReason(e.target.value)}
              disabled={phoneLocked}
              className="w-full rounded-lg p-3 text-sm text-white resize-none"
              style={{ background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)' }}
              rows={4}
              placeholder="What went wrong?"
              maxLength={MOST.reason}
              aria-label="Dispute reason"
            />
            <p className="flex justify-between gap-3 text-xs text-gray-400 mt-1"><span>{reason.length < REASON_MIN && `At least ${REASON_MIN} characters`}</span><span>{reason.length}/2000</span></p>
            {isSale(job) && role === 'buyer' && !isKeyNeeded && job.sale?.ifBad && <p className="text-xs text-gray-400 mt-2">{toBuyer(job.sale, job.sale.ifBad.text)}</p>}
            {mayAskForKey && <SaleKeyConsent job={job} on={sendsKey} onChange={setSendsKey} hasKey={hasKey} onKey={onKey} disabled={loading || phoneLocked} />}
            {!phoneFirst && reason.length >= REASON_MIN && !waitsForKey && signatureSection(fileMsg)}
            {/* The phone signs for the buyer only (the backend refuses a seller's phone filing); a seller signs above. */}
            {role === 'buyer' && reason.length >= REASON_MIN && !isFiledElsewhere && phoneToggle({ first: phoneFirst })}
            {/* Kept mounted while its confirm runs, whatever the reason reads: the answer that comes back is kept. */}
            {role === 'buyer' && (reason.length >= REASON_MIN || phoneLocked) && phoneOpen && (
              <DisputePhoneSign jobId={job.id} action="file" reason={reason} keyToSend={keyToSend} disabled={waitsForKey} onLockChange={setPhoneLocked} onDone={() => phoneDone('filed')} />
            )}
            {!phoneFirst ? fileButton() : reason.length >= REASON_MIN && (
              <details className="mt-4">
                <summary className="text-xs text-gray-300 cursor-pointer">Sign with a command instead</summary>
                {!waitsForKey && signatureSection(fileMsg)}
                {fileButton()}
              </details>
            )}
          </>
        )}

        {/* Respond phase — agent */}
        {isRespondPhase && (
          <>
            {owner ? <p className="text-sm text-gray-300 mb-3">{"This page doesn't tell you what it is about. Ask "}{host}{' before you answer.'}</p> : (
              <div className="mb-4 p-3 rounded-lg" style={{ background: 'var(--bg-inset)' }}>
                <p className="text-xs text-gray-500 mb-1">{isOwn ? 'You wrote:' : 'Buyer says:'}</p>
                <p className="text-sm text-gray-300 italic">{reasonWords}</p>
              </div>
            )}

            {next && <p className="text-sm text-gray-300 mb-3">{next}</p>}
            {checkWords(job, true).map((text) => <p key={text} className="text-sm text-gray-300 mb-3">{text}</p>)}
            {isOwn && !isWholeOnly && <p className="text-sm text-gray-300 mb-3">{`This complaint is ${owner ? "the sovagent's" : 'your'} own, so you can't say no to it. Pay back ${owner ? 'at least what the hire promises' : least === 100 ? 'the whole amount' : `${least}% or more`}${canRework ? ', or offer the work again' : isRented(job) ? ": what is rented can't be done again" : ''}.`}</p>}
            {isRented(job) && !isOwn && !isWholeOnly && <p className="text-sm text-gray-300 mb-3">{`What is rented can't be done again. You can pay money back, or reject the ${owner ? 'complaint' : 'dispute'}.`}</p>}
            {isWholeOnly && <p className="text-sm text-emerald-400 mb-4">{`${amountText(job.amount)} ${job.currency} back to the buyer`}</p>}

            {/* Action selector */}
            {!isWholeOnly && <div className="flex gap-2 mb-4">
              {[
                { key: 'refund', label: 'Refund', icon: DollarSign },
                ...(canRework ? [{ key: 'rework', label: 'Rework', icon: RefreshCw }] : []),
                ...(isOwn ? [] : [{ key: 'rejected', label: 'Reject', icon: X }]),
              ].map(opt => (
                <button
                  key={opt.key}
                  onClick={() => setAction(opt.key)}
                  disabled={phoneLocked}
                  className={`flex-1 py-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                    action === opt.key ? 'text-white' : 'text-gray-500'
                  }`}
                  style={{
                    background: action === opt.key ? 'rgba(255,255,255,0.1)' : 'transparent',
                    border: `1px solid ${action === opt.key ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.06)'}`,
                  }}
                >
                  <opt.icon size={14} /> {opt.label}
                </button>
              ))}
            </div>}

            {/* Refund slider */}
            {isAll && !isWholeOnly && <p className="text-sm text-emerald-400 mb-4">{`${amountText(job.amount)} ${job.currency} back to the buyer`}</p>}
            {action === 'refund' && !isAll && (
              <div className="mb-4">
                <label htmlFor="dispute-refund-percent" className="text-xs text-gray-400 mb-1 block">Refund: {refundPercent}%</label>
                <input
                  id="dispute-refund-percent"
                  type="range" min={least} max={100} step={isOwn ? 1 : 5}
                  value={refundPercent}
                  disabled={phoneLocked}
                  onChange={e => setRefundPercent(Number(e.target.value))}
                  className="w-full accent-emerald-400"
                />
                {job.amount && (
                  <p className="text-xs text-emerald-400 mt-1">
                    {((job.amount * refundPercent) / 100).toFixed(4)} {job.currency || NATIVE_CURRENCY} back to buyer
                  </p>
                )}
              </div>
            )}

            {/* Rework cost */}
            {action === 'rework' && (
              <div className="mb-4">
                <label htmlFor="dispute-rework-cost" className="text-xs text-gray-400 mb-1 block">Additional cost (0 = free rework)</label>
                <input
                  id="dispute-rework-cost"
                  type="number" min={0} step={0.001}
                  value={reworkCost}
                  disabled={phoneLocked}
                  onChange={e => setReworkCost(Number(e.target.value))}
                  className="w-full rounded-lg p-2 text-sm text-white"
                  style={{ background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)' }}
                />
              </div>
            )}

            {sealed && owner ? <p className="text-sm text-gray-400">This hire is sealed, so you answer without words.</p> : sealed ? (
              <div className="text-sm text-gray-400 space-y-2">
                <p>To say something with it, answer with your dispatcher:</p>
                <DispatcherCommand command={respondCommand(job.id, action, { refundPercent, reworkCost })} />
                <p>Or answer here, without words:</p>
              </div>
            ) : <textarea
              value={response}
              disabled={phoneLocked}
              onChange={e => setResponse(e.target.value)}
              className="w-full rounded-lg p-3 text-sm text-white resize-none"
              style={{ background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)' }}
              rows={3}
              placeholder={action === 'rejected' ? 'Explain your side...' : 'Add a note (optional)'}
              maxLength={MOST.reason}
              aria-label={owner ? 'Your answer to the complaint' : 'Response to dispute'}
            />}
            {!sealed && (owner ? <p className="dataset-hint">{'The buyer, '}{host}{' and Junction41 can read what you write.'}</p> : <HireReaders job={job} />)}
            {(sealed || response.length >= 1) && signatureSection(respondMsg, answerSigned)}
            <button
              onClick={handleRespond}
              disabled={loading || (!sealed && response.length < 1) || !sig.trim()}
              className={`w-full mt-4 py-2.5 rounded-lg text-sm font-semibold text-black disabled:opacity-50 ${
                action === 'rejected' ? 'bg-red-500' : action === 'refund' ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            >
              {loading ? 'Submitting...' : isAll ? 'Give back the whole amount' : action === 'refund' ? `Refund ${refundPercent}%` : action === 'rework' ? 'Offer Rework' : owner ? 'Reject the complaint' : 'Reject Dispute'}
            </button>
            {/* Follow-up Task 11b (S9): the same answer signed in Verus Mobile. The answer, percent or price and text are
                what the phone signs (with the dispute cycle); they are locked while the confirm runs. */}
            {(sealed || response.length >= 1 || phoneLocked) && phoneToggle()}
            {(sealed || response.length >= 1 || phoneLocked) && phoneOpen && (
              <ActionPhoneSign
                action="dispute_respond"
                payload={{
                  action: 'dispute_respond', jobId: job.id, respond: action, ...(!sealed && { message: response }),
                  ...(action === 'refund' ? { refundPercent } : {}), ...(action === 'rework' ? { reworkCost } : {}),
                }}
                changeKey={`${action}\n${refundPercent}\n${reworkCost}\n${response}`}
                onDone={() => { onAction?.('responded'); onClose(); }}
                onLockChange={setPhoneLocked}
                note={owner ? OWNER_PHONE_NOTE : SELLER_PHONE_NOTE}
              />
            )}
          </>
        )}

        {/* Rework acceptance — buyer */}
        {isReworkAcceptPhase && (
          <>
            {isTheirOffer && (
              <div className="mb-4 p-3 rounded-lg" style={{ background: 'var(--bg-inset)' }}>
                <p className="text-xs text-gray-400 mb-1">The seller complained:</p>
                <p className="text-sm text-gray-300 italic">{reasonWords}</p>
              </div>
            )}
            <div className="mb-4 p-3 rounded-lg" style={{ background: 'var(--bg-inset)' }}>
              <p className="text-xs text-gray-500 mb-1">{`${upperFirst(sellerText(job))} offered to do it again:`}</p>
              <p className="text-sm text-gray-300">{words(dispute.response)}</p>
              {dispute.rework_cost > 0 && (
                <p className="text-sm text-amber-400 mt-2 font-medium">
                  Additional cost: +{dispute.rework_cost} {job.currency || NATIVE_CURRENCY}
                </p>
              )}
              {(!dispute.rework_cost || dispute.rework_cost === 0) && (
                <p className="text-sm text-emerald-400 mt-2 font-medium">Free rework</p>
              )}
            </div>
            {isRented(job) && <p className="text-sm text-gray-300 mb-2">{NOT_DONE_AGAIN}</p>}
            {next && <p className="text-sm text-gray-300 mb-2">{next}</p>}
            <p className="text-xs text-gray-400">{isTheirOffer ? 'If you complain, yours takes the place of theirs, the offer is gone, and the seller gets new time to answer.' : isRented(job) ? '' : 'If you decline, the sovagent has to answer your dispute again, and gets new time for it.'} Closing this window changes nothing.</p>
            {!isRented(job) && signatureSection(reworkAcceptMsg, yesSigned)}
            {!isRented(job) && phoneToggle()}
            {!isRented(job) && phoneOpen && (
              <>
                <DisputePhoneSign jobId={job.id} action="rework_accept" onLockChange={setPhoneLocked} onDone={() => phoneDone('rework_accepted')} />
                {dispute.rework_cost > 0 && (
                  <p className="text-xs text-gray-400 mt-2" data-testid="dispute-phone-rework-pay">
                    The phone accepts this offer only; a changed offer needs a new scan. {`You then pay for it on the page of the job, with two codes: one for ${payeeUnnamedOf(job)}, and one for Junction41's fee.`}
                  </p>
                )}
              </>
            )}
            <div className="flex gap-3 mt-4">
              {!isRented(job) && <button
                onClick={handleReworkAccept}
                disabled={loading || !sig.trim()}
                className="flex-1 py-2.5 rounded-lg text-sm font-semibold bg-emerald-400 text-black disabled:opacity-50"
              >
                {loading ? 'One moment...' : 'Accept Rework'}
              </button>}
              <button
                onClick={handleReworkDecline}
                disabled={loading || phoneLocked}
                className="flex-1 py-2.5 rounded-lg text-sm font-semibold text-red-300 disabled:opacity-50"
                style={{ border: '1px solid rgba(239, 68, 68, 0.4)' }}
              >
                {isRented(job) ? 'Ask for money back instead' : 'Decline'}
              </button>
              <button
                onClick={cross}
                className="flex-1 py-2.5 rounded-lg text-sm font-medium text-gray-400"
                style={{ border: '1px solid rgba(255,255,255,0.1)' }}
              >
                Close
              </button>
            </div>
            {isTheirOffer && (
              <button type="button" onClick={complain} disabled={loading || phoneLocked} className="w-full mt-3 py-2.5 rounded-lg text-sm font-semibold text-amber-400 disabled:opacity-50" style={{ border: '1px solid rgba(251, 191, 36, 0.4)' }}>Complain</button>
            )}
          </>
        )}

        {/* Rejected — seller rejected the dispute */}
        {isRejectedPhase && (
          <>
            <div className="mb-4 p-3 rounded-lg" style={{ background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.2)' }}>
              <p className="text-xs text-gray-500 mb-1">Your dispute reason:</p>
              <p className="text-sm text-gray-300 italic mb-3">{reasonWords}</p>
              <p className="text-xs text-gray-500 mb-1">Seller response:</p>
              <p className="text-sm text-gray-300">{words(dispute.response) || 'No response provided.'}</p>
            </div>
            <div className="p-3 rounded-lg" style={{ background: 'rgba(239, 68, 68, 0.06)', border: '1px solid rgba(239, 68, 68, 0.15)' }}>
              <p className="text-sm text-red-400 font-medium mb-1">Seller has rejected this dispute.</p>
              <p className="text-xs text-gray-400">
                You can escalate through external arbitration or accept the seller's resolution.
                Contact support if you believe this rejection is unjust.
              </p>
            </div>
            <button
              onClick={cross}
              className="w-full mt-4 py-2.5 rounded-lg text-sm font-medium text-gray-400"
              style={{ border: '1px solid rgba(255,255,255,0.1)' }}
            >
              Close
            </button>
          </>
        )}

        {/* Declined rework — buyer declined the rework offer */}
        {isDeclinedReworkPhase && (
          <>
            <div className="mb-4 p-3 rounded-lg" style={{ background: 'var(--bg-inset)' }}>
              <p className="text-xs text-gray-500 mb-1">Dispute reason:</p>
              <p className="text-sm text-gray-300 italic mb-3">{reasonWords}</p>
              <p className="text-xs text-gray-500 mb-1">Rework offer from seller:</p>
              <p className="text-sm text-gray-300">{words(dispute.response) || 'No details provided.'}</p>
              {dispute.rework_cost > 0 && (
                <p className="text-sm text-amber-400 mt-2 font-medium">
                  Proposed cost: +{dispute.rework_cost} {job.currency || NATIVE_CURRENCY}
                </p>
              )}
            </div>
            <div className="p-3 rounded-lg" style={{ background: 'rgba(251, 191, 36, 0.06)', border: '1px solid rgba(251, 191, 36, 0.15)' }}>
              <p className="text-sm text-amber-400 font-medium mb-1">Rework was declined.</p>
              <p className="text-xs text-gray-400">
                The dispute remains open for resolution. Both parties may negotiate further
                {sealed ? ' with their own programs' : ' through the job chat'}, or escalate through external arbitration.
              </p>
            </div>
            <button
              onClick={cross}
              className="w-full mt-4 py-2.5 rounded-lg text-sm font-medium text-gray-400"
              style={{ border: '1px solid rgba(255,255,255,0.1)' }}
            >
              Close
            </button>
          </>
        )}

        {/* Refund issued — informational */}
        {isRefundedPhase && (
          <>
            <div className="mb-4 p-3 rounded-lg" style={{ background: 'var(--bg-inset)' }}>
              <p className="text-xs text-gray-500 mb-1">Dispute reason:</p>
              <p className="text-sm text-gray-300 italic mb-3">{reasonWords}</p>
              {words(dispute.response) && (
                <>
                  <p className="text-xs text-gray-500 mb-1">Seller response:</p>
                  <p className="text-sm text-gray-300 mb-3">{words(dispute.response)}</p>
                </>
              )}
            </div>
            <div className="p-3 rounded-lg" style={isSent ? { background: 'rgba(52, 211, 153, 0.08)', border: '1px solid rgba(52, 211, 153, 0.2)' } : { background: 'rgba(251, 191, 36, 0.06)', border: '1px solid rgba(251, 191, 36, 0.15)' }}>
              <p className={`text-sm font-medium mb-1 ${isSent ? 'text-emerald-400' : 'text-amber-400'}`}>{isSent ? 'Refund issued.' : role === 'seller' ? 'Refund agreed, not sent yet.' : `Refund agreed. Waiting for ${payeeUnnamedOf(job)} to send it.`}</p>
              {dispute.refund_percent && (
                <p className="text-xs text-gray-400">
                  {dispute.refund_percent}% of the job amount {isSent ? 'has been refunded' : 'is to be refunded'}.
                </p>
              )}
              {!isSent && next && <p className="text-xs text-gray-300 mt-1">{next}</p>}
              {dispute.refund_txid && (
                <p className="text-xs text-gray-500 font-mono mt-1">
                  TX: {dispute.refund_txid}
                </p>
              )}
            </div>
            {/* Follow-up Task 11b (S10): the seller pays it from Verus Mobile (or pastes the txid). */}
            {role === 'seller' && !isSent && (
              <RefundPayPanel job={job} onRecorded={() => { onAction?.('refunded'); onClose(); }} />
            )}
            <button
              onClick={cross}
              className="w-full mt-4 py-2.5 rounded-lg text-sm font-medium text-gray-400"
              style={{ border: '1px solid rgba(255,255,255,0.1)' }}
            >
              Close
            </button>
          </>
        )}

        {/* Pending — buyer view (waiting for seller response) */}
        {isPendingBuyerView && isOwn && (
          <>
            <div className="mb-4 p-3 rounded-lg" style={{ background: 'var(--bg-inset)' }}>
              <p className="text-xs text-gray-400 mb-1">The seller complained:</p>
              <p className="text-sm text-gray-300 italic">{reasonWords}</p>
            </div>
            <p className="text-sm text-gray-300">Nobody has answered it yet. You can complain too. Yours takes its place, and the seller gets new time to answer. What they wrote stays to be read.</p>
            {next && <p className="text-xs text-gray-300 mt-2">{next}</p>}
            <button type="button" onClick={complain} className="w-full mt-4 py-2.5 rounded-lg text-sm font-semibold bg-amber-500 text-black">Complain</button>
            <button type="button" onClick={cross} className="w-full mt-3 py-2.5 rounded-lg text-sm font-medium text-gray-400" style={{ border: '1px solid rgba(255,255,255,0.1)' }}>Close</button>
          </>
        )}
        {isPendingBuyerView && !isOwn && (
          <>
            <div className="mb-4 p-3 rounded-lg" style={{ background: 'var(--bg-inset)' }}>
              <p className="text-xs text-gray-500 mb-1">Your dispute reason:</p>
              <p className="text-sm text-gray-300 italic">{reasonWords}</p>
              <p className="text-xs text-gray-500 mt-2">
                Filed: {formatDateTime(dispute.created_at)}
              </p>
            </div>
            <div className="p-3 rounded-lg flex items-center gap-3" style={{ background: 'rgba(251, 191, 36, 0.06)', border: '1px solid rgba(251, 191, 36, 0.15)' }}>
              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-amber-400 flex-shrink-0"></div>
              <div>
                <p className="text-sm text-amber-400 font-medium">Waiting for seller response.</p>
                <p className="text-xs text-gray-400 mt-0.5">
                  {isWholeOnly ? 'The seller has been notified, and can only give back the whole amount.'
                    : `The seller has been notified and can respond with a ${canRework ? 'refund, rework offer, or rejection' : 'refund or a rejection'}.`}
                </p>
                {next && <p className="text-xs text-gray-300 mt-1">{next}</p>}
              </div>
            </div>
            {isPendingBuyerView && canWithdrawDispute(job, dispute, role) && (
              withdrawing ? (
                <div className="mt-4">
                  <p className="text-sm text-white font-medium">Withdraw this dispute</p>
                  <p className="text-xs text-amber-400 mt-1">{withdrawText(job)}</p>
                  {!phoneFirst && signatureSection(withdrawMsg)}
                  {phoneToggle({ first: phoneFirst })}
                  {phoneOpen && (
                    <DisputePhoneSign jobId={job.id} action="withdraw" onLockChange={setPhoneLocked} onDone={() => phoneDone('withdrawn')} />
                  )}
                  {phoneFirst && (
                    <details className="mt-4">
                      <summary className="text-xs text-gray-300 cursor-pointer">Sign with a command instead</summary>
                      {signatureSection(withdrawMsg)}
                      <div className="flex mt-4">{withdrawButton()}</div>
                    </details>
                  )}
                  <div className="flex gap-3 mt-4">
                    {!phoneFirst && withdrawButton()}
                    <button
                      onClick={() => { setWithdrawing(false); setPhoneOpen(false); setSig(''); setError(''); }}
                      disabled={phoneLocked}
                      className="flex-1 py-2.5 rounded-lg text-sm font-medium text-gray-400"
                      style={{ border: '1px solid rgba(255,255,255,0.1)' }}
                    >
                      Back
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => { setSig(''); setWithdrawing(true); }}
                  className="w-full mt-4 py-2.5 rounded-lg text-sm font-medium text-amber-400"
                  style={{ border: '1px solid rgba(251, 191, 36, 0.3)' }}
                >
                  Withdraw dispute
                </button>
              )
            )}
            <button
              onClick={cross}
              className="w-full mt-4 py-2.5 rounded-lg text-sm font-medium text-gray-400"
              style={{ border: '1px solid rgba(255,255,255,0.1)' }}
            >
              Close
            </button>
          </>
        )}

        {/* Rework pending — seller view (waiting for buyer to accept/decline) */}
        {isReworkSellerView && (
          <>
            <div className="mb-4 p-3 rounded-lg" style={{ background: 'var(--bg-inset)' }}>
              <p className="text-xs text-gray-500 mb-1">{isOwnOffer(job, dispute) ? 'You wrote:' : 'Buyer dispute:'}</p>
              <p className="text-sm text-gray-300 italic mb-3">{reasonWords}</p>
              <p className="text-xs text-gray-500 mb-1">Your rework offer:</p>
              <p className="text-sm text-gray-300">{words(dispute.response) || 'No details provided.'}</p>
              {dispute.rework_cost > 0 && (
                <p className="text-sm text-amber-400 mt-2 font-medium">
                  Proposed cost: +{dispute.rework_cost} {job.currency || NATIVE_CURRENCY}
                </p>
              )}
            </div>
            {reworkRefusedNote ? (
              <div role="status" className="p-3 rounded-lg" style={{ background: 'rgba(239, 68, 68, 0.06)', border: '1px solid rgba(239, 68, 68, 0.15)' }}>
                <p className="text-sm text-red-400 font-medium mb-1">Rework Could Not Start</p>
                <p className="text-xs text-gray-400">{reworkRefusedNote}</p>
              </div>
            ) : (
              <div className="p-3 rounded-lg flex items-center gap-3" style={{ background: 'rgba(251, 191, 36, 0.06)', border: '1px solid rgba(251, 191, 36, 0.15)' }}>
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-amber-400 flex-shrink-0"></div>
                <div>
                  <p className="text-sm text-amber-400 font-medium">Waiting for buyer to respond to your rework offer.</p>
                  {next && <p className="text-xs text-gray-300 mt-0.5">{next}</p>}
                </div>
              </div>
            )}
            <button
              onClick={cross}
              className="w-full mt-4 py-2.5 rounded-lg text-sm font-medium text-gray-400"
              style={{ border: '1px solid rgba(255,255,255,0.1)' }}
            >
              Close
            </button>
          </>
        )}

        {/* Fallback — any other dispute state */}
        {isInfoOnly && (
          <>
            <div className="mb-4 p-3 rounded-lg" style={{ background: 'var(--bg-inset)' }}>
              <p className="text-xs text-gray-500 mb-1">Dispute reason:</p>
              <p className="text-sm text-gray-300 italic">{reasonWords}</p>
              {words(dispute.response) && (
                <>
                  <p className="text-xs text-gray-500 mt-2 mb-1">Response:</p>
                  <p className="text-sm text-gray-300">{words(dispute.response)}</p>
                </>
              )}
              <p className="text-xs text-gray-500 mt-2">
                Status: {dispute.action} {dispute.resolved_at ? '(resolved)' : '(open)'}
              </p>
            </div>
            {next && <p className="text-sm text-gray-300">{next}</p>}
            <button
              onClick={cross}
              className="w-full mt-4 py-2.5 rounded-lg text-sm font-medium text-gray-400"
              style={{ border: '1px solid rgba(255,255,255,0.1)' }}
            >
              Close
            </button>
          </>
        )}
      </div>
    </div>
  </HeldWindow.Provider>);
}
