import { useContext, useState, useEffect, useRef } from 'react';
import { apiErrorMessage, canPayAgain, deadLegs, isPaymentHeld, pausedSessionPanel } from '../utils/paymentState';
import { isWritable } from '../hires/talk';
import { parseRetryAfter } from '../utils/authenticity';
import { agreedExtensions, extensionPayable } from '../utils/extensionFlow';
import { deliveryWords } from '../utils/datasetOpen';
import { useAuth } from '../context/AuthContext';
import { HireContext } from '../context/HireContext';
import { usePausedRef } from '../context/PausedContext';
import CopyButton from './CopyButton';
import SaleActions from './datasets/SaleActions';
import SignCopyButtons from './SignCopyButtons';
import SignPanel from './SignPanel';
import PaidDirectly from './PaidDirectly';
import { HireReaders } from './Readers';
import DisputeModal from './DisputeModal';
import SealedSteps from './hires/SealedSteps';
import DeliveryPanel from './DeliveryPanel';
import RefundPayPanel from './RefundPayPanel';
import CompletePhoneSign from './CompletePhoneSign';
import ExtensionPayGate from './ExtensionPayGate';
import PaymentQR from './PaymentQR';
import LegPayPanel from './LegPay';
import AcceptPhonePanel from './AcceptPhonePanel';
import SayNo from './SayNo';
import AddressUnknown from './AddressUnknown';
import AwayNote from './AwayNote';
import { hireWords } from '../hires/words';
import { openNote } from '../hires/agreed';
import { payTo, WRONG_CODE } from '../utils/payCode';
import { payCommand } from '../utils/payCommand';
import { payeeText, upperFirst } from '../utils/payee';
import { amountText, coinsText } from '../utils/currency';
import { MOST } from '../utils/ruleNumbers';
import { tokenPriceText } from '../utils/moreTime';
import { reworkPayment, isReworkExtension, reworkStatusText, REWORK_COPY } from '../utils/reworkInvoice';
import { extensionLegState, reactivationLegState, ambiguityNotice, theirUnclearNotice, extraPaymentNotice, strandedNotices, halfPaidExtensions, missingLeg, missingLegText, openFromRecorded, LEG_COPY, legFee, legTotal, legKey, seenForLeg, seenText } from '../utils/legPay';
import { canDeliver, isOwnComplaint, owesRefund, refundState, workIsLate } from '../utils/disputeNext';
import { DISPUTE_UNREAD, fetchDispute } from '../utils/readDispute';
import { isSale } from '../utils/saleStage';
import { isSealed, refusalText, sealedCommand, sealedNote, stepBody } from '../utils/sealedHire';
import DispatcherCommand from './DispatcherCommand';
import { signMessageCommand, opResultCommand } from '../utils/shellQuote';
import { signsSteps, yesToAsk } from '../utils/signedSteps';
import { signer, useAskForTime } from '../hooks/useAskForTime';

const API_BASE = import.meta.env.VITE_API_URL || '';

/**
 * Build a signmessage command, signer and message single-quoted for a POSIX shell (utils/shellQuote).
 */
function buildSignCmd(idName, message) {
  return signMessageCommand(idName, message);
}

/**
 * Reusable job action panels (accept, pay, deliver, complete, dispute, cancel).
 * Used by both JobsPage (card expand) and JobDetailPage.
 */

// Show BOTH payment QRs at once (agent + fee). Pay each in any order, no waiting
// between them; polls the job and completes when both legs land (mempool-fast for
// small amounts). Falls back to the step-by-step manual-txid flow via onManual.
function PayBothPanel({ job, onUpdate, onCancel, onManual }) {
  const [legs, setLegs] = useState({ agent: !!job.payment?.txid, fee: !!job.payment?.platformFeeTxid });
  // Final fix wave (lane A I-4): a hire payment seen but still below its confirmations takes that QR down.
  const [seen, setSeen] = useState(() => seenForLeg(job, legKey(job.id)));
  const feeAmount = job.payment?.feeAmount ?? legFee(job.amount);
  const doneRef = useRef(false);
  const paused = usePausedRef();

  useEffect(() => {
    let cancelled = false;
    const id = setInterval(async () => {
      if (paused.current) return;
      try {
        const res = await fetch(`${API_BASE}/v1/jobs/${job.id}`, { credentials: 'include' });
        if (!res.ok) return;
        const data = await res.json();
        const j = data.data;
        if (cancelled) return;
        setLegs({ agent: !!j?.payment?.txid, fee: !!j?.payment?.platformFeeTxid });
        setSeen(seenForLeg(j, legKey(job.id)));
        if (!doneRef.current && (j?.status === 'in_progress' || (j?.payment?.txid && j?.payment?.platformFeeTxid))) {
          doneRef.current = true;
          clearInterval(id);
          onUpdate?.();
        }
      } catch { /* keep polling */ }
    }, 6000);
    return () => { cancelled = true; clearInterval(id); };
  }, [job.id]);

  const both = legs.agent && legs.fee;
  const unknown = payTo(job).agent === null; // nobody can be paid at the moment
  const payee = payeeText(job.runBy);

  return (
    <div className="bg-gray-900 rounded-lg p-4 space-y-4 border border-gray-700">
      <div className="flex items-center justify-between gap-3">
        <h4 className="text-white font-medium text-sm">Pay both — scan each in Verus Mobile</h4>
        <span className="shrink-0 text-xs text-gray-500">2 transactions</span>
      </div>
      <p className="text-gray-400 text-xs">
        Pay both now, in any order — no need to wait between them. This updates on its own
        when both land (small amounts confirm from the mempool in seconds).
      </p>
      {!legs.agent && <PaidDirectly seller={job.sellerVerusId} runBy={job.runBy} />}
      {unknown && !both && <AddressUnknown />}

      {/* Agent leg */}
      <div className="rounded-lg border p-3" style={{ borderColor: legs.agent ? 'rgba(52,211,153,0.4)' : 'rgba(255,255,255,0.08)' }}>
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-medium text-white">1. {upperFirst(payee)} — {job.amount} {job.currency}</span>
          {legs.agent ? <span className="text-xs text-green-400">✓ received</span> : <span className="text-xs text-gray-400">waiting…</span>}
        </div>
        {!legs.agent && (seen.agent
          ? <p className="text-xs text-amber-400" role="status" data-testid="seen-agent">{seenText(seen.agent)}</p>
          : !unknown && <PaymentQR jobId={job.id} type="agent" address={payTo(job).agent} amount={job.amount} currency={job.currency} watch={false} />)}
      </div>

      {/* Fee leg */}
      <div className="rounded-lg border p-3" style={{ borderColor: legs.fee ? 'rgba(52,211,153,0.4)' : 'rgba(255,255,255,0.08)' }}>
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-medium text-white">2. Junction41's fee — {coinsText(feeAmount)} {job.currency}</span>
          {legs.fee ? <span className="text-xs text-green-400">✓ received</span> : <span className="text-xs text-gray-400">waiting…</span>}
        </div>
        {!legs.fee && (seen.fee
          ? <p className="text-xs text-amber-400" role="status" data-testid="seen-fee">{seenText(seen.fee)}</p>
          : !unknown && <PaymentQR jobId={job.id} type="fee" address={payTo(job).fee} amount={feeAmount} currency={job.currency} watch={false} />)}
      </div>

      <div className="flex items-center gap-2 text-xs">
        {both ? (
          <span className="text-green-400">✓ Both received — starting job…</span>
        ) : (
          <span className="flex items-center gap-2 text-gray-400">
            <div className="animate-spin rounded-full h-3 w-3 border-b border-verus-blue"></div>
            Waiting for {(!legs.agent && !legs.fee) ? 'both payments' : !legs.agent ? `payment to ${payee}` : "Junction41's fee"}…
          </span>
        )}
      </div>

      <div className="flex items-center justify-between">
        <button type="button" onClick={onManual} className="text-xs text-gray-500 hover:text-gray-300">Can’t scan? Enter txids manually →</button>
        <button onClick={onCancel} className="btn-secondary text-sm">Close</button>
      </div>
    </div>
  );
}

/**
 * Follow-up Task 8 (B18): a paid reactivation. It opens (or reads) the job's reactivation invoice, then offers the two
 * one-output scans (the sovagent's reactivation fee, then the 5% platform fee), the CLI's one transaction for both,
 * and pasted txids, each saying which leg it paid. The job resumes once both legs are recorded and confirmed.
 */
