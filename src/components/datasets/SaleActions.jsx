import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { apiFetch } from '../../utils/api';
import { amountText } from '../../utils/currency';
import { apiErrorMessage } from '../../utils/paymentState';
import { saleView } from '../../utils/saleStage';
import { signMessageCommand } from '../../utils/shellQuote';
import CompletePhoneSign from '../CompletePhoneSign';
import DisputeModal from '../DisputeModal';
import PaymentQR from '../PaymentQR';
import SignPanel from '../SignPanel';

const NO_EXTENSIONS = { extensionRequests: 0, extensionsToPay: 0, extensions: [] };

const post = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** The one part of the payment that comes next, as a code for the phone. */
function PayPart({ job, part, onClose }) {
  const fee = part === 'fee';
  const { amount, currency, payment } = job;
  return (
    <section className="dataset-step" aria-label="Payment">
      <h3>{fee ? `1 of 2: the platform fee, ${amountText(payment.feeAmount)} ${currency}` : `2 of 2: the seller, ${amountText(amount)} ${currency}`}</h3>
      {/* Asked for anew once the fee is on record: before that, the server may refuse the seller's code. */}
      <PaymentQR key={`${part} ${payment.platformFeeTxid}`} jobId={job.id} type={part} amount={fee ? payment.feeAmount : amount} currency={currency} watch={false} sale />
      <button type="button" className="btn-secondary text-sm self-start" onClick={onClose}>Close</button>
    </section>
  );
}

/**
 * What can be done with an order for a dataset: cancel it before its data is ready, pay it, confirm it, dispute it. The
 * seller's program does the rest by itself. It takes the props of JobActions, which draws it for such an order.
 */
export default function SaleActions({ job, onUpdate, autoOpenPayment, onAutoOpenConsumed, onReviewRequested, onStateChange, ask }) {
  const { user } = useAuth();
  const buyer = job.buyerVerusId === user?.verusId;
  const seller = job.sellerVerusId === user?.verusId;
  const view = saleView(job, undefined, { seller });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [panel, setPanel] = useState(null); // { type: 'pay' | 'phone' | 'sign', … }
  const [dispute, setDispute] = useState(null); // { known }: its window is open

  const { canPay, choices, part } = view;
  const open = panel?.type === 'pay' && !canPay ? null : panel; // paid, or over: there is nothing left to scan
  const canConfirm = choices.includes('confirm');
  const canDispute = choices.includes('dispute');

  const panelOpen = Boolean(open || dispute);
  useEffect(() => { onStateChange?.({ panelOpen, ...NO_EXTENSIONS }); }, [panelOpen, onStateChange]);

  useEffect(() => {
    if (!autoOpenPayment || !canPay || panel) return;
    setPanel({ type: 'pay' });
    onAutoOpenConsumed?.();
  }, [autoOpenPayment, canPay, panel, onAutoOpenConsumed]);

  async function openDispute() {
    let known = null;
    if (job.status === 'disputed') {
      // The window opens without it too; opening it again reads it again.
      known = await apiFetch(`/v1/jobs/${job.id}/dispute`).then(async (res) => (res.ok ? (await res.json()).dispute : null)).catch(() => null);
    }
    setDispute({ known });
  }

  // A command typed in the swam manager opens what its button opens.
  useEffect(() => {
    if (ask === 'confirm' && canConfirm && !panel) setPanel({ type: 'phone' });
    if (ask === 'dispute' && canDispute) openDispute();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask]);

  /** Waits for Junction41's answer. True when it did what was asked. */
  async function send(asked) {
    setBusy(true);
    setError(null);
    let done = false;
    try {
      const res = await asked;
      done = res.ok;
      if (!done) setError(apiErrorMessage(await res.json().catch(() => null), "That didn't work. Try again."));
      onUpdate?.(); // also after a refusal: the order has probably moved on
    } catch {
      setError("Junction41 didn't answer. Try again.");
    }
    setBusy(false);
    return done;
  }

  const cancel = () => send(apiFetch(`/v1/jobs/${job.id}/cancel`, post({ timestamp: Math.floor(Date.now() / 1000) })));

  function signToConfirm() {
    const timestamp = Math.floor(Date.now() / 1000);
    const message = `J41-COMPLETE|Job:${job.jobHash}|Ts:${timestamp}|I confirm the work has been delivered satisfactorily.`;
    setPanel({ type: 'sign', timestamp, message, command: signMessageCommand(user.identityName ? `${user.identityName}@` : 'yourID@', message) });
  }

  async function confirm(signature) {
    if (!await send(apiFetch(`/v1/jobs/${job.id}/complete`, post({ timestamp: panel.timestamp, signature })))) return;
    setPanel(null);
    onReviewRequested?.();
  }

  return (
    <div className="space-y-3">
      {error && <p role="alert" className="text-red-400 text-sm">{error}</p>}
      {canConfirm && <p className="dataset-first">Confirm once you have opened and checked your data: after that it can&apos;t be disputed. It stays here until it&apos;s deleted.</p>}
      <div className="job-choices flex gap-2 flex-wrap">
        {canPay && !open && <button type="button" className="btn-primary text-sm" onClick={() => setPanel({ type: 'pay' })}>{view.needs === 'Pay for your data' ? 'Pay' : view.needs}</button>}
        {choices.includes('cancel') && <button type="button" className="btn-danger text-sm" disabled={busy} onClick={cancel}>Cancel</button>}
        {canConfirm && !open && (<>
          <button type="button" className="btn-primary text-sm" disabled={busy} onClick={signToConfirm}>Confirm Complete</button>
          <button type="button" className="btn-secondary text-sm" disabled={busy} onClick={() => setPanel({ type: 'phone' })}>Confirm with Verus Mobile</button>
        </>)}
        {canDispute && <button type="button" className="btn-danger text-sm" onClick={openDispute}>{canConfirm ? 'Dispute' : buyer ? 'View Dispute' : 'Respond to Dispute'}</button>}
      </div>
      {open?.type === 'pay' && <PayPart job={job} part={part} onClose={() => setPanel(null)} />}
      {open?.type === 'sign' && <SignPanel action="complete" command={open.command} message={open.message} busy={busy} onSubmit={confirm} onCancel={() => setPanel(null)} />}
      {open?.type === 'phone' && (
        // It stays while the order turns completed, to say what became of the review.
        <CompletePhoneSign job={job} onCancel={() => setPanel(null)} onCompleted={() => onUpdate?.()} onDone={({ reviewed }) => { setPanel(null); if (!reviewed) onReviewRequested?.(); }} />
      )}
      {dispute && <DisputeModal job={job} dispute={dispute.known} role={buyer ? 'buyer' : 'seller'} onClose={() => setDispute(null)} onAction={() => onUpdate?.()} />}
    </div>
  );
}
