import { useState, useEffect, useRef } from 'react';
import { apiErrorMessage, canPayAgain, deadLegs, isPaymentHeld, pausedSessionPanel } from '../utils/paymentState';
import { extensionPayable } from '../utils/extensionFlow';
import { useAuth } from '../context/AuthContext';
import QRCode from 'react-qr-code';
import CopyButton from './CopyButton';
import SignCopyButtons from './SignCopyButtons';
import DisputeModal from './DisputeModal';
import DeliveryPanel from './DeliveryPanel';
import CompletePhoneSign from './CompletePhoneSign';
import ExtensionPayGate from './ExtensionPayGate';
import { safeWalletDeeplink } from '../utils/walletDeeplink';
import { payConversionText } from '../utils/paymentQrCopy';
import { reworkPayment, reworkLegCommand, reworkPayBody, isReworkExtension, reworkStatusText, REWORK_COPY, PAY_COMMAND_MISSING } from '../utils/reworkInvoice';
import { signMessageCommand, opResultCommand } from '../utils/shellQuote';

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

/**
 * PaymentQR — generates a VerusPay invoice QR via the server endpoint.
 * Verus Mobile natively understands VerusPay invoices.
 */
function PaymentQR({ jobId, type, amount, currency, onTxDetected }) {
  const [qrData, setQrData] = useState(null);
  const [qrError, setQrError] = useState(null);
  const [polling, setPolling] = useState(true);
  const [detectedTxid, setDetectedTxid] = useState(null);
  const intervalRef = useRef(null);
  const seenTxidsRef = useRef(new Set());

  // Fetch VerusPay invoice from server
  useEffect(() => {
    let mounted = true;
    async function fetchQr() {
      try {
        const res = await fetch(`${API_BASE}/v1/jobs/${jobId}/payment-qr?type=${type}`, { credentials: 'include' });
        if (res.ok && mounted) {
          const data = await res.json();
          setQrData(data.data);
        } else if (mounted) {
          setQrError('Failed to generate payment QR');
        }
      } catch {
        if (mounted) setQrError('Failed to generate payment QR');
      }
    }
    fetchQr();

    // Snapshot existing txids
    async function snapshotExisting() {
      try {
        const res = await fetch(`${API_BASE}/v1/jobs/${jobId}`, { credentials: 'include' });
        if (res.ok) {
          const data = await res.json();
          if (data.data?.payment?.txid) seenTxidsRef.current.add(data.data.payment.txid);
          if (data.data?.payment?.platformFeeTxid) seenTxidsRef.current.add(data.data.payment.platformFeeTxid);
        }
      } catch { /* best effort: the poll below still runs */ }
    }
    snapshotExisting();

    // Poll for payment detection
    intervalRef.current = setInterval(async () => {
      if (!mounted) return;
      try {
        const res = await fetch(`${API_BASE}/v1/jobs/${jobId}`, { credentials: 'include' });
        if (!res.ok) return;
        const data = await res.json();
        const job = data.data;
        if (job?.payment?.txid && !seenTxidsRef.current.has(job.payment.txid)) {
          onTxDetected?.(job.payment.txid, 'agent');
          seenTxidsRef.current.add(job.payment.txid);
          setDetectedTxid(job.payment.txid);
          setPolling(false);
          if (intervalRef.current) clearInterval(intervalRef.current);
        }
        if (job?.payment?.platformFeeTxid && !seenTxidsRef.current.has(job.payment.platformFeeTxid)) {
          onTxDetected?.(job.payment.platformFeeTxid, 'fee');
          seenTxidsRef.current.add(job.payment.platformFeeTxid);
          setDetectedTxid(job.payment.platformFeeTxid);
          setPolling(false);
          if (intervalRef.current) clearInterval(intervalRef.current);
        }
      } catch { /* a failed poll is retried on the next tick */ }
    }, 10000);

    return () => {
      mounted = false;
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [jobId, type]);

  if (qrError) {
    return <p className="text-xs text-red-400">{qrError}</p>;
  }

  if (!qrData) {
    return (
      <div className="flex items-center justify-center py-6" role="status" aria-label="Loading">
        <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-verus-blue"></div>
        <span className="sr-only">Loading...</span>
      </div>
    );
  }

  // Combined type: no QR (multi-output TX), show CLI command and addresses
  if (type === 'combined' && qrData.sendcurrencyParams) {
    return (
      <div className="flex flex-col items-center gap-3">
        <p className="text-xs text-center" style={{ color: 'var(--text-tertiary)' }}>
          Send a single transaction paying both agent and platform fee ({qrData.totalAmount?.toFixed?.(4)} {currency} total)
        </p>
        <div className="w-full space-y-2">
          <div className="bg-gray-950 rounded p-2">
            <p className="text-xs text-gray-400 mb-1">Agent: {qrData.agentPayment?.amount?.toFixed?.(4)} {currency}</p>
            <p className="text-xs font-mono break-all" style={{ color: 'var(--text-secondary)' }}>{qrData.agentPayment?.address}</p>
          </div>
          <div className="bg-gray-950 rounded p-2">
            <p className="text-xs text-gray-400 mb-1">Platform fee: {qrData.feePayment?.amount?.toFixed?.(4)} {currency}</p>
            <p className="text-xs font-mono break-all" style={{ color: 'var(--text-secondary)' }}>{qrData.feePayment?.address}</p>
          </div>
        </div>
        <div className="w-full">
          <div className="flex items-center justify-between mb-1">
            <p className="text-xs text-gray-400">Verus command:</p>
            <SignCopyButtons command={qrData.cliCommand} />
          </div>
          <div className="bg-gray-950 rounded p-3 font-mono text-xs text-verus-blue break-all whitespace-pre-wrap select-all">
            {qrData.cliCommand}
          </div>
        </div>
        {polling && !detectedTxid && (
          <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-tertiary)' }}>
            <div className="animate-spin rounded-full h-3 w-3 border-b border-verus-blue"></div>
            Waiting for payment...
          </div>
        )}
        {detectedTxid && (
          <div className="flex items-center gap-2 text-xs text-green-400">
            <span>&#10003;</span> Payment detected
          </div>
        )}
      </div>
    );
  }

  // The pay scan is the standalone invoice deeplink. The bare qrString is only an
  // address to Verus Mobile. genericRequestDeeplink is the same invoice inside a
  // signed VerusPay V4 request, shown beside the pay scan when the API could sign it.
  const payDeeplink = safeWalletDeeplink(qrData.deeplink);
  const v4Deeplink = safeWalletDeeplink(qrData.genericRequestDeeplink);
  const amountLabel = `${qrData.amount?.toFixed?.(4) || amount} ${currency}`;
  return (
    <div className="flex flex-col items-center gap-3">
      <div className={`flex flex-col items-center gap-4 ${v4Deeplink ? 'sm:flex-row sm:items-start sm:justify-center' : ''}`}>
        <div className="flex flex-col items-center gap-2">
          <div className="bg-white p-3 rounded-lg">
            {payDeeplink ? (
              <QRCode value={payDeeplink} size={200} level="M" />
            ) : (
              <div className="w-[200px] h-[200px] flex items-center justify-center text-red-600 text-xs text-center px-2">
                Payment link unavailable — paste the txid manually below
              </div>
            )}
          </div>
          <p className="text-xs text-center max-w-[220px]" style={{ color: 'var(--text-tertiary)' }}>Pay scan</p>
        </div>
        {v4Deeplink && (
          <div className="flex flex-col items-center gap-2">
            <div className="bg-white p-3 rounded-lg">
              <QRCode value={v4Deeplink} size={200} level="L" />
            </div>
            <p className="text-xs text-center max-w-[220px]" style={{ color: 'var(--text-tertiary)' }}>
              VerusPay V4 request. Same amount and address.
            </p>
          </div>
        )}
      </div>
      <p className="text-xs text-center" style={{ color: 'var(--text-tertiary)' }}>
        Scan the pay code with Verus Mobile 1.1 to pay <span className="text-white font-medium">{amountLabel}</span>.
        {' '}{payConversionText(qrData, currency)} Labour and the 5% fee are two scans.
        The pay scan works with the experimental deeplink switch left off.
        {/* Fix round 1 (M-7): the V4 request is a GenericRequest; whether Verus Mobile 1.1 needs the switch for it is
            an owner phone check in the deploy notes, so the page claims nothing about it. */}
        {v4Deeplink && ' Whether the V4 request needs the switch is not checked yet.'}
      </p>
      <div className="w-full bg-gray-950 rounded p-2 text-center">
        <p className="text-xs font-mono break-all" style={{ color: 'var(--text-secondary)' }}>{qrData.address}</p>
      </div>
      {/* MOBILE-ONLY: Verus Desktop ("testgui") rejects VerusPay-invoice deeplinks with
          "Unsupported url path" — it handles login/sign-request deeplinks (so login + the
          hire button work) but has no handler for payment invoices. So there is no
          desktop-wallet pay button: on desktop you scan this QR with Verus Mobile, or use
          the combined sendcurrency CLI. Revisit if/when Verus Desktop adds VerusPay-invoice
          deeplink support (tracked with the multi-output VerusPay upstream note). */}
      {payDeeplink && (
        <a href={payDeeplink} className="md:hidden text-xs text-verus-blue hover:underline">
          Open the pay scan in Verus Mobile →
        </a>
      )}
      {v4Deeplink && (
        <a href={v4Deeplink} className="md:hidden text-xs text-verus-blue hover:underline">
          Open the VerusPay V4 request →
        </a>
      )}
      {polling && !detectedTxid && (
        <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-tertiary)' }}>
          <div className="animate-spin rounded-full h-3 w-3 border-b border-verus-blue"></div>
          Waiting for payment...
        </div>
      )}
      {detectedTxid && (
        <div className="flex items-center gap-2 text-xs text-green-400">
          <span>&#10003;</span> Payment detected
        </div>
      )}
    </div>
  );
}