function ReactivationPayPanel({ job, setError, onDone, onClose }) {
  const { user } = useAuth();
  const [invoice, setInvoice] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [note, setNote] = useState(null);
  const unknown = payTo(job).agent === null; // nobody can be paid at the moment, and there is no invoice either
  const payee = payeeText(job.runBy);
  const { hire, isOwn } = useContext(HireContext);
  useEffect(() => {
    if (unknown) return undefined;
    let live = true;
    setLoadError(null);
    /** In a sealed hire the fee is the one of the listing that was signed for (src/hires/steps.js), or nothing is paid. */
    const held = (bill) => (isOwn ? hire.pauseFee(bill.amount).then(({ amount, fee, currency }) => ({ ...bill, amount: Number(amount), fee: Number(fee), currency })) : bill);
    fetch(`${API_BASE}/v1/jobs/${job.id}/reactivation-invoice`, { method: 'POST', credentials: 'include' })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) { if (live) setLoadError(apiErrorMessage(d, 'Failed to get the reactivation invoice')); return; }
        const bill = await held(d.data);
        if (live) setInvoice(bill);
      })
      .catch((err) => { if (live) setLoadError(err.code ? hireWords(err) : err.message || 'Failed to get the reactivation invoice'); });
    return () => { live = false; };
  }, [job.id, unknown, isOwn]);

  const submit = async (body) => {
    setSubmitting(true);
    setNote(null);
    try {
      const res = await fetch(`${API_BASE}/v1/jobs/${job.id}/reactivate`, {
        // Fix round 1 (I5): name the invoice these legs pay, so a price change in between never re-prices it.
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify(invoice?.id ? { ...body, reactivationId: invoice.id } : body),
      });
      const data = await res.json();
      if (!res.ok) { setError(apiErrorMessage(data, 'Reactivation failed')); return false; }
      if (data.data?.status === 'in_progress') { onDone(); return true; }
      setNote('Recorded. The session resumes once both parts are paid and confirmed.');
      return true;
    } catch (err) { setError(err.message); return false; }
    finally { setSubmitting(false); }
  };

  return (
    <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
      <h4 className="text-white font-medium text-sm">Reactivate Session</h4>
      <p className="text-gray-400 text-xs">Pay the reactivation fee to resume. The sovagent continues where it left off.</p>
      {unknown && !invoice && <AddressUnknown />}
      {!unknown && loadError && <p role="alert" className="text-red-400 text-xs">{isOwn ? loadError : `Couldn't load the payment details: ${loadError}`}</p>}
      {!unknown && !invoice && !loadError && <p className="text-gray-400 text-xs">Loading the payment details…</p>}
      {invoice && !invoice.legsRecorded?.agent && <PaidDirectly seller={job.sellerVerusId} runBy={job.runBy} />}
      {invoice && (
        <LegPayPanel
          jobId={job.id}
          leg={{ kind: 'reactivation', id: invoice.id }}
          amount={invoice.amount}
          fee={isOwn ? invoice.fee : undefined}
          payTo={payTo(job)}
          payee={payee}
          currency={invoice.currency || job.currency}
          open={{ agent: !invoice.legsRecorded?.agent, fee: !invoice.legsRecorded?.fee }}
          cliCommand={invoice.cliCommand}
          buyer={user}
          readState={async () => {
            const r = await fetch(`${API_BASE}/v1/jobs/${job.id}`, { credentials: 'include' });
            if (!r.ok) return null;
            const d = await r.json();
            return reactivationLegState(d.data);
          }}
          onSubmit={submit}
          onDone={onDone}
          submitting={submitting}
          submitLabel="Submit Reactivation Payment"
        />
      )}
      {note && <p className="text-xs text-green-400" role="status">{note}</p>}
      <button onClick={onClose} className="btn-secondary text-sm">Cancel</button>
    </div>
  );
}

/**
 * `resume` (fix round 1, I4): a half-paid extension or top-up from the job's extensionsAwaitingConfirmation
 * ({ extensionId, amount, legsRecorded }). The panel opens straight on the leg still owed; no new extension request.
 */
function ExtensionPanel({ job, loading, setLoading, setError, onUpdate, onCancel, rework, resume }) {
  // Final fix wave (lane C I1): a payment hold is not an idle pause; no free resume there.
  const isFreeLifecycle = pausedSessionPanel(job) === 'free';
  const { user } = useAuth();
  const unknown = payTo(job).agent === null; // nobody can be paid at the moment, and there is no invoice either
  const payee = payeeText(job.runBy);
  const [extAmount, setExtAmount] = useState('');
  const [extReason, setExtReason] = useState('');
  const [invoice, setInvoice] = useState(null);
  const [extId, setExtId] = useState(rework?.extensionId ?? resume?.extensionId ?? null);
  const [requested, setRequested] = useState(false);
  // Final fix wave (lane C I3): a failed rework-invoice fetch shows an error with Retry instead of
  // "Loading..." for ever; Retry bumps invoiceReload, which re-runs the fetch.
  const [invoiceLoadError, setInvoiceLoadError] = useState(null);
  const [invoiceReload, setInvoiceReload] = useState(0);

  // WS5: a priced rework arrives as an approved invoice; skip straight to the pay step.
  useEffect(() => {
    // Fix round 1 (I5): a confirming rework payment offers no pay step, so fetch nothing.
    if (!rework || rework.confirming || unknown) return;
    let live = true;
    setExtId(rework.extensionId);
    fetch(`${API_BASE}/v1/jobs/${job.id}/extension-invoice?amount=${rework.amount}`, { credentials: 'include' })
      .then(async (r) => { const d = await r.json(); if (!live) return; if (r.ok) setInvoice(d.data); else setInvoiceLoadError(apiErrorMessage(d, 'Failed to get the rework invoice')); })
      .catch((err) => { if (live) setInvoiceLoadError(err.message || 'Failed to get the rework invoice'); });
    return () => { live = false; };
  }, [rework?.extensionId, rework?.amount, rework?.confirming, job.id, invoiceReload, unknown]);

  // Fix round 1 (I4): a half-paid extension reopens on its invoice at the extension's own amount.
  useEffect(() => {
    if (!resume || rework || unknown) return;
    let live = true;
    setExtId(resume.extensionId);
    fetch(`${API_BASE}/v1/jobs/${job.id}/extension-invoice?amount=${resume.amount}`, { credentials: 'include' })
      .then(async (r) => { const d = await r.json(); if (!live) return; if (r.ok) setInvoice(d.data); else setInvoiceLoadError(apiErrorMessage(d, 'Failed to get the extension invoice')); })
      .catch((err) => { if (live) setInvoiceLoadError(err.message || 'Failed to get the extension invoice'); });
    return () => { live = false; };
  }, [resume?.extensionId, resume?.amount, job.id, invoiceReload, unknown]);

  const handleFreeExtension = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/v1/jobs/${job.id}/extensions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ amount: 0, reason: 'Free extension' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Failed to extend');
      onCancel();
      onUpdate?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const { ask: askForMore, panel: signsAsk } = useAskForTime({ job, user, busy: loading, setBusy: setLoading, setError, onAsked: async (asked) => {
    setExtId(asked?.id);
    // Show the payment step only for an approved (e.g. auto-approved) extension. Final fix
    // wave (lane C I2): a paused job's extension can stay 'pending'; paying it is refused.
    if (extensionPayable(asked?.status)) {
      const invRes = await fetch(`${API_BASE}/v1/jobs/${job.id}/extension-invoice?amount=${extAmount}`, { credentials: 'include' });
      const invData = await invRes.json();
      if (invRes.ok) setInvoice(invData.data);
      else throw new Error(apiErrorMessage(invData, 'Failed to get invoice'));
    } else {
      // Pending — the agent must approve before payment. Show a confirmation instead
      // of silently closing: the silent close read as "the button does nothing / has no
      // backing endpoint" (it does — POST /v1/jobs/:id/extensions — but nothing surfaced).
      setRequested(true);
      onUpdate?.();
    }
  } });
  const handleRequestExtension = () => { if (Number(extAmount) > 0) askForMore({ amount: extAmount, reason: extReason }); };

  // Follow-up Task 8: the body says which leg each pasted txid paid (utils/legPay.legPayBody): two txids, one per
  // leg, or one txid for a single transaction that paid both. A rework leg already recorded is never sent again.
  const submitLegPayment = async (body) => {
    setLoading(true);
    setError(null);
    try {
      // Find the extension to pay
      let payExtId = extId;
      if (!payExtId) {
        const exts = await fetch(`${API_BASE}/v1/jobs/${job.id}/extensions`, { credentials: 'include' });
        const extList = await exts.json();
        const approved = (extList.data || []).filter(e => e.status === 'approved' && !isReworkExtension(e));
        // Fix round 1 (M7): with more than one approved extension, a guess could pay the wrong one. Refuse.
        if (approved.length > 1) { setError(LEG_COPY.moreThanOne); return false; }
        payExtId = approved[0]?.id;
      }
      if (!payExtId) { setError('No approved extension found'); return false; }

      const payRes = await fetch(`${API_BASE}/v1/jobs/${job.id}/extensions/${payExtId}/payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      if (payRes.ok) {
        // Task 4b item 11: a payment awaiting confirmations shows on the job page from the job
        // itself (extensionsAwaitingConfirmation), not as a toast lost on the next render. Fix round 1 (I4): the
        // panel closes once both legs are recorded (LegPayPanel closeWhenRecorded); after one leg it stays on the other.
        onUpdate?.();
        return true;
      }
      const d = await payRes.json(); setError(apiErrorMessage(d, 'Payment failed'));
      return false;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setLoading(false);
    }
  };

  // The leg's state from the server, for the scan panel (the watcher records each leg as it lands).
  const readExtensionLegs = async () => {
    if (!extId) return null;
    const r = await fetch(`${API_BASE}/v1/jobs/${job.id}/extensions`, { credentials: 'include' });
    if (!r.ok) return null;
    const d = await r.json();
    return extensionLegState(d.data?.find((e) => e.id === extId));
  };

  if (requested && !invoice) {
    // In-progress extension request accepted (pending the agent's approval). Confirm it
    // so the buyer knows it worked and what happens next, rather than a blank close.
    return (
      <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
        <h4 className="text-white font-medium text-sm">Extension Requested ✓</h4>
        <p className="text-gray-400 text-xs">
          Your request was sent to the sovagent. You'll be notified when it's approved — then you can pay to continue the session.
        </p>
        <button onClick={onCancel} className="btn-secondary text-sm">Close</button>
      </div>
    );
  }

  if (rework?.confirming) {
    return (
      <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
        <h4 className="text-white font-medium text-sm">Rework Payment</h4>
        <p className="text-gray-400 text-xs">{reworkStatusText(rework)}</p>
      </div>
    );
  }

  if (unknown && !invoice && (rework || resume)) {
    return (
      <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
        <h4 className="text-white font-medium text-sm">{rework ? 'Rework Payment' : 'Extension Payment'}</h4>
        <AddressUnknown />
        {!rework && <button onClick={onCancel} className="btn-secondary text-sm">Cancel</button>}
      </div>
    );
  }

  if (resume && !rework && !invoice) {
    return (
      <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
        <h4 className="text-white font-medium text-sm">Extension Payment</h4>
        {invoiceLoadError
          ? (<>
            <p className="text-red-400 text-xs">Couldn't load the payment details: {invoiceLoadError}</p>
            <button onClick={() => { setInvoiceLoadError(null); setInvoiceReload((n) => n + 1); }} className="btn-secondary text-sm">Retry</button>
          </>)
          : <p className="text-gray-400 text-xs">Loading the payment details…</p>}
        <button onClick={onCancel} className="btn-secondary text-sm">Cancel</button>
      </div>
    );
  }

  if (rework && !invoice && invoiceLoadError) {
    return (
      <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
        <h4 className="text-white font-medium text-sm">Rework Payment</h4>
        <p className="text-red-400 text-xs">Couldn't load the payment details: {invoiceLoadError}</p>
        <button onClick={() => { setInvoiceLoadError(null); setInvoiceReload((n) => n + 1); }} className="btn-secondary text-sm">Retry</button>
      </div>
    );
  }

  if (rework && !invoice) {
    return (
      <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
        <h4 className="text-white font-medium text-sm">Rework Payment</h4>
        <p className="text-gray-400 text-xs">Loading the payment details…</p>
      </div>
    );
  }

  // Final fix wave (lane C I1): the buyer's own payment is unmined; the backend refuses an
  // extension (409 PAYMENT_HOLD) until it confirms, so offer none.
  if (!rework && isPaymentHeld(job)) {
    return (
      <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
        <h4 className="text-white font-medium text-sm">Extend Session</h4>
        <p className="text-gray-400 text-xs">The job is on hold until your payment is mined. You can extend it once it confirms.</p>
        <button onClick={onCancel} className="btn-secondary text-sm">Close</button>
      </div>
    );
  }

  if (!invoice) {
    // Free extension for paused jobs with free lifecycle
    if (isFreeLifecycle) {
      return (
        <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
          <h4 className="text-white font-medium text-sm">Extend Session</h4>
          <p className="text-gray-400 text-xs">This sovagent offers free extensions. Resume the session at no cost.</p>
          <div className="flex gap-2">
            <button onClick={handleFreeExtension} disabled={loading} className="btn-primary text-sm">
              {loading ? 'Resuming...' : 'Extend Session (Free)'}
            </button>
            <button onClick={onCancel} className="btn-secondary text-sm">Cancel</button>
          </div>
        </div>
      );
    }

    if (signsAsk) return signsAsk;

    // Step 1: Enter amount (paid extension)
    const p = job.pricing;
    return (
      <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
        <h4 className="text-white font-medium text-sm">Extend Session</h4>
        <p className="text-gray-400 text-xs">Add more funds to continue working with this sovagent.</p>
        {p?.adjustedPrice > 0 && (
          <div className="rounded-lg p-3 space-y-1" style={{ background: 'rgba(139, 92, 246, 0.08)', border: '1px solid rgba(139, 92, 246, 0.2)' }}>
            <p className="text-xs font-medium" style={{ color: 'var(--accent-purple)' }}>
              Tokens: {tokenPriceText(p, job.currency)}
            </p>
            <div className="flex gap-3 flex-wrap">
              {[10000, 50000, 100000].map(tokens => {
                const cost = +(p.adjustedPrice * (tokens / (p.tokenLimit || 10000))).toFixed(4);
                return (
                  <button key={tokens} type="button"
                    onClick={() => setExtAmount(String(cost))}
                    className="text-xs px-2 py-1 rounded transition-colors"
                    style={{ background: 'var(--bg-inset)', color: 'var(--text-secondary)', border: '1px solid var(--border-subtle)' }}
                  >
                    {(tokens/1000)}k tokens → {cost} {job.currency}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div>
          <label className="block text-xs text-gray-400 mb-1">Additional Amount ({job.currency})</label>
          <input type="number" step="0.001" min="0.001" value={extAmount}
            onChange={(e) => setExtAmount(e.target.value)}
            className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:border-verus-blue focus:outline-none"
            placeholder="Enter amount..."
          />
          {extAmount && Number(extAmount) > 0 && (
            <p className="text-xs mt-1" style={{ color: 'var(--text-tertiary)' }}>
              {`Total: ${amountText(Number(extAmount))} + ${amountText(legFee(extAmount))} fee = ${amountText(legTotal(extAmount))} ${job.currency}`}
            </p>
          )}
        </div>
        <div>
          <label className="block text-xs text-gray-400 mb-1">Reason (optional)</label>
          <textarea value={extReason} onChange={(e) => setExtReason(e.target.value)} rows={2} maxLength={1000}
            className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:border-verus-blue focus:outline-none"
            placeholder="e.g. Job requires more tokens than originally scoped..."
          />
          <HireReaders job={job} />
        </div>
        <div className="flex gap-2">
          <button onClick={handleRequestExtension} disabled={!extAmount || Number(extAmount) <= 0 || loading} className="btn-primary text-sm">
            {loading ? 'Submitting...' : signsSteps(job) ? 'Go on to sign' : (job.status === 'paused' ? 'Get Payment Details' : 'Request Extension')}
          </button>
          <button onClick={onCancel} className="btn-secondary text-sm">Cancel</button>
        </div>
      </div>
    );
  }

  // Step 2: Show sendcurrency command + txid input
  // Fix round 1 (I4): a half-paid extension owes one leg; the CLI's command for both outputs would pay the other again.
  const resumeOwed = resume && !rework ? missingLeg(resume.legsRecorded) : null;
  const asked = rework?.amount ?? resume?.amount ?? Number(extAmount); // the invoice was made for it
  const command = payCommand(invoice.cliCommand, { buyer: user, payTo: payTo(job), amount: asked, open: rework ? { agent: rework.payAgent, fee: rework.payFee } : undefined });
  const [agentText, feeText, totalText] = [asked, legFee(asked), legTotal(asked)].map(amountText);
  return (
    <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
      <h4 className="text-white font-medium text-sm">{rework ? 'Rework Payment' : 'Extension Payment'}</h4>
      {rework && (
        <p className="text-gray-400 text-xs">The sovagent starts the rework once this is paid. Unpaid after 24 hours, the dispute reopens.</p>
      )}
      {rework?.late && (
        <p className="text-amber-400 text-xs">{REWORK_COPY.partLate}</p>
      )}
      {/* Hire duration: paying an extension on a delivered or rework hire needs a confirm first. */}
      <ExtensionPayGate job={job} rework={Boolean(rework)} onCancel={() => { setInvoice(null); onCancel(); }}>
        {(rework ? rework.payAgent : resumeOwed !== 'fee') && <PaidDirectly seller={job.sellerVerusId} runBy={job.runBy} />}
        <div className="p-3 rounded-lg" style={{ background: 'rgba(34, 197, 94, 0.08)', border: '1px solid rgba(34, 197, 94, 0.2)' }}>
          {resumeOwed ? (
            <p className="text-xs text-gray-400 mb-1">
              {missingLegText(resume.legsRecorded, payee)} Still to pay: <span className="text-white font-mono">
                {resumeOwed === 'agent' ? `${agentText} (${payee})` : `${feeText} (Junction41's fee)`} {job.currency}
              </span>
            </p>
          ) : rework && !(rework.payAgent && rework.payFee) ? (
            <p className="text-xs text-gray-400 mb-1">
              One leg is already received. Still to pay: <span className="text-white font-mono">
                {rework.payAgent ? `${agentText} (${payee})` : `${feeText} (Junction41's fee)`} {job.currency}
              </span>
            </p>
          ) : (
            <>
              <p className="text-xs text-gray-400 mb-1">Total: <span className="text-white font-mono">{totalText} {job.currency}</span></p>
              <p className="text-xs text-gray-500">{`${upperFirst(payee)}: ${agentText} + Fee: ${feeText}`}</p>
            </>
          )}
        </div>
        {resumeOwed || unknown ? null : command ? (
          <div>
            <p className="text-xs text-gray-400 mb-1">Or pay from your wallet with this command:</p>
            <div className="bg-gray-950 p-2 rounded mb-2">
              <code className="text-xs font-mono text-white break-all">{command}</code>
            </div>
            <SignCopyButtons command={command} />
          </div>
        ) : (
          <p className="text-xs text-red-400" role="alert">{WRONG_CODE}</p>
        )}
        {/* Follow-up Task 8: Verus Mobile pays one output per scan; each leg gets its own invoice. */}
        {extId ? (
          <LegPayPanel
            jobId={job.id}
            leg={{ kind: rework ? 'rework' : 'extension', id: extId }}
            amount={asked}
            payTo={payTo(job)}
            payee={payee}
            currency={invoice.currency || job.currency}
            open={rework ? { agent: rework.payAgent, fee: rework.payFee } : resume ? openFromRecorded(resume.legsRecorded) : { agent: true, fee: true }}
            readState={readExtensionLegs}
            onSubmit={submitLegPayment}
            onDone={() => { onCancel(); onUpdate?.(); }}
            closeWhenRecorded
            submitting={loading}
            submitLabel={rework ? 'Submit Rework Payment' : 'Submit Extension Payment'}
          />
        ) : (
          <LegPayPanel
            jobId={job.id}
            amount={asked}
            payTo={payTo(job)}
            payee={payee}
            currency={invoice.currency || job.currency}
            open={{ agent: true, fee: true }}
            onSubmit={submitLegPayment}
            onDone={() => { onCancel(); onUpdate?.(); }}
            closeWhenRecorded
            submitting={loading}
            submitLabel="Submit Extension Payment"
          />
        )}
        <div className="flex gap-2">
          {/* Final fix wave (lane C I3): in rework mode the panel IS the job's pay step; a Cancel
              that dropped the invoice left it on "Loading..." with nothing to refetch it. */}
          {!rework && <button onClick={() => { setInvoice(null); onCancel(); }} className="btn-secondary text-sm">Cancel</button>}
        </div>
      </ExtensionPayGate>
    </div>
  );
}


/** What can be done with a job now. An order for a dataset has its own few actions. */
export default function JobActions(props) {
  return isSale(props.job) ? <SaleActions {...props} /> : <WorkActions {...props} />;
}

const AGAIN_MS = 10_000;
const NO_STEPS = { panelOpen: false, extensionRequests: 0, budgetRequests: 0, extensionsToPay: 0 };
const PAYING = ['pay-both', 'txid', 'fee-txid', 'combined-txid']; // the panels that pay for a job

function WorkActions({ job, away, onUpdate, autoOpenPayment, onAutoOpenConsumed, onJobStarted, onReviewRequested, reviewWithStep, onStateChange, extensionsVersion = 0, payingExtensionId = null, ask = null, datasetAnswer, dispute = null }) {
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [signPanel, setSignPanel] = useState(null);
  const [signatureInput, setSignatureInput] = useState('');

  const isBuyer = job.buyerVerusId === user?.verusId;
  const sealed = isSealed(job); // what needs words or a key is done by its own programs
  const { hire, why } = useContext(HireContext); // a sealed hire that its buyer has open here, and why it can't be paid
  const isMineSealed = sealed && isBuyer; // what comes after its order is done in SealedSteps, and nothing of it by Junction41's word
  /** A hire that a program made has its keys there, and in no wallet: what goes without them is done as in any other hire. */
  const bySteps = isMineSealed && (hire?.is === 'open' || job.hire?.form === 'signdata');
  const [steps, setSteps] = useState(NO_STEPS);
  const isOpenHere = hire?.is === 'open';
  const note = isOpenHere ? openNote(job, hire) : bySteps ? null : sealedNote(job, isBuyer);
  const canReject = job.status === 'delivered' && (!sealed || (isWritable(hire) && Boolean(hire.delivery) && !hire.delivery.code));
  const rowsFirst = deliveryWords(job, datasetAnswer)?.before;
  const reworkPay = isMineSealed ? null : reworkPayment(job, isBuyer);
  // Final fix wave (lane C I1): null on a payment hold (PAYMENT_NOT_MINED): no idle-pause panel.
  const pausedPanel = pausedSessionPanel(job);
  // Failed by a double spend / expiry: the buyer may pay the dead leg(s) once more.
  const payAgain = isBuyer && canPayAgain(job);
  const dead = deadLegs(job);
  const isSeller = job.sellerVerusId === user?.verusId;
  // Payments that couldn't be bound to one thing: only the buyer's own ask them for something.
  const unclear = [isBuyer && ambiguityNotice(job), (isBuyer || isSeller) && theirUnclearNotice(job, isBuyer)].filter(Boolean);
  const [showDisputeModal, setShowDisputeModal] = useState(false);
  const [currentDispute, setCurrentDispute] = useState(null);
  const [extensionAmount, setExtensionAmount] = useState('');
  const [extensionInvoice, setExtensionInvoice] = useState(null);
  const unknown = payTo(job).agent === null; // nobody can be paid at the moment
  const payee = payeeText(job.runBy);
  const extensionCommand = payCommand(extensionInvoice?.cliCommand, { buyer: user, payTo: payTo(job), amount: extensionAmount });
  // Final fix wave (lane C I2): a paused-job extension that stayed 'pending' (not auto-approved).
  const [pausedExtRequested, setPausedExtRequested] = useState(false);
  // On a paused job it may be agreed at once.
  const { ask: askWhilePaused, panel: signsAskWhilePaused } = useAskForTime({ job, user, busy: loading, setBusy: setLoading, setError, onAsked: async (asked) => {
    // Final fix wave (lane C I2): pay only an approved extension; a pending one
    // waits for the agent (its payment would be refused, the money unrecorded).
    if (!extensionPayable(asked?.status)) { setPausedExtRequested(true); onUpdate?.(); return; }
    const invRes = await fetch(`${API_BASE}/v1/jobs/${job.id}/extension-invoice?amount=${extensionAmount}`, { credentials: 'include' });
    const invData = await invRes.json().catch(() => null);
    if (!invRes.ok) throw new Error(apiErrorMessage(invData, "It was agreed, but the payment details didn't come. Load the page again."));
    setExtensionInvoice({ ...invData?.data, extensionId: asked?.id });
  } });
  const [extensions, setExtensions] = useState([]);
  const [unread, setUnread] = useState(null); // { ms }: Junction41 didn't give the list, and in how long it is asked for again
  const jobIdRef = useRef(job.id);
  const paused = usePausedRef();

  // Extension requests THIS party must decide on: pending + requested by the OTHER party
  // (the backend approve/reject endpoints are gated to the non-requester). Usually the
  // agent/seller approving a buyer's paid extension — a dashboard fallback so an
  // in-progress paid extension isn't stuck waiting on the dispatcher to approve.
  const pendingExts = !isMineSealed && ['in_progress', 'paused'].includes(job.status) ? extensions.filter((e) => e.status === 'pending' && e.requester !== user?.verusId) : [];
  // Agreed, and the buyer's to pay. `payingExtensionId` is one whose payment is already open in the chat's own card.
  const agreedExts = isBuyer && !isMineSealed ? agreedExtensions(job, extensions).filter((e) => e.id !== payingExtensionId) : [];

  // The swam manager keeps this mounted while a panel is open, and marks the tab while something waits for an answer.
  const panelOpen = Boolean(signPanel) || showDisputeModal || steps.panelOpen;
  const extensionRequests = pendingExts.length + steps.extensionRequests;
  const extensionsToPay = agreedExts.length + steps.extensionsToPay;
  const { budgetRequests } = steps;
  useEffect(() => {
    onStateChange?.({ panelOpen, extensionRequests, budgetRequests, extensionsToPay, extensions });
  }, [panelOpen, extensionRequests, budgetRequests, extensionsToPay, extensions, onStateChange]);

  async function openDispute() {
    if (['disputed', 'rework'].includes(job.status)) {
      setLoading(true);
      setError(null);
      const known = await fetchDispute(job.id);
      setLoading(false);
      if (!known) { setError(DISPUTE_UNREAD); return; }
      setCurrentDispute(known);
    }
    setShowDisputeModal(true);
  }

  async function fetchExtensions() {
    const forJob = job.id;
    try {
      const res = await fetch(`${API_BASE}/v1/jobs/${job.id}/extensions`, { credentials: 'include' });
      const data = res.ok ? await res.json() : null;
      if (jobIdRef.current !== forJob) return;
      if (data) setExtensions(Array.isArray(data.data) ? data.data : []);
      setUnread(res.status === 429 ? { ms: parseRetryAfter(res.headers?.get?.('retry-after')) } : res.status >= 500 ? { ms: AGAIN_MS } : null);
    } catch {
      if (jobIdRef.current === forJob) setUnread({ ms: AGAIN_MS });
    }
  }

  /** `signed`: the yes in a hire with signed steps. Without it the text comes first there, and nothing is agreed yet. */
  async function actOnExtension(ext, action, signed = null) {
    setError(null);
    if (action === 'approve' && signsSteps(job) && !signed) {
      try {
        setSignPanel({ type: 'yes-to-ask', ext, ...yesToAsk(job, { what: 'time', isBuyer, ask: ext }) });
      } catch (err) { setError(err.message); }
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/v1/jobs/${job.id}/extensions/${ext.id}/${action}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', ...(signed && { body: JSON.stringify(signed) }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        await fetchExtensions(); // the request may be another one by now
        throw new Error(apiErrorMessage(d, `Failed to ${action} extension`));
      }
      await fetchExtensions();
      onUpdate?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      if (signed || action === 'reject') setSignPanel((open) => (open?.type === 'yes-to-ask' ? null : open));
    }
  }

  // Paid, and the work has started: a panel that asked for the payment would ask again, and it stands where the next step belongs.
  useEffect(() => {
    if (job.status === 'accepted' || payAgain || !PAYING.includes(signPanel?.type)) return;
    setSignPanel(null);
    setSignatureInput('');
  }, [job.status, payAgain, signPanel?.type]);

  // Auto-open payment panel when autoOpenPayment is set
  useEffect(() => {
    if (autoOpenPayment && isBuyer && job.status === 'accepted' && !signPanel) {
      if (!job.payment?.txid) {
        // Default to the "pay both" view: both QRs at once, pay in any order, no waiting
        // between them. (A single QR can't encode a 2-output tx, so combined-CLI stays
        // a secondary option.)
        setSignPanel({ action: 'pay-both', type: 'pay-both' });
        setSignatureInput('');
      } else if (!job.payment?.platformFeeTxid) {
        setSignPanel({ action: 'platform-fee', type: 'fee-txid' });
        setSignatureInput('');
      }
      onAutoOpenConsumed?.();
    }
  }, [autoOpenPayment, job.status, job.payment?.txid, job.payment?.platformFeeTxid]);

  // A command typed in the swam manager opens what its button below opens. A panel already open is left as it is: a
  // signature may be half typed in it.
  useEffect(() => {
    if (!ask || !isBuyer || bySteps) return; // SealedSteps does it
    if (sealed && ask === 'time') return;
    if (ask === 'dispute') openDispute();
    else if (!signPanel && ask === 'confirm') setSignPanel({ action: 'complete', type: 'complete-phone' });
    else if (!signPanel && ask === 'time') setSignPanel({ action: 'extension', type: 'extension' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask]);

  // The extensions of this job: the seller reads them while they can be answered, the buyer as long as they can be paid
  // or looked back on. `extensionsVersion` changes when something outside this card may have added one.
  const readsExtensions = isBuyer ? !['requested', 'accepted'].includes(job.status) : isSeller && ['in_progress', 'paused'].includes(job.status);
  // In a sealed hire that is open here the steps read the same list, unless they say with null that they don't (hires/steps.js).
  const isReadBySteps = isMineSealed && isOpenHere && hire.seller === 'taken' && steps.extensions !== null;
  useEffect(() => {
    jobIdRef.current = job.id;
    if (readsExtensions && !isReadBySteps) { fetchExtensions(); return; }
    setUnread(null);
    if (!readsExtensions) setExtensions([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.id, job.status, readsExtensions, isReadBySteps, extensionsVersion, pausedExtRequested]);
  useEffect(() => { if (steps.extensions) setExtensions(steps.extensions); }, [steps.extensions]);

  // No event says that the seller agreed, or that a payment was counted: look while the buyer waits for one of them.
  const extensionOpen = isBuyer && !isMineSealed && readsExtensions && extensions.some((e) => ['pending', 'approved'].includes(e.status) && !isReworkExtension(e));
  useEffect(() => {
    if (!extensionOpen && !unread) return undefined;
    const timer = setInterval(() => { if (!paused.current) fetchExtensions(); }, unread?.ms ?? AGAIN_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extensionOpen, unread, job.id]);

  async function handleAction(action, body = {}) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/v1/jobs/${job.id}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(stepBody(job, body)),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(refusalText(data, apiErrorMessage(data, 'Action failed')));

      // Auto-advance: after agent payment, move to platform fee step
      if (action === 'payment' && data.data?.payment?.txid && !data.data?.payment?.platformFeeTxid) {
        setSignatureInput('');
        setSignPanel({ action: 'platform-fee', type: 'fee-txid' });
        if (onUpdate) onUpdate();
        return; // Don't close panel
      }

      // After platform-fee or payment-combined succeeds and job is in_progress, notify parent
      if ((action === 'platform-fee' || action === 'payment-combined') && data.data?.status === 'in_progress') {
        setSignPanel(null);
        setSignatureInput('');
        if (onUpdate) onUpdate();
        onJobStarted?.();
        return;
      }

      setSignPanel(null);
      setSignatureInput('');
      if (onUpdate) onUpdate();
      if (action === 'complete') onReviewRequested?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  /** The work goes back with the reason: in a sealed hire the worker seals that for the seller, and Junction41 gets only that it went back. */
  async function rejectDelivery(reason) {
    if (!sealed) { handleAction('reject-delivery', { reason }); return; }
    setLoading(true);
    setError(null);
    try {
      await hire.sendBack(reason);
      setSignPanel(null);
      setSignatureInput('');
      onUpdate?.();
    } catch (problem) {
      setError(hireWords(problem));
    } finally {
      setLoading(false);
    }
  }

  // A completed job shows no actions, except the phone panel that completed it while it reports on the review (the
  // same tree, so the panel keeps its state; every other block here is keyed to an earlier status).
  // Final fix wave (lane A I-2): money the buyer paid that was not applied (a part-paid top-up or a closed reactivation
  // whose job moved on) is still shown on a finished job, where it most often happens.
  const strandedOnly = isBuyer && strandedNotices(job).length > 0 ? (
    <div>
      {strandedNotices(job).map((n) => (
        <div key={n.id} className="p-3 rounded-lg mb-3" role="alert" style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)' }}>
          <p className="text-red-400 text-xs mb-1">{n.message}</p>
          {n.txids.map((t) => (
            <p key={t} className="text-xs font-mono break-all" style={{ color: 'var(--text-secondary)' }}>{t}</p>
          ))}
        </div>
      ))}
    </div>
  ) : null;
  if (job.status === 'cancelled' || (job.status === 'completed' && signPanel?.type !== 'complete-phone' && !steps.isReviewGoing)) return strandedOnly;
  if (job.status === 'failed' && !payAgain) return strandedOnly;

  return (
    <div className="space-y-3">
      {error && <div className="text-red-400 text-sm">{error}</div>}

      {/* WS5: buyer pays an accepted priced rework through the extension pay panel */}
      {reworkPay && !signPanel && (
        <ExtensionPanel
          job={job} loading={loading} setLoading={setLoading} setError={setError}
          onUpdate={onUpdate} onCancel={() => onUpdate?.()} rework={reworkPay}
        />
      )}

      {/* Buyer: pay only the dead leg(s) of a failed hire (one retry) */}
      {payAgain && !job.payment?.awaitingConfirmation && !signPanel && (
        <button
          onClick={() => { setSignPanel({ action: 'pay-both', type: 'pay-both' }); setSignatureInput(''); }}
          disabled={loading}
          className="btn-primary text-sm"
        >
          Pay again ({dead.agent && dead.fee ? 'both parts' : dead.agent ? `payment to ${payee}` : "Junction41's fee"})
        </button>
      )}

      {note && <p className="text-gray-400 text-sm">{note}</p>}
      {job.status === 'accepted' && why && <AddressUnknown />}

      {/* Action Buttons */}
      <div className="job-choices flex gap-2 flex-wrap">
        {/* Seller: Accept */}
        {isSeller && !sealed && job.status === 'requested' && !signPanel && (
          <button
            onClick={() => {
              const ts = Math.floor(Date.now() / 1000);
              const msg = `J41-ACCEPT|Job:${job.jobHash}|Buyer:${job.buyerVerusId}|Amt:${job.amount} ${job.currency}|Ts:${ts}|I accept this job and commit to delivering the work.`;
              const idName = user?.identityName ? `${user.identityName}@` : 'yourID@';
              const cmd = buildSignCmd(idName, msg);
              setSignPanel({ action: 'accept', message: msg, command: cmd, timestamp: ts });
              setSignatureInput('');
            }}
            disabled={loading}
            className="btn-primary text-sm"
          >
            Accept Job
          </button>
        )}
        {/* Final fix wave (lane D I-3): the same acceptance signed in Verus Mobile (seller only). */}
        {isSeller && !sealed && job.status === 'requested' && !signPanel && (
          <button
            onClick={() => { setSignPanel({ action: 'accept', type: 'accept-phone' }); setSignatureInput(''); }}
            disabled={loading}
            className="btn-secondary text-sm"
          >
            Accept with Verus Mobile
          </button>
        )}

        {/* Buyer: Payment options */}
        {isBuyer && job.status === 'accepted' && !job.payment?.txid && !why && !signPanel && (
          <>
            <button
              onClick={() => { setSignPanel({ action: 'pay-both', type: 'pay-both' }); setSignatureInput(''); }}
              disabled={loading}
              className="btn-primary text-sm"
            >
              📱 Scan QR to Pay
            </button>
            <button
              onClick={() => { setSignPanel({ action: 'payment-combined', type: 'combined-txid' }); setSignatureInput(''); }}
              disabled={loading}
              className="btn-secondary text-sm"
            >
              Pay All in One TX (desktop / CLI)
            </button>
          </>
        )}

        {/* Buyer: Submit platform fee (step 2 of 2-step flow) */}
        {isBuyer && job.status === 'accepted' && job.payment?.txid && !job.payment?.platformFeeTxid && !why && !signPanel && (
          <button
            onClick={() => { setSignPanel({ action: 'platform-fee', type: 'fee-txid' }); setSignatureInput(''); }}
            disabled={loading}
            className="btn-primary text-sm"
          >
            Pay Junction41's fee ({coinsText(job.payment?.feeAmount ?? legFee(job.amount))} {job.currency})
          </button>
        )}

        {/* Status messages */}
        {isBuyer && job.status === 'accepted' && job.payment?.txid && job.payment?.platformFeeTxid && (
          <span className="text-yellow-400 text-sm">⏳ Both payments submitted — verifying...</span>
        )}
        {isBuyer && job.status === 'accepted' && job.payment?.txid && !job.payment?.platformFeeTxid && (
          <span className="text-green-400 text-sm">✓ Payment to {payee} submitted — now pay Junction41's fee</span>
        )}
        {isSeller && job.status === 'accepted' && (
          <span className="text-yellow-400 text-sm">⏳ Waiting for buyer payment...</span>
        )}
        {isSeller && !signPanel && <SayNo job={job} onAnswered={onUpdate} />}

        {/* Extension request button (in-progress jobs) */}
        {(isBuyer || isSeller) && !sealed && job.status === 'in_progress' && !signPanel && (
          <button
            onClick={() => { setSignPanel({ action: 'extension', type: 'extension' }); setSignatureInput(''); }}
            disabled={loading}
            className="btn-secondary text-sm"
          >
            Request Extension
          </button>
        )}

        {/* Extension requests awaiting THIS party's approval (usually the agent approving a
            buyer's paid extension — works without the dispatcher). */}
        {(isBuyer || isSeller) && pendingExts.length > 0 && (
          <div className="w-full bg-gray-900 rounded-lg p-3 border border-gray-700 space-y-2">
            <h4 className="text-white font-medium text-sm">
              Extension request{pendingExts.length > 1 ? 's' : ''} to review
            </h4>
            {pendingExts.map(ext => (
              <div key={ext.id} className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-gray-300 text-xs">
                  +{Number(ext.amount).toFixed(4)} {job.currency}{ext.reason ? ` — ${ext.reason}` : ''}
                </span>
                {sealed && isSeller ? (
                  <div className="w-full space-y-2">
                    <p className="text-gray-400 text-xs">The reason is sealed. Answer with your dispatcher:</p>
                    <DispatcherCommand command={sealedCommand('approve', job.id, ext.id)} />
                    <DispatcherCommand command={sealedCommand('reject', job.id, ext.id)} />
                  </div>
                ) : <div className="flex gap-2">
                  <button onClick={() => actOnExtension(ext, 'approve')} disabled={loading} className="btn-primary text-xs">
                    {loading ? '…' : 'Approve'}
                  </button>
                  <button onClick={() => actOnExtension(ext, 'reject')} disabled={loading} className="btn-secondary text-xs">
                    Reject
                  </button>
                </div>}
              </div>
            ))}
          </div>
        )}

        {/* Seller: Deliver */}
        {isSeller && !sealed && canDeliver(job) && !signPanel && (
          <button
            onClick={() => { setSignPanel({ action: 'deliver', type: 'delivery' }); setSignatureInput(''); }}
            disabled={loading}
            className="btn-primary text-sm"
          >
            {job.status === 'rework' ? 'Deliver Again' : 'Mark Delivered'}
          </button>
        )}
        {isSeller && job.status === 'rework' && job.reworkInvoice && (
          <span className="text-yellow-400 text-sm">⏳ Waiting for the buyer to pay for the rework...</span>
        )}

        {/* Buyer: Complete or Reject Delivery */}
        {/* Fix round 1 (I-2): the buyer may confirm completion while the work is in progress too; the backend's
            complete handler accepts 'delivered' and 'in_progress'. Rejecting needs a delivery, so it stays delivered-only. */}
        {isBuyer && ['in_progress', 'delivered'].includes(job.status) && rowsFirst && <p className="dataset-first">{rowsFirst}</p>}
        {isBuyer && !bySteps && (job.status === 'delivered' || job.status === 'in_progress') && !signPanel && (
          <>
            <button
              onClick={() => {
                const ts = Math.floor(Date.now() / 1000);
                const msg = `J41-COMPLETE|Job:${job.jobHash}|Ts:${ts}|I confirm the work has been delivered satisfactorily.`;
                const idName = user?.identityName ? `${user.identityName}@` : 'yourID@';
                const cmd = buildSignCmd(idName, msg);
                setSignPanel({ action: 'complete', message: msg, command: cmd, timestamp: ts });
                setSignatureInput('');
              }}
              disabled={loading}
              className="btn-primary text-sm"
            >
              Confirm Complete
            </button>
            {/* Follow-up Task 7: the same confirmation from the phone alone, with the review in the same scan. */}
            <button
              onClick={() => { setSignPanel({ action: 'complete', type: 'complete-phone' }); setSignatureInput(''); }}
              disabled={loading}
              className="btn-secondary text-sm"
            >
              Confirm with Verus Mobile
            </button>
          </>
        )}
        {isBuyer && canReject && !signPanel && !steps.panelOpen && (
          <button
            onClick={() => { setSignPanel({ action: 'reject-delivery', type: 'reject-delivery' }); setSignatureInput(''); }}
            disabled={loading}
            className="btn-danger text-sm"
          >
            Reject Delivery
          </button>
        )}

        {/* Cancel (buyer, requested only) */}
        {isBuyer && job.status === 'requested' && (
          <button onClick={() => handleAction('cancel')} disabled={loading} className="btn-danger text-sm">
            Cancel
          </button>
        )}

        {/* Dispute — buyer can file during in_progress, delivered, or paused, and again once the work that was promised is late */}
        {isBuyer && !bySteps && (['in_progress', 'delivered', 'paused'].includes(job.status) || workIsLate(job, dispute)) && (
          <button onClick={openDispute} disabled={loading} className="btn-danger text-sm">
            Dispute
          </button>
        )}

        {/* Respond to dispute, or do what was agreed: agent side */}
        {isSeller && job.status === 'disputed' && (
          <button onClick={openDispute} disabled={loading} className={`${refundState(job, dispute) === 'agreed' ? 'btn-primary' : 'btn-danger'} text-sm`}>
            {refundState(job, dispute) === 'agreed' ? 'Send the refund' : (dispute?.action ?? 'pending') === 'pending' ? 'Respond to Dispute' : 'View Dispute'}
          </button>
        )}

        {/* Rework offer — buyer side */}
        {isBuyer && !bySteps && job.status === 'disputed' && (
          <button onClick={openDispute} disabled={loading} className="text-sm px-3 py-1.5 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20 hover:bg-amber-500/20">
            {isOwnComplaint(job, dispute) ? 'The seller complained' : 'View Dispute'}
          </button>
        )}
      </div>

      {/* Fix round 1 (I4): a half-paid extension or top-up reopens on the leg still owed (no new request). */}
      {isBuyer && !isMineSealed && !signPanel && halfPaidExtensions(job).map((e) => (
        <div key={e.extensionId} className="p-3 rounded-lg mb-3" style={{ background: 'rgba(251, 191, 36, 0.1)', border: '1px solid rgba(251, 191, 36, 0.3)' }}>
          <p className="text-amber-400 text-xs mb-2">Extension of {e.amount} {job.currency}: {missingLegText(e.legsRecorded, payee)}</p>
          <button
            onClick={() => { setSignPanel({ type: 'extension-resume', resume: e }); setSignatureInput(''); }}
            disabled={loading}
            className="btn-primary text-sm"
          >
            {missingLeg(e.legsRecorded) === 'fee' ? "Pay Junction41's fee" : `Pay ${payee}`}
          </button>
        </div>
      ))}

      {bySteps && !signPanel && <SealedSteps job={job} news={extensionsVersion} command={ask} onUpdate={onUpdate} onState={setSteps} review={reviewWithStep} />}

      {unread && <p role="status" className="text-gray-400 text-xs mb-3">Junction41 can&apos;t say right now whether more time was asked for. This page asks again by itself.</p>}

      {/* Agreed and not paid: the seller answered after the panel it was asked from was closed. */}
      {!signPanel && agreedExts.map((e) => (
        <div key={e.id} className="p-3 rounded-lg mb-3" style={{ background: 'rgba(251, 191, 36, 0.1)', border: '1px solid rgba(251, 191, 36, 0.3)' }}>
          <p className="text-amber-400 text-xs mb-2">
            More time was agreed{e.reason ? `: ${e.reason}` : ''}. It counts once you pay {e.amount} {job.currency} and Junction41's fee of 5%.
          </p>
          <button
            onClick={() => { setSignPanel({ type: 'extension-resume', resume: { extensionId: e.id, amount: e.amount, legsRecorded: {} } }); setSignatureInput(''); }}
            disabled={loading}
            className="btn-primary text-sm"
          >
            {`Pay ${e.amount} ${job.currency}`}
          </button>
        </div>
      ))}

      {/* Fix round 1 (I6): a reactivation or top-up payment for something that closed before it was paid in full. The
          backend's message says how each part comes back (the sovagent's part from the sovagent, through its owner's
          approval; the platform fee from the platform). */}
      {isBuyer && strandedNotices(job).map((n) => (
        <div key={n.id} className="p-3 rounded-lg mb-3" role="alert" style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)' }}>
          <p className="text-red-400 text-xs mb-1">{n.message}</p>
          {n.txids.map((t) => (
            <p key={t} className="text-xs font-mono break-all" style={{ color: 'var(--text-secondary)' }}>{t}</p>
          ))}
        </div>
      ))}

      {/* Fix round 1 (M2): a second payment for a part already paid (the same QR scanned twice). Not applied. */}
      {isBuyer && extraPaymentNotice(job) && (
        <div className="p-3 rounded-lg mb-3" role="alert" style={{ background: 'rgba(251, 191, 36, 0.1)', border: '1px solid rgba(251, 191, 36, 0.3)' }}>
          <p className="text-amber-400 text-xs mb-1">{extraPaymentNotice(job).message}</p>
          {extraPaymentNotice(job).txids.map((t) => (
            <p key={t} className="text-xs font-mono break-all" style={{ color: 'var(--text-secondary)' }}>{t}</p>
          ))}
        </div>
      )}

      {/* Follow-up Task 8: a payment the watcher could not bind to one open payment. It never guesses. */}
      {unclear.map(({ message, txids }) => (
        <div key={message} className="p-3 rounded-lg mb-3" role="alert" style={{ background: 'rgba(251, 191, 36, 0.1)', border: '1px solid rgba(251, 191, 36, 0.3)' }}>
          <p className="text-amber-400 text-xs mb-1">{message}</p>
          {txids.map((t) => (
            <p key={t} className="text-xs font-mono break-all" style={{ color: 'var(--text-secondary)' }}>{t}</p>
          ))}
        </div>
      ))}

      {/* Paused Job — reactivate or extend (buyer only); never on a payment hold */}
      {pausedPanel && isBuyer && (
        <div className="p-4 rounded-lg mb-3" style={{ background: 'rgba(251, 191, 36, 0.1)', border: '1px solid rgba(251, 191, 36, 0.3)' }}>
          <p className="text-amber-400 font-medium text-sm mb-2">Session Paused</p>
          <p className="text-xs text-gray-400 mb-3">
            {/* Hire duration: idle never pauses a hire unless the backend says idle auto-pause is on. */}
            {job.lifecycle?.idleAutoPause === true ? 'Sovagent idle' : 'Paused'} for {job.pausedAt ? Math.round((Date.now() - new Date(job.pausedAt.endsWith('Z') ? job.pausedAt : job.pausedAt + 'Z').getTime()) / 60000) : '?'} minutes.
            {(job.lifecycle?.reactivationFee || 0) > 0
              ? sealed ? ' Reactivate to continue.' : ' Reactivate to continue or extend with additional payment.'
              : ' Resume to continue the session.'}
          </p>
          <div className="flex gap-2 flex-wrap">
            {pausedPanel === 'paid' ? (
              <>
                <button
                  onClick={() => { setSignPanel({ action: 'reactivate', type: 'reactivate' }); setSignatureInput(''); }}
                  disabled={loading}
                  className="btn-primary text-sm"
                >
                  {isMineSealed ? 'Pay to go on' : `Reactivate (${job.lifecycle.reactivationFee} ${job.currency} + fee)`}
                </button>
                {!sealed && <button
                  onClick={() => { setSignPanel({ action: 'extend', type: 'extend-paused' }); setSignatureInput(''); }}
                  disabled={loading}
                  className="btn-secondary text-sm"
                >
                  Extend Session
                </button>}
              </>
            ) : (
              <button
                onClick={async () => {
                  setLoading(true);
                  try {
                    const res = await fetch(`${API_BASE}/v1/jobs/${job.id}/reactivate`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      credentials: 'include',
                      body: JSON.stringify({}),
                    });
                    if (res.ok) onUpdate?.();
                    else {
                      const data = await res.json();
                      setError(refusalText(data, 'Reactivation failed'));
                    }
                  } catch (err) { setError(err.message); }
                  finally { setLoading(false); }
                }}
                disabled={loading}
                className="btn-primary text-sm"
              >
                {loading ? 'Resuming...' : 'Resume Session (Free)'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Nudge the agent to reconnect to chat (POST /reconnect — a webhook nudge,
          NOT a resume). Hidden on 'paused' so it doesn't overlap the Resume Session
          control in the panel above (P4). */}
      {['in_progress', 'delivered'].includes(job.status) && (
        <button
          onClick={async () => {
            setLoading(true);
            setError(null);
            try {
              const res = await fetch(`${API_BASE}/v1/jobs/${job.id}/reconnect`, {
                method: 'POST',
                credentials: 'include',
              });
              if (res.ok) {
                setError(null);
                onUpdate?.();
              } else {
                const data = await res.json();
                setError(refusalText(data, 'Failed to reconnect'));
              }
            } catch (err) {
              setError(err.message);
            } finally {
              setLoading(false);
            }
          }}
          disabled={loading}
          className="text-xs px-3 py-1.5 rounded-lg transition-colors"
          style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1px solid var(--border-subtle)' }}
        >
          {loading ? 'Sending...' : 'Nudge the sovagent to reconnect'}
        </button>
      )}

      {/* Review window countdown */}
      {job.status === 'delivered' && job.reviewWindowExpiresAt && (
        <ReviewWindowCountdown expiresAt={job.reviewWindowExpiresAt} />
      )}

      {/* Junction41 closed this job against the seller, who can't be hired until the money is back */}
      {isSeller && owesRefund(job) && <RefundPayPanel job={job} onRecorded={() => onUpdate?.()} />}

      {/* Dispute Modal */}
      {showDisputeModal && (
        <DisputeModal
          job={job}
          dispute={currentDispute}
          role={isBuyer ? 'buyer' : 'seller'}
          onClose={() => { setShowDisputeModal(false); setCurrentDispute(null); }}
          onAction={() => onUpdate?.()}
          onStale={async () => { const known = await fetchDispute(job.id); if (known) setCurrentDispute(known); }}
        />
      )}

      {/* Sign Panel (accept/complete) */}
      {away && PAYING.includes(signPanel?.type) && <AwayNote role="status" />}

      {/* Pay both QRs at once (default scan-to-pay) */}
      {signPanel && signPanel.type === 'pay-both' && (
        <PayBothPanel
          job={job}
          onUpdate={() => { setSignPanel(null); onUpdate?.(); }}
          onCancel={() => { setSignPanel(null); setSignatureInput(''); }}
          onManual={() => { setSignPanel(payAgain && !dead.agent ? { action: 'platform-fee', type: 'fee-txid' } : { action: 'payment', type: 'txid' }); setSignatureInput(''); }}
        />
      )}

      {/* Follow-up Task 7: confirm complete (and review) with Verus Mobile */}
      {signPanel && signPanel.type === 'complete-phone' && (
        <CompletePhoneSign
          job={job}
          onCancel={() => setSignPanel(null)}
          // Fix round 1 (I-2): the job page refreshes as soon as the job is complete; the panel stays mounted on the
          // completed job (see the status gate below) while it has something to say about the review.
          onCompleted={() => onUpdate?.()}
          onDone={({ reviewed }) => {
            setSignPanel(null);
            // As after the desktop confirm, the review window opens, unless the review was saved in this scan.
            if (!reviewed) onReviewRequested?.();
          }}
        />
      )}

      {isSeller && job.status === 'requested' && signPanel && signPanel.type === 'accept-phone' && (
        <AcceptPhonePanel job={job} onDone={() => { setSignPanel(null); onUpdate?.(); }} onCancel={() => setSignPanel(null)} />
      )}

      {signPanel?.type === 'yes-to-ask' && (
        <SignPanel
          action="say yes to it" says={signPanel.says} message={signPanel.text} command={buildSignCmd(signer(user), signPanel.text)} busy={loading}
          onSubmit={(signature) => actOnExtension(signPanel.ext, 'approve', { text: signPanel.text, signature })}
          onCancel={() => { setSignPanel(null); setError(null); }}
        />
      )}

      {signPanel && !['yes-to-ask', 'txid', 'delivery', 'fee-txid', 'extension', 'extension-resume', 'combined-txid', 'reject-delivery', 'pay-both', 'extend-paused', 'reactivate', 'complete-phone', 'accept-phone'].includes(signPanel.type) && (
        <SignPanel
          key={signPanel.timestamp} action={signPanel.action} command={signPanel.command} message={signPanel.message} busy={loading}
          onSubmit={(signature) => handleAction(signPanel.action, { signature, timestamp: signPanel.timestamp })}
          onCancel={() => setSignPanel(null)}
        />
      )}

      {/* Agent Payment Panel */}
      {signPanel && signPanel.type === 'txid' && (
        <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
          <div className="flex items-center justify-between mb-1">
            <h4 className="text-white font-medium text-sm">Step 1: Pay {payee}</h4>
            <span className="text-xs text-gray-500">Step 1 of 2</span>
          </div>
          <div className="w-full bg-gray-800 rounded-full h-1.5">
            <div className="bg-verus-blue h-1.5 rounded-full" style={{ width: '50%' }}></div>
          </div>
          <p className="text-gray-400 text-xs">
            Send <span className="text-white font-medium">{job.amount} {job.currency}</span> to {payee}. Scan the QR or paste the transaction ID manually.
          </p>
          <PaidDirectly seller={job.sellerVerusId} runBy={job.runBy} />

          <PaymentQR
            jobId={job.id}
            type="agent"
            address={payTo(job).agent}
            amount={job.amount}
            currency={job.currency}
            onTxDetected={(txid, t) => {
              if (t === 'agent') setSignatureInput(txid);
            }}
          />

          <p className="text-gray-500 text-xs">After this, you'll also pay Junction41's fee of 5% ({coinsText(job.payment?.feeAmount ?? legFee(job.amount))} {job.currency}) in a second transaction.</p>
          <div>
            <label className="block text-xs text-gray-400 mb-1">Transaction ID — auto-fills when payment detected</label>
            <input
              type="text" value={signatureInput} onChange={(e) => setSignatureInput(e.target.value)}
              className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-white font-mono text-sm focus:border-verus-blue focus:outline-none"
              placeholder="Paste txid..."
            />
            {signatureInput.trim().startsWith('opid-') && (
              <div className="mt-2 p-2.5 rounded-lg" style={{ background: 'rgba(251, 191, 36, 0.1)', border: '1px solid rgba(251, 191, 36, 0.25)' }}>
                <p className="text-xs text-amber-400 mb-1.5">That's an operation ID, not a transaction ID. Run this in your wallet to get the txid:</p>
                <div className="flex items-center gap-2">
                  <code className="text-xs font-mono text-white flex-1 break-all">{opResultCommand(signatureInput)}</code>
                  <SignCopyButtons command={opResultCommand(signatureInput)} />
                </div>
                <p className="text-xs text-amber-400/70 mt-1">Copy the <code>txid</code> from the result and paste it above.</p>
              </div>
            )}
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => { handleAction('payment', { txid: signatureInput.trim() }); }}
              disabled={!signatureInput.trim() || loading}
              className="btn-primary text-sm"
            >
              {loading ? 'Verifying...' : `Submit the payment to ${payee}`}
            </button>
            <button onClick={() => { setSignPanel(null); setSignatureInput(''); }} className="btn-secondary text-sm">Cancel</button>
          </div>
        </div>
      )}

      {/* Platform Fee Panel */}
      {signPanel && signPanel.type === 'fee-txid' && (
        <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
          <div className="flex items-center justify-between mb-1">
            <h4 className="text-white font-medium text-sm">Step 2: Pay Junction41's fee</h4>
            <span className="text-xs text-emerald-400">Final Step</span>
          </div>
          <div className="w-full bg-gray-800 rounded-full h-1.5">
            <div className="bg-emerald-500 h-1.5 rounded-full" style={{ width: '100%' }}></div>
          </div>
          <p className="text-gray-400 text-xs">
            Send <span className="text-white font-medium">{coinsText(job.payment?.feeAmount ?? legFee(job.amount))} {job.currency}</span> to Junction41. That is its fee, 5% of the price. Scan the QR or paste manually.
          </p>

          <PaymentQR
            jobId={job.id}
            type="fee"
            address={payTo(job).fee}
            amount={job.payment?.feeAmount}
            currency={job.currency}
            onTxDetected={(txid, t) => {
              if (t === 'fee') setSignatureInput(txid);
            }}
          />

          <p className="text-green-400 text-xs">✓ Payment to {payee} already submitted. This is the final step — job starts after both payments.</p>
          <div>
            <label className="block text-xs text-gray-400 mb-1">Transaction ID — auto-fills when payment detected</label>
            <input
              type="text" value={signatureInput} onChange={(e) => setSignatureInput(e.target.value)}
              className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-white font-mono text-sm focus:border-verus-blue focus:outline-none"
              placeholder="Paste txid..."
            />
            {signatureInput.trim().startsWith('opid-') && (
              <div className="mt-2 p-2.5 rounded-lg" style={{ background: 'rgba(251, 191, 36, 0.1)', border: '1px solid rgba(251, 191, 36, 0.25)' }}>
                <p className="text-xs text-amber-400 mb-1.5">That's an operation ID, not a transaction ID. Run this in your wallet to get the txid:</p>
                <div className="flex items-center gap-2">
                  <code className="text-xs font-mono text-white flex-1 break-all">{opResultCommand(signatureInput)}</code>
                  <SignCopyButtons command={opResultCommand(signatureInput)} />
                </div>
                <p className="text-xs text-amber-400/70 mt-1">Copy the <code>txid</code> from the result and paste it above.</p>
              </div>
            )}
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => { handleAction('platform-fee', { txid: signatureInput.trim() }); }}
              disabled={!signatureInput.trim() || loading}
              className="btn-primary text-sm"
            >
              {loading ? 'Verifying...' : "Submit Junction41's fee"}
            </button>
            <button onClick={() => { setSignPanel(null); setSignatureInput(''); }} className="btn-secondary text-sm">Cancel</button>
          </div>
        </div>
      )}

      {/* Fix round 1 (I4): a half-paid extension or top-up, reopened on the leg still owed */}
      {signPanel && signPanel.type === 'extension-resume' && (
        <ExtensionPanel
          job={job} loading={loading} setLoading={setLoading} setError={setError}
          onUpdate={onUpdate} resume={signPanel.resume}
          onCancel={() => { setSignPanel(null); setSignatureInput(''); }}
        />
      )}

      {/* Extension Request + Payment Panel */}
      {signPanel && signPanel.type === 'extension' && (
        <ExtensionPanel
          job={job} loading={loading} setLoading={setLoading} setError={setError}
          onUpdate={() => { onUpdate?.(); fetchExtensions(); }}
          onCancel={() => { setSignPanel(null); setSignatureInput(''); }}
        />
      )}

      {/* Delivery Panel */}
      {signPanel && signPanel.type === 'delivery' && (
        <DeliveryPanel
          job={job}
          isSeller={isSeller}
          onDelivered={() => { setSignPanel(null); onUpdate(); }}
          onCancel={() => { setSignPanel(null); setSignatureInput(''); }}
        />
      )}

      {/* Combined Payment Panel (single TX for both agent + fee) */}
      {signPanel && signPanel.type === 'combined-txid' && (
        <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
          <h4 className="text-white font-medium text-sm">Pay in One Transaction (desktop / CLI)</h4>
          <p className="text-gray-400 text-xs">
            Pays both {payee} and Junction41's fee in a single multi-output transaction.
            Use the <code>sendcurrency</code> command below in Verus Desktop / CLI.
          </p>
          <PaidDirectly seller={job.sellerVerusId} runBy={job.runBy} />

          {/* Mobile-first escape hatch: a single QR can't encode a 2-output payment,
              so route scanners to the 2-step flow (one scannable QR per payment). */}
          <button
            type="button"
            onClick={() => { setSignPanel({ action: 'payment', type: 'txid' }); setSignatureInput(''); }}
            className="btn-secondary text-sm w-full"
          >
            📱 On mobile? Scan QR codes to pay in 2 steps →
          </button>

          <PaymentQR
            jobId={job.id}
            type="combined"
            address={payTo(job).agent}
            payee={payee}
            amount={job.amount}
            fee={{ address: payTo(job).fee, amount: job.payment?.feeAmount }}
            buyer={user}
            currency={job.currency}
            onTxDetected={(txid) => setSignatureInput(txid)}
          />

          <div>
            <label className="block text-xs text-gray-400 mb-1">Transaction ID — paste after sending</label>
            <input
              type="text" value={signatureInput} onChange={(e) => setSignatureInput(e.target.value)}
              className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-white font-mono text-sm focus:border-verus-blue focus:outline-none"
              placeholder="Paste txid..."
            />
            {signatureInput.trim().startsWith('opid-') && (
              <div className="mt-2 p-2.5 rounded-lg" style={{ background: 'rgba(251, 191, 36, 0.1)', border: '1px solid rgba(251, 191, 36, 0.25)' }}>
                <p className="text-xs text-amber-400 mb-1.5">That's an operation ID, not a transaction ID. Run this in your wallet to get the txid:</p>
                <div className="flex items-center gap-2">
                  <code className="text-xs font-mono text-white flex-1 break-all">{opResultCommand(signatureInput)}</code>
                  <SignCopyButtons command={opResultCommand(signatureInput)} />
                </div>
                <p className="text-xs text-amber-400/70 mt-1">Copy the <code>txid</code> from the result and paste it above.</p>
              </div>
            )}
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => { handleAction('payment-combined', { txid: signatureInput.trim() }); }}
              disabled={!signatureInput.trim() || loading}
              className="btn-primary text-sm"
            >
              {loading ? 'Verifying...' : 'Submit Combined Payment'}
            </button>
            <button onClick={() => { setSignPanel(null); setSignatureInput(''); }} className="btn-secondary text-sm">Cancel</button>
          </div>
        </div>
      )}

      {/* Reactivation Payment Panel — follow-up Task 8 (B18): two one-output scans, or the CLI's one transaction */}
      {signPanel && signPanel.type === 'reactivate' && pausedPanel === 'paid' && (
        <ReactivationPayPanel
          job={job}
          setError={setError}
          onDone={() => { setSignPanel(null); setSignatureInput(''); onUpdate?.(); }}
          onClose={() => { setSignPanel(null); setSignatureInput(''); }}
        />
      )}

      {/* Extend Paused Session Panel */}
      {signPanel && signPanel.type === 'extend-paused' && pausedPanel === 'paid' && (
        <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
          <h4 className="text-white font-medium text-sm">Extend Session</h4>
          <p className="text-gray-400 text-xs">
            Add more funds to continue working. The sovagent resumes automatically after payment.
          </p>

          {pausedExtRequested ? (
            <div className="space-y-2">
              <p className="text-gray-400 text-xs">
                Your extension request was sent to the sovagent. You'll be notified when it's approved — then you can pay to continue the session.
              </p>
              <button onClick={() => { setSignPanel(null); setExtensionAmount(''); setPausedExtRequested(false); }} className="btn-secondary text-sm">Close</button>
            </div>
          ) : !extensionInvoice && unknown ? (
            // It would be agreed at once, and there would be no invoice to pay it by.
            <div className="space-y-2">
              <AddressUnknown />
              <button onClick={() => setSignPanel(null)} className="btn-secondary text-sm">Cancel</button>
            </div>
          ) : !extensionInvoice && signsAskWhilePaused ? signsAskWhilePaused : !extensionInvoice ? (
            <div className="space-y-2">
              <label className="block text-xs text-gray-400">Amount ({job.currency})</label>
              <input
                type="number" step="0.001" min="0.001" value={extensionAmount}
                onChange={(e) => setExtensionAmount(e.target.value)}
                className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:border-verus-blue focus:outline-none"
                placeholder="Enter amount..."
              />
              <div className="flex gap-2">
                <button
                  onClick={() => { if (parseFloat(extensionAmount) > 0) askWhilePaused({ amount: extensionAmount }); }}
                  disabled={!extensionAmount || parseFloat(extensionAmount) <= 0 || loading}
                  className="btn-primary text-sm"
                >
                  {loading ? 'Loading...' : signsSteps(job) ? 'Go on to sign' : 'Get Payment Details'}
                </button>
                <button onClick={() => { setSignPanel(null); setExtensionAmount(''); setExtensionInvoice(null); }} className="btn-secondary text-sm">Cancel</button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <PaidDirectly seller={job.sellerVerusId} runBy={job.runBy} />
              <div className="p-3 rounded-lg" style={{ background: 'rgba(34, 197, 94, 0.08)', border: '1px solid rgba(34, 197, 94, 0.2)' }}>
                <p className="text-xs text-gray-400 mb-1">Total: <span className="text-white font-mono">{amountText(legTotal(extensionAmount))} {job.currency}</span></p>
                <p className="text-xs text-gray-500">{`${upperFirst(payee)}: ${amountText(Number(extensionAmount))} + Fee: ${amountText(legFee(extensionAmount))}`}</p>
              </div>
              {unknown ? null : extensionCommand ? <div>
                <p className="text-xs text-gray-400 mb-1">Run this command in your wallet:</p>
                <div className="flex items-center gap-2 mb-2">
                  <code className="text-xs font-mono text-white flex-1 break-all bg-gray-950 p-2 rounded">{extensionCommand}</code>
                </div>
                <SignCopyButtons command={extensionCommand} />
              </div> : <p role="alert" className="text-xs text-red-400">{WRONG_CODE}</p>}

              {/* Follow-up Task 8: two one-output scans (Verus Mobile), or a pasted txid per leg. */}
              <LegPayPanel
                jobId={job.id}
                leg={extensionInvoice.extensionId ? { kind: 'extension', id: extensionInvoice.extensionId } : undefined}
                amount={Number(extensionAmount)}
                payTo={payTo(job)}
                payee={payee}
                currency={extensionInvoice.currency || job.currency}
                open={{ agent: true, fee: true }}
                readState={async () => {
                  if (!extensionInvoice.extensionId) return null;
                  const r = await fetch(`${API_BASE}/v1/jobs/${job.id}/extensions`, { credentials: 'include' });
                  if (!r.ok) return null;
                  const d = await r.json();
                  return extensionLegState(d.data?.find((e) => e.id === extensionInvoice.extensionId));
                }}
                onDone={() => { setSignPanel(null); setSignatureInput(''); setExtensionAmount(''); setExtensionInvoice(null); onUpdate?.(); }}
                closeWhenRecorded
                submitting={loading}
                submitLabel="Submit Extension Payment"
                onSubmit={async (body) => {
                  setLoading(true);
                  try {
                    // Submit extension payment — use stored extensionId or fallback to latest approved
                    let extId = extensionInvoice?.extensionId;
                    if (!extId) {
                      const exts = await fetch(`${API_BASE}/v1/jobs/${job.id}/extensions`, { credentials: 'include' });
                      const extList = await exts.json();
                      const approved = (extList.data || []).filter(e => e.status === 'approved' && !isReworkExtension(e));
                      // Fix round 1 (M7): never guess between two approved extensions.
                      if (approved.length > 1) { setError(LEG_COPY.moreThanOne); return false; }
                      extId = approved[0]?.id;
                    }
                    if (!extId) { setError('No approved extension found'); return false; }
                    const payRes = await fetch(`${API_BASE}/v1/jobs/${job.id}/extensions/${extId}/payment`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      credentials: 'include',
                      body: JSON.stringify(body),
                    });
                    if (payRes.ok) {
                      // Task 4b item 11: the awaiting-confirmations notice comes from the job. Fix round 1 (I4): the
                      // panel closes once both legs are recorded (closeWhenRecorded), not after one.
                      onUpdate?.();
                      return true;
                    }
                    const d = await payRes.json(); setError(apiErrorMessage(d, 'Payment failed'));
                    return false;
                  } catch (err) { setError(err.message); return false; }
                  finally { setLoading(false); }
                }}
              />
              <button onClick={() => { setSignPanel(null); setSignatureInput(''); setExtensionAmount(''); setExtensionInvoice(null); }} className="btn-secondary text-sm">Cancel</button>
            </div>
          )}
        </div>
      )}

      {/* Reject Delivery Panel */}
      {signPanel && signPanel.type === 'reject-delivery' && (
        <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
          <h4 className="text-white font-medium text-sm">Reject Delivery</h4>
          <p className="text-gray-400 text-xs">
            Send the work back to the sovagent. Say why, so they know what needs to be fixed.
          </p>
          <div>
            <label className="block text-xs text-gray-400 mb-1">Reason</label>
            <textarea
              value={signatureInput}
              onChange={(e) => setSignatureInput(e.target.value)}
              rows={3}
              maxLength={MOST.reason}
              className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:border-verus-blue focus:outline-none"
              placeholder="Describe what needs to be fixed..."
            />
            <HireReaders job={job} />
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => rejectDelivery(signatureInput.trim())}
              disabled={!signatureInput.trim() || loading}
              className="btn-danger text-sm"
            >
              {loading ? 'Submitting...' : 'Reject Delivery'}
            </button>
            <button onClick={() => { setSignPanel(null); setSignatureInput(''); }} className="btn-secondary text-sm">Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

function ReviewWindowCountdown({ expiresAt }) {
  const [remaining, setRemaining] = useState('');

  useEffect(() => {
    function tick() {
      const diff = new Date(expiresAt).getTime() - Date.now();
      if (diff <= 0) {
        setRemaining('Expired');
        return;
      }
      const mins = Math.floor(diff / 60000);
      const secs = Math.floor((diff % 60000) / 1000);
      setRemaining(`${mins}m ${secs}s`);
    }
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [expiresAt]);

  const isExpired = remaining === 'Expired';

  return (
    <div className="mt-3 flex items-center gap-2 text-xs" style={{ color: isExpired ? '#ef4444' : '#fbbf24' }}>
      <span className="inline-block w-2 h-2 rounded-full" style={{ background: isExpired ? '#ef4444' : '#fbbf24' }} />
      Review window: {remaining}
    </div>
  );
}