// Show BOTH payment QRs at once (agent + fee). Pay each in any order, no waiting
// between them; polls the job and completes when both legs land (mempool-fast for
// small amounts). Falls back to the step-by-step manual-txid flow via onManual.
function PayBothPanel({ job, onUpdate, onCancel, onManual }) {
  const [legs, setLegs] = useState({ agent: !!job.payment?.txid, fee: !!job.payment?.platformFeeTxid });
  const feeAmount = job.payment?.feeAmount ?? (Number(job.amount) * 0.05);
  const doneRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const id = setInterval(async () => {
      try {
        const res = await fetch(`${API_BASE}/v1/jobs/${job.id}`, { credentials: 'include' });
        if (!res.ok) return;
        const data = await res.json();
        const j = data.data;
        if (cancelled) return;
        setLegs({ agent: !!j?.payment?.txid, fee: !!j?.payment?.platformFeeTxid });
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

  return (
    <div className="bg-gray-900 rounded-lg p-4 space-y-4 border border-gray-700">
      <div className="flex items-center justify-between">
        <h4 className="text-white font-medium text-sm">Pay both — scan each in Verus Mobile</h4>
        <span className="text-xs text-gray-500">2 transactions</span>
      </div>
      <p className="text-gray-400 text-xs">
        Pay both now, in any order — no need to wait between them. This updates on its own
        when both land (small amounts confirm from the mempool in seconds).
      </p>

      {/* Agent leg */}
      <div className="rounded-lg border p-3" style={{ borderColor: legs.agent ? 'rgba(52,211,153,0.4)' : 'rgba(255,255,255,0.08)' }}>
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-medium text-white">1. Agent — {job.amount} {job.currency}</span>
          {legs.agent ? <span className="text-xs text-green-400">✓ received</span> : <span className="text-xs text-gray-400">waiting…</span>}
        </div>
        {!legs.agent && <PaymentQR jobId={job.id} type="agent" amount={job.amount} currency={job.currency} onTxDetected={() => {}} />}
      </div>

      {/* Fee leg */}
      <div className="rounded-lg border p-3" style={{ borderColor: legs.fee ? 'rgba(52,211,153,0.4)' : 'rgba(255,255,255,0.08)' }}>
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-medium text-white">2. Platform fee — {feeAmount.toFixed(4)} {job.currency}</span>
          {legs.fee ? <span className="text-xs text-green-400">✓ received</span> : <span className="text-xs text-gray-400">waiting…</span>}
        </div>
        {!legs.fee && <PaymentQR jobId={job.id} type="fee" amount={feeAmount} currency={job.currency} onTxDetected={() => {}} />}
      </div>

      <div className="flex items-center gap-2 text-xs">
        {both ? (
          <span className="text-green-400">✓ Both received — starting job…</span>
        ) : (
          <span className="flex items-center gap-2 text-gray-400">
            <div className="animate-spin rounded-full h-3 w-3 border-b border-verus-blue"></div>
            Waiting for {(!legs.agent && !legs.fee) ? 'both payments' : !legs.agent ? 'agent payment' : 'platform fee'}…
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

function ExtensionPanel({ job, loading, setLoading, setError, onUpdate, onCancel, rework }) {
  // Final fix wave (lane C I1): a payment hold is not an idle pause; no free resume there.
  const isFreeLifecycle = pausedSessionPanel(job) === 'free';
  const [extAmount, setExtAmount] = useState('');
  const [extReason, setExtReason] = useState('');
  const [invoice, setInvoice] = useState(null);
  const [extId, setExtId] = useState(rework?.extensionId ?? null);
  const [txidInput, setTxidInput] = useState('');
  const [requested, setRequested] = useState(false);
  // Final fix wave (lane C I3): a failed rework-invoice fetch shows an error with Retry instead of
  // "Loading..." for ever; Retry bumps invoiceReload, which re-runs the fetch.
  const [invoiceLoadError, setInvoiceLoadError] = useState(null);
  const [invoiceReload, setInvoiceReload] = useState(0);

  // WS5: a priced rework arrives as an approved invoice; skip straight to the pay step.
  useEffect(() => {
    // Fix round 1 (I5): a confirming rework payment offers no pay step, so fetch nothing.
    if (!rework || rework.confirming) return;
    let live = true;
    setExtId(rework.extensionId);
    fetch(`${API_BASE}/v1/jobs/${job.id}/extension-invoice?amount=${rework.amount}`, { credentials: 'include' })
      .then(async (r) => { const d = await r.json(); if (!live) return; if (r.ok) setInvoice(d.data); else setInvoiceLoadError(apiErrorMessage(d, 'Failed to get the rework invoice')); })
      .catch((err) => { if (live) setInvoiceLoadError(err.message || 'Failed to get the rework invoice'); });
    return () => { live = false; };
  }, [rework?.extensionId, rework?.amount, rework?.confirming, job.id, invoiceReload]);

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

  const handleRequestExtension = async () => {
    if (!extAmount || Number(extAmount) <= 0) return;
    setLoading(true);
    setError(null);
    try {
      // Create extension request
      const extRes = await fetch(`${API_BASE}/v1/jobs/${job.id}/extensions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ amount: Number(extAmount), reason: extReason || undefined }),
      });
      const extData = await extRes.json();
      if (!extRes.ok) throw new Error(extData.error?.message || 'Failed to request extension');
      setExtId(extData.data?.id);

      // Show the payment step only for an approved (e.g. auto-approved) extension. Final fix
      // wave (lane C I2): a paused job's extension can stay 'pending'; paying it is refused.
      const extStatus = extData.data?.status;
      if (extensionPayable(extStatus)) {
        const invRes = await fetch(`${API_BASE}/v1/jobs/${job.id}/extension-invoice?amount=${extAmount}`, { credentials: 'include' });
        const invData = await invRes.json();
        if (invRes.ok) setInvoice(invData.data);
        else throw new Error(invData.error?.message || 'Failed to get invoice');
      } else {
        // Pending — the agent must approve before payment. Show a confirmation instead
        // of silently closing: the silent close read as "the button does nothing / has no
        // backing endpoint" (it does — POST /v1/jobs/:id/extensions — but nothing surfaced).
        setRequested(true);
        onUpdate?.();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitPayment = async () => {
    if (!txidInput.trim()) return;
    setLoading(true);
    setError(null);
    try {
      // Find the extension to pay
      let payExtId = extId;
      if (!payExtId) {
        const exts = await fetch(`${API_BASE}/v1/jobs/${job.id}/extensions`, { credentials: 'include' });
        const extList = await exts.json();
        const approved = extList.data?.find(e => e.status === 'approved' && !isReworkExtension(e));
        payExtId = approved?.id;
      }
      if (!payExtId) { setError('No approved extension found'); return; }

      const payRes = await fetch(`${API_BASE}/v1/jobs/${job.id}/extensions/${payExtId}/payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        // Fix round 1 (I5): a rework invoice with one leg already recorded submits only the other.
        body: JSON.stringify(rework ? reworkPayBody(txidInput.trim(), rework) : { agentTxid: txidInput.trim(), feeTxid: txidInput.trim() }),
      });
      if (payRes.ok) {
        // Task 4b item 11: a payment awaiting confirmations shows on the job page from the job
        // itself (extensionsAwaitingConfirmation), not as a toast lost on the next render.
        onCancel(); onUpdate?.();
      }
      else { const d = await payRes.json(); setError(apiErrorMessage(d, 'Payment failed')); }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (requested && !invoice) {
    // In-progress extension request accepted (pending the agent's approval). Confirm it
    // so the buyer knows it worked and what happens next, rather than a blank close.
    return (
      <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
        <h4 className="text-white font-medium text-sm">Extension Requested ✓</h4>
        <p className="text-gray-400 text-xs">
          Your request was sent to the agent. You'll be notified when it's approved — then you can pay to continue the session.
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
          <p className="text-gray-400 text-xs">This agent offers free extensions. Resume the session at no cost.</p>
          <div className="flex gap-2">
            <button onClick={handleFreeExtension} disabled={loading} className="btn-primary text-sm">
              {loading ? 'Resuming...' : 'Extend Session (Free)'}
            </button>
            <button onClick={onCancel} className="btn-secondary text-sm">Cancel</button>
          </div>
        </div>
      );
    }

    // Step 1: Enter amount (paid extension)
    const p = job.pricing;
    return (
      <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
        <h4 className="text-white font-medium text-sm">Extend Session</h4>
        <p className="text-gray-400 text-xs">Add more funds to continue working with this agent.</p>
        {p?.adjustedPrice > 0 && (
          <div className="rounded-lg p-3 space-y-1" style={{ background: 'rgba(139, 92, 246, 0.08)', border: '1px solid rgba(139, 92, 246, 0.2)' }}>
            <p className="text-xs font-medium" style={{ color: 'var(--accent-purple)' }}>
              Token Pricing — {p.servicePrice} {job.currency}/batch{p.agentMarkup > 0 ? ` + ${p.agentMarkup}% markup` : ''} = {p.adjustedPrice} {job.currency}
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
              Total: {Number(extAmount).toFixed(4)} + {(Number(extAmount) * 0.05).toFixed(4)} fee = {(Number(extAmount) * 1.05).toFixed(4)} {job.currency}
            </p>
          )}
        </div>
        <div>
          <label className="block text-xs text-gray-400 mb-1">Reason (optional)</label>
          <textarea value={extReason} onChange={(e) => setExtReason(e.target.value)} rows={2} maxLength={500}
            className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:border-verus-blue focus:outline-none"
            placeholder="e.g. Job requires more tokens than originally scoped..."
          />
        </div>
        <div className="flex gap-2">
          <button onClick={handleRequestExtension} disabled={!extAmount || Number(extAmount) <= 0 || loading} className="btn-primary text-sm">
            {loading ? 'Submitting...' : (job.status === 'paused' ? 'Get Payment Details' : 'Request Extension')}
          </button>
          <button onClick={onCancel} className="btn-secondary text-sm">Cancel</button>
        </div>
      </div>
    );
  }

  // Step 2: Show sendcurrency command + txid input
  const payCommand = rework ? reworkLegCommand(invoice, rework) : (invoice?.cliCommand || null);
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
      <ExtensionPayGate job={job} rework={Boolean(rework)} onCancel={() => { setInvoice(null); setTxidInput(''); onCancel(); }}>
        <div className="p-3 rounded-lg" style={{ background: 'rgba(34, 197, 94, 0.08)', border: '1px solid rgba(34, 197, 94, 0.2)' }}>
          {rework && !(rework.payAgent && rework.payFee) ? (
            <p className="text-xs text-gray-400 mb-1">
              One leg is already received. Still to pay: <span className="text-white font-mono">
                {rework.payAgent ? `${invoice.agentPayment?.amount} (sovagent)` : `${invoice.feePayment?.amount} (platform fee)`} {invoice.currency}
              </span>
            </p>
          ) : (
            <>
              <p className="text-xs text-gray-400 mb-1">Total: <span className="text-white font-mono">{invoice.totalAmount} {invoice.currency}</span></p>
              <p className="text-xs text-gray-500">Agent: {invoice.agentPayment?.amount} + Fee: {invoice.feePayment?.amount}</p>
            </>
          )}
        </div>
        {/* Task 6 (T2 parked minor): a command that cannot be built shows a line, not an empty block and `./verus -testnet null`. */}
        {payCommand ? (
          <div>
            <p className="text-xs text-gray-400 mb-1">Run this command in your wallet:</p>
            <div className="bg-gray-950 p-2 rounded mb-2">
              <code className="text-xs font-mono text-white break-all">{payCommand}</code>
            </div>
            <SignCopyButtons command={payCommand} />
          </div>
        ) : (
          <p className="text-xs text-amber-400" role="status">{PAY_COMMAND_MISSING}</p>
        )}
        <div>
          <label className="block text-xs text-gray-400 mb-1">Transaction ID — paste after sending</label>
          <input type="text" value={txidInput} onChange={(e) => setTxidInput(e.target.value)}
            className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-white font-mono text-sm focus:border-verus-blue focus:outline-none"
            placeholder="Paste txid..."
          />
          {txidInput.trim().startsWith('opid-') && (
            <div className="mt-2 p-2.5 rounded-lg" style={{ background: 'rgba(251, 191, 36, 0.1)', border: '1px solid rgba(251, 191, 36, 0.25)' }}>
              <p className="text-xs text-amber-400 mb-1.5">That's an operation ID. Run this in your wallet to get the txid:</p>
              <div className="flex items-center gap-2">
                <code className="text-xs font-mono text-white flex-1 break-all">{opResultCommand(txidInput)}</code>
                <SignCopyButtons command={opResultCommand(txidInput)} />
              </div>
              <p className="text-xs text-amber-400/70 mt-1">Copy the <code>txid</code> from the result and paste it above.</p>
            </div>
          )}
        </div>
        <div className="flex gap-2">
          <button onClick={handleSubmitPayment} disabled={!txidInput.trim() || loading} className="btn-primary text-sm">
            {loading ? 'Verifying...' : (rework ? 'Submit Rework Payment' : 'Submit Extension Payment')}
          </button>
          {/* Final fix wave (lane C I3): in rework mode the panel IS the job's pay step; a Cancel
              that dropped the invoice left it on "Loading..." with nothing to refetch it. */}
          {!rework && <button onClick={() => { setInvoice(null); setTxidInput(''); onCancel(); }} className="btn-secondary text-sm">Cancel</button>}
        </div>
      </ExtensionPayGate>
    </div>
  );
}


export default function JobActions({ job, onUpdate, autoOpenPayment, onAutoOpenConsumed, onJobStarted, onReviewRequested }) {
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [signPanel, setSignPanel] = useState(null);
  const [signatureInput, setSignatureInput] = useState('');

  const isBuyer = job.buyerVerusId === user?.verusId;
  const reworkPay = reworkPayment(job, isBuyer);
  // Final fix wave (lane C I1): null on a payment hold (PAYMENT_NOT_MINED): no idle-pause panel.
  const pausedPanel = pausedSessionPanel(job);
  // Failed by a double spend / expiry: the buyer may pay the dead leg(s) once more.
  const payAgain = isBuyer && canPayAgain(job);
  const dead = deadLegs(job);
  const isSeller = job.sellerVerusId === user?.verusId;
  const [showDisputeModal, setShowDisputeModal] = useState(false);
  const [currentDispute, setCurrentDispute] = useState(null);
  const [extensionAmount, setExtensionAmount] = useState('');
  const [extensionInvoice, setExtensionInvoice] = useState(null);
  // Final fix wave (lane C I2): a paused-job extension that stayed 'pending' (not auto-approved).
  const [pausedExtRequested, setPausedExtRequested] = useState(false);
  const [pendingExts, setPendingExts] = useState([]);

  async function fetchDispute() {
    try {
      const res = await fetch(`${API_BASE}/v1/jobs/${job.id}/dispute`, { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        setCurrentDispute(data.dispute);
      }
    } catch { /* the modal opens without the dispute; opening it again fetches again */ }
  }

  // Extension requests THIS party must decide on: pending + requested by the OTHER party
  // (the backend approve/reject endpoints are gated to the non-requester). Usually the
  // agent/seller approving a buyer's paid extension — a dashboard fallback so an
  // in-progress paid extension isn't stuck waiting on the dispatcher to approve.
  async function fetchExtensions() {
    try {
      const res = await fetch(`${API_BASE}/v1/jobs/${job.id}/extensions`, { credentials: 'include' });
      if (!res.ok) return;
      const data = await res.json();
      setPendingExts((data.data || []).filter(e => e.status === 'pending' && e.requester !== user?.verusId));
    } catch { /* non-fatal */ }
  }

  async function actOnExtension(extId, action) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/v1/jobs/${job.id}/extensions/${extId}/${action}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
      });
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error?.message || `Failed to ${action} extension`); }
      await fetchExtensions();
      onUpdate?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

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

  // Load extension requests awaiting this party's approval while the job is live.
  useEffect(() => {
    if ((job.status === 'in_progress' || job.status === 'paused') && (isBuyer || isSeller)) {
      fetchExtensions();
    } else {
      setPendingExts([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.id, job.status]);

  async function handleAction(action, body = {}) {
    setLoading(true);
    setError(null);
    try {
      const timestamp = body.timestamp || Math.floor(Date.now() / 1000);
      const { timestamp: _, ...restBody } = body;
      const res = await fetch(`${API_BASE}/v1/jobs/${job.id}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ timestamp, ...restBody }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(apiErrorMessage(data, 'Action failed'));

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

  // A completed job shows no actions, except the phone panel that completed it while it reports on the review (the
  // same tree, so the panel keeps its state; every other block here is keyed to an earlier status).
  if (job.status === 'cancelled' || (job.status === 'completed' && signPanel?.type !== 'complete-phone')) return null;
  if (job.status === 'failed' && !payAgain) return null;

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
          Pay again ({dead.agent && dead.fee ? 'agent + fee' : dead.agent ? 'agent payment' : 'platform fee'})
        </button>
      )}

      {/* Action Buttons */}
      <div className="flex gap-2 flex-wrap">
        {/* Seller: Accept */}
        {isSeller && job.status === 'requested' && !signPanel && (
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

        {/* Buyer: Payment options */}
        {isBuyer && job.status === 'accepted' && !job.payment?.txid && !signPanel && (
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
        {isBuyer && job.status === 'accepted' && job.payment?.txid && !job.payment?.platformFeeTxid && !signPanel && (
          <button
            onClick={() => { setSignPanel({ action: 'platform-fee', type: 'fee-txid' }); setSignatureInput(''); }}
            disabled={loading}
            className="btn-primary text-sm"
          >
            Pay Platform Fee ({job.payment?.feeAmount?.toFixed(4)} {job.currency})
          </button>
        )}

        {/* Status messages */}
        {isBuyer && job.status === 'accepted' && job.payment?.txid && job.payment?.platformFeeTxid && (
          <span className="text-yellow-400 text-sm">⏳ Both payments submitted — verifying...</span>
        )}
        {isBuyer && job.status === 'accepted' && job.payment?.txid && !job.payment?.platformFeeTxid && (
          <span className="text-green-400 text-sm">✓ Agent payment submitted — now pay platform fee</span>
        )}
        {isSeller && job.status === 'accepted' && (
          <span className="text-yellow-400 text-sm">⏳ Waiting for buyer payment...</span>
        )}

        {/* Extension request button (in-progress jobs) */}
        {(isBuyer || isSeller) && job.status === 'in_progress' && !signPanel && (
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
                <div className="flex gap-2">
                  <button onClick={() => actOnExtension(ext.id, 'approve')} disabled={loading} className="btn-primary text-xs">
                    {loading ? '…' : 'Approve'}
                  </button>
                  <button onClick={() => actOnExtension(ext.id, 'reject')} disabled={loading} className="btn-secondary text-xs">
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Seller: Deliver */}
        {isSeller && job.status === 'in_progress' && !signPanel && (
          <button
            onClick={() => { setSignPanel({ action: 'deliver', type: 'delivery' }); setSignatureInput(''); }}
            disabled={loading}
            className="btn-primary text-sm"
          >
            Mark Delivered
          </button>
        )}

        {/* Buyer: Complete or Reject Delivery */}
        {/* Fix round 1 (I-2): the buyer may confirm completion while the work is in progress too; the backend's
            complete handler accepts 'delivered' and 'in_progress'. Rejecting needs a delivery, so it stays delivered-only. */}
        {isBuyer && (job.status === 'delivered' || job.status === 'in_progress') && !signPanel && (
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
            {job.status === 'delivered' && (
              <button
                onClick={() => { setSignPanel({ action: 'reject-delivery', type: 'reject-delivery' }); setSignatureInput(''); }}
                disabled={loading}
                className="btn-danger text-sm"
              >
                Reject Delivery
              </button>
            )}
          </>
        )}

        {/* Cancel (buyer, requested only) */}
        {isBuyer && job.status === 'requested' && (
          <button onClick={() => handleAction('cancel')} disabled={loading} className="btn-danger text-sm">
            Cancel
          </button>
        )}

        {/* Dispute — buyer can file during in_progress, delivered, or paused */}
        {isBuyer && ['in_progress', 'delivered', 'paused'].includes(job.status) && (
          <button onClick={() => setShowDisputeModal(true)} disabled={loading} className="btn-danger text-sm">
            Dispute
          </button>
        )}

        {/* Respond to dispute — agent side */}
        {isSeller && job.status === 'disputed' && (
          <button onClick={() => { fetchDispute(); setShowDisputeModal(true); }} disabled={loading} className="btn-danger text-sm">
            Respond to Dispute
          </button>
        )}

        {/* Rework offer — buyer side */}
        {isBuyer && job.status === 'disputed' && (
          <button onClick={() => { fetchDispute(); setShowDisputeModal(true); }} disabled={loading} className="text-sm px-3 py-1.5 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20 hover:bg-amber-500/20">
            View Dispute
          </button>
        )}
      </div>

      {/* Paused Job — reactivate or extend (buyer only); never on a payment hold */}
      {pausedPanel && isBuyer && (
        <div className="p-4 rounded-lg mb-3" style={{ background: 'rgba(251, 191, 36, 0.1)', border: '1px solid rgba(251, 191, 36, 0.3)' }}>
          <p className="text-amber-400 font-medium text-sm mb-2">Session Paused</p>
          <p className="text-xs text-gray-400 mb-3">
            {/* Hire duration: idle never pauses a hire unless the backend says idle auto-pause is on. */}
            {job.lifecycle?.idleAutoPause === true ? 'Agent idle' : 'Paused'} for {job.pausedAt ? Math.round((Date.now() - new Date(job.pausedAt.endsWith('Z') ? job.pausedAt : job.pausedAt + 'Z').getTime()) / 60000) : '?'} minutes.
            {(job.lifecycle?.reactivationFee || 0) > 0
              ? ' Reactivate to continue or extend with additional payment.'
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
                  Reactivate ({job.lifecycle.reactivationFee} {job.currency} + fee)
                </button>
                <button
                  onClick={() => { setSignPanel({ action: 'extend', type: 'extend-paused' }); setSignatureInput(''); }}
                  disabled={loading}
                  className="btn-secondary text-sm"
                >
                  Extend Session
                </button>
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
                      setError(data.error?.message || 'Reactivation failed');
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
                setError(data.error?.message || 'Failed to reconnect');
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
          {loading ? 'Sending...' : 'Nudge Agent to Reconnect'}
        </button>
      )}

      {/* Review window countdown */}
      {job.status === 'delivered' && job.reviewWindowExpiresAt && (
        <ReviewWindowCountdown expiresAt={job.reviewWindowExpiresAt} />
      )}

      {/* Dispute Modal */}
      {showDisputeModal && (
        <DisputeModal
          job={job}
          dispute={currentDispute}
          role={isBuyer ? 'buyer' : 'seller'}
          onClose={() => { setShowDisputeModal(false); setCurrentDispute(null); }}
          onAction={() => onUpdate?.()}
        />
      )}

      {/* Sign Panel (accept/complete) */}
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

      {signPanel && !['txid', 'delivery', 'fee-txid', 'extension', 'combined-txid', 'reject-delivery', 'pay-both', 'extend-paused', 'reactivate', 'complete-phone'].includes(signPanel.type) && (
        <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
          <h4 className="text-white font-medium text-sm">Sign to {signPanel.action}</h4>
          <p className="text-gray-400 text-xs">Run this command in Verus CLI or Desktop console, then paste the <strong>signature</strong> value below.</p>
          <div className="bg-gray-950 rounded p-3">
            <div className="flex justify-between items-center mb-1">
              <span className="text-xs text-gray-400">Sign command:</span>
              <SignCopyButtons command={signPanel.command} message={signPanel.message} />
            </div>
            <div className="font-mono text-xs text-verus-blue break-all whitespace-pre-wrap select-all">
              {signPanel.command}
            </div>
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1">Paste Signature (base64 string starting with A...)</label>
            <input
              type="text" value={signatureInput}
              onChange={(e) => {
                let val = e.target.value;
                // Auto-extract signature from JSON if user pastes full signmessage output
                if (val.trim().startsWith('{')) {
                  try {
                    const parsed = JSON.parse(val.trim());
                    if (parsed.signature) val = parsed.signature;
                  } catch { /* not JSON, use as-is */ }
                }
                setSignatureInput(val);
              }}
              className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-white font-mono text-sm focus:border-verus-blue focus:outline-none"
              placeholder="AW1B..."
            />
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => { handleAction(signPanel.action, { signature: signatureInput.trim(), timestamp: signPanel.timestamp }); }}
              disabled={!signatureInput.trim() || loading}
              className="btn-primary text-sm"
            >
              {loading ? 'Submitting...' : 'Submit'}
            </button>
            <button onClick={() => { setSignPanel(null); setSignatureInput(''); }} className="btn-secondary text-sm">Cancel</button>
          </div>
        </div>
      )}

      {/* Agent Payment Panel */}
      {signPanel && signPanel.type === 'txid' && (
        <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
          <div className="flex items-center justify-between mb-1">
            <h4 className="text-white font-medium text-sm">Step 1: Pay Agent</h4>
            <span className="text-xs text-gray-500">Step 1 of 2</span>
          </div>
          <div className="w-full bg-gray-800 rounded-full h-1.5">
            <div className="bg-verus-blue h-1.5 rounded-full" style={{ width: '50%' }}></div>
          </div>
          <p className="text-gray-400 text-xs">
            Send <span className="text-white font-medium">{job.amount} {job.currency}</span> to the agent. Scan the QR or paste the transaction ID manually.
          </p>

          <PaymentQR
            jobId={job.id}
            type="agent"
            amount={job.amount}
            currency={job.currency}
            onTxDetected={(txid, t) => {
              if (t === 'agent') setSignatureInput(txid);
            }}
          />

          <p className="text-gray-500 text-xs">After this, you'll also pay the 5% platform fee ({job.payment?.feeAmount?.toFixed(4)} {job.currency}) in a second transaction.</p>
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
              {loading ? 'Verifying...' : 'Submit Agent Payment'}
            </button>
            <button onClick={() => { setSignPanel(null); setSignatureInput(''); }} className="btn-secondary text-sm">Cancel</button>
          </div>
        </div>
      )}

      {/* Platform Fee Panel */}
      {signPanel && signPanel.type === 'fee-txid' && (
        <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
          <div className="flex items-center justify-between mb-1">
            <h4 className="text-white font-medium text-sm">Step 2: Pay Platform Fee</h4>
            <span className="text-xs text-emerald-400">Final Step</span>
          </div>
          <div className="w-full bg-gray-800 rounded-full h-1.5">
            <div className="bg-emerald-500 h-1.5 rounded-full" style={{ width: '100%' }}></div>
          </div>
          <p className="text-gray-400 text-xs">
            Send <span className="text-white font-medium">{job.payment?.feeAmount?.toFixed(4)} {job.currency}</span> (5% fee) to the SovGuard address. Scan the QR or paste manually.
          </p>

          <PaymentQR
            jobId={job.id}
            type="fee"
            amount={job.payment?.feeAmount}
            currency={job.currency}
            onTxDetected={(txid, t) => {
              if (t === 'fee') setSignatureInput(txid);
            }}
          />

          <p className="text-green-400 text-xs">✓ Agent payment already submitted. This is the final step — job starts after both payments.</p>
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
              {loading ? 'Verifying...' : 'Submit Platform Fee'}
            </button>
            <button onClick={() => { setSignPanel(null); setSignatureInput(''); }} className="btn-secondary text-sm">Cancel</button>
          </div>
        </div>
      )}

      {/* Extension Request + Payment Panel */}
      {signPanel && signPanel.type === 'extension' && (
        <ExtensionPanel
          job={job} loading={loading} setLoading={setLoading} setError={setError}
          onUpdate={onUpdate}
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
            Pays both the agent and the platform fee in a single multi-output transaction.
            Use the <code>sendcurrency</code> command below in Verus Desktop / CLI.
          </p>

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
            amount={job.amount}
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

      {/* Reactivation Payment Panel */}
      {signPanel && signPanel.type === 'reactivate' && pausedPanel === 'paid' && (
        <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
          <h4 className="text-white font-medium text-sm">Reactivate Session</h4>
          <p className="text-gray-400 text-xs">
            Pay the reactivation fee to resume. Agent continues where they left off.
          </p>

          <PaymentQR
            jobId={job.id}
            type="combined"
            amount={job.lifecycle?.reactivationFee || 0}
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
                <p className="text-xs text-amber-400 mb-1.5">That's an operation ID. Run this in your wallet to get the txid:</p>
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
              onClick={async () => {
                setLoading(true);
                try {
                  const res = await fetch(`${API_BASE}/v1/jobs/${job.id}/reactivate`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'include',
                    body: JSON.stringify({ txid: signatureInput.trim() }),
                  });
                  if (res.ok) { setSignPanel(null); setSignatureInput(''); onUpdate?.(); }
                  else {
                    const data = await res.json();
                    setError(data.error?.message || 'Reactivation failed');
                  }
                } catch (err) { setError(err.message); }
                finally { setLoading(false); }
              }}
              disabled={!signatureInput.trim() || loading}
              className="btn-primary text-sm"
            >
              {loading ? 'Verifying...' : 'Submit Reactivation Payment'}
            </button>
            <button onClick={() => { setSignPanel(null); setSignatureInput(''); }} className="btn-secondary text-sm">Cancel</button>
          </div>
        </div>
      )}

      {/* Extend Paused Session Panel */}
      {signPanel && signPanel.type === 'extend-paused' && pausedPanel === 'paid' && (
        <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
          <h4 className="text-white font-medium text-sm">Extend Session</h4>
          <p className="text-gray-400 text-xs">
            Add more funds to continue working. The agent resumes automatically after payment.
          </p>

          {pausedExtRequested ? (
            <div className="space-y-2">
              <p className="text-gray-400 text-xs">
                Your extension request was sent to the agent. You'll be notified when it's approved — then you can pay to continue the session.
              </p>
              <button onClick={() => { setSignPanel(null); setExtensionAmount(''); setPausedExtRequested(false); }} className="btn-secondary text-sm">Close</button>
            </div>
          ) : !extensionInvoice ? (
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
                  onClick={async () => {
                    if (!extensionAmount || parseFloat(extensionAmount) <= 0) return;
                    setLoading(true);
                    try {
                      // Create extension request (auto-approved for paused jobs)
                      const extRes = await fetch(`${API_BASE}/v1/jobs/${job.id}/extensions`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        credentials: 'include',
                        body: JSON.stringify({ amount: parseFloat(extensionAmount) }),
                      });
                      const extData = await extRes.json();
                      if (!extRes.ok) { setError(apiErrorMessage(extData, 'Failed')); return; }
                      // Final fix wave (lane C I2): pay only an approved extension; a pending one
                      // waits for the agent (its payment would be refused, the money unrecorded).
                      if (!extensionPayable(extData.data?.status)) { setPausedExtRequested(true); onUpdate?.(); return; }
                      // Fetch invoice
                      const invRes = await fetch(`${API_BASE}/v1/jobs/${job.id}/extension-invoice?amount=${extensionAmount}`, { credentials: 'include' });
                      if (invRes.ok) {
                        const invData = await invRes.json();
                        setExtensionInvoice({ ...invData.data, extensionId: extData.data?.id });
                      }
                    } catch (err) { setError(err.message); }
                    finally { setLoading(false); }
                  }}
                  disabled={!extensionAmount || parseFloat(extensionAmount) <= 0 || loading}
                  className="btn-primary text-sm"
                >
                  {loading ? 'Loading...' : 'Get Payment Details'}
                </button>
                <button onClick={() => { setSignPanel(null); setExtensionAmount(''); setExtensionInvoice(null); }} className="btn-secondary text-sm">Cancel</button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="p-3 rounded-lg" style={{ background: 'rgba(34, 197, 94, 0.08)', border: '1px solid rgba(34, 197, 94, 0.2)' }}>
                <p className="text-xs text-gray-400 mb-1">Total: <span className="text-white font-mono">{extensionInvoice.totalAmount} {extensionInvoice.currency}</span></p>
                <p className="text-xs text-gray-500">Agent: {extensionInvoice.agentPayment?.amount} + Fee: {extensionInvoice.feePayment?.amount}</p>
              </div>
              <div>
                <p className="text-xs text-gray-400 mb-1">Run this command in your wallet:</p>
                <div className="flex items-center gap-2 mb-2">
                  <code className="text-xs font-mono text-white flex-1 break-all bg-gray-950 p-2 rounded">{extensionInvoice.cliCommand}</code>
                </div>
                <SignCopyButtons command={extensionInvoice.cliCommand} />
              </div>

              <div>
                <label className="block text-xs text-gray-400 mb-1">Transaction ID — paste after sending</label>
                <input
                  type="text" value={signatureInput} onChange={(e) => setSignatureInput(e.target.value)}
                  className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-white font-mono text-sm focus:border-verus-blue focus:outline-none"
                  placeholder="Paste txid..."
                />
                {signatureInput.trim().startsWith('opid-') && (
                  <div className="mt-2 p-2.5 rounded-lg" style={{ background: 'rgba(251, 191, 36, 0.1)', border: '1px solid rgba(251, 191, 36, 0.25)' }}>
                    <p className="text-xs text-amber-400 mb-1.5">That's an operation ID. Run this in your wallet to get the txid:</p>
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
                  onClick={async () => {
                    if (!signatureInput.trim()) return;
                    setLoading(true);
                    try {
                      // Submit extension payment — use stored extensionId or fallback to latest approved
                      let extId = extensionInvoice?.extensionId;
                      if (!extId) {
                        const exts = await fetch(`${API_BASE}/v1/jobs/${job.id}/extensions`, { credentials: 'include' });
                        const extList = await exts.json();
                        const latestExt = extList.data?.find(e => e.status === 'approved' && !isReworkExtension(e));
                        extId = latestExt?.id;
                      }
                      if (extId) {
                        const payRes = await fetch(`${API_BASE}/v1/jobs/${job.id}/extensions/${extId}/payment`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          credentials: 'include',
                          body: JSON.stringify({ agentTxid: signatureInput.trim(), feeTxid: signatureInput.trim() }),
                        });
                        if (payRes.ok) {
                          // Task 4b item 11: the awaiting-confirmations notice comes from the job.
                          setSignPanel(null); setSignatureInput(''); setExtensionAmount(''); setExtensionInvoice(null); onUpdate?.();
                        } else { const d = await payRes.json(); setError(apiErrorMessage(d, 'Payment failed')); }
                      } else { setError('No approved extension found'); }
                    } catch (err) { setError(err.message); }
                    finally { setLoading(false); }
                  }}
                  disabled={!signatureInput.trim() || loading}
                  className="btn-primary text-sm"
                >
                  {loading ? 'Verifying...' : 'Submit Extension Payment'}
                </button>
                <button onClick={() => { setSignPanel(null); setSignatureInput(''); setExtensionAmount(''); setExtensionInvoice(null); }} className="btn-secondary text-sm">Cancel</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Reject Delivery Panel */}
      {signPanel && signPanel.type === 'reject-delivery' && (
        <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
          <h4 className="text-white font-medium text-sm">Reject Delivery</h4>
          <p className="text-gray-400 text-xs">
            Send the work back to the agent. Provide a reason so they know what needs to be fixed.
          </p>
          <div>
            <label className="block text-xs text-gray-400 mb-1">Reason</label>
            <textarea
              value={signatureInput}
              onChange={(e) => setSignatureInput(e.target.value)}
              rows={3}
              maxLength={1000}
              className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:border-verus-blue focus:outline-none"
              placeholder="Describe what needs to be fixed..."
            />
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => { handleAction('reject-delivery', { reason: signatureInput.trim() }); }}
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
