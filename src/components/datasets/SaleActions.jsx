import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useStep } from '../../hooks/useStep';
import { apiFetch } from '../../utils/api';
import { jsonBody } from '../../utils/fetchWithin';
import { apiErrorMessage } from '../../utils/paymentState';
import { saleView } from '../../utils/saleStage';
import { signMessageCommand } from '../../utils/shellQuote';
import CompletePhoneSign from '../CompletePhoneSign';
import DisputeModal from '../DisputeModal';
import SignPanel from '../SignPanel';
import PaySalePanel from './PaySalePanel';

const NO_EXTENSIONS = { extensionRequests: 0, extensionsToPay: 0, extensions: [] };

/**
 * What can be done with an order for a dataset: cancel it before its data is ready, pay it, confirm it, dispute it. The
 * seller's program does the rest by itself. It takes the props of JobActions, which draws it for such an order.
 */
export default function SaleActions({ job, onUpdate, autoOpenPayment, onAutoOpenConsumed, onReviewRequested, onStateChange, ask }) {
  const { user } = useAuth();
  const buyer = job.buyerVerusId === user?.verusId;
  const seller = job.sellerVerusId === user?.verusId;
  const view = saleView(job, { seller });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [panel, setPanel] = useState(null); // { type: 'pay' | 'phone' | 'sign', … }
  const [dispute, setDispute] = useState(null); // { known }: its window is open

  const { canPay, choices, step } = view;
  const toPay = canPay || step === 3;
  // The payment goes when there is none any more, and beside one that can't be matched: there it is open only if it was asked for.
  const open = panel?.type === 'pay' && !(toPay || (step && panel.anyway)) ? null : panel;
  const place = useStep(null); // it has the focus when a button of its own goes
  const canConfirm = choices.includes('confirm');
  const canDispute = choices.includes('dispute');

  const panelOpen = Boolean(open || dispute);
  useEffect(() => { onStateChange?.({ panelOpen, ...NO_EXTENSIONS }); }, [panelOpen, onStateChange]);

  useEffect(() => {
    if (!autoOpenPayment || !toPay) return;
    setPanel({ type: 'pay' });
    onAutoOpenConsumed?.();
  }, [autoOpenPayment, toPay, onAutoOpenConsumed]);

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
    if (ask === 'confirm' && canConfirm && !open) setPanel({ type: 'phone' });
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

  const cancel = () => send(apiFetch(`/v1/jobs/${job.id}/cancel`, { ...jsonBody({ timestamp: Math.floor(Date.now() / 1000) }), method: 'POST' }));

  function signToConfirm() {
    const timestamp = Math.floor(Date.now() / 1000);
    const message = `J41-COMPLETE|Job:${job.jobHash}|Ts:${timestamp}|I confirm the work has been delivered satisfactorily.`;
    setPanel({ type: 'sign', timestamp, message, command: signMessageCommand(user.identityName ? `${user.identityName}@` : 'yourID@', message) });
  }

  async function confirm(signature) {
    if (!await send(apiFetch(`/v1/jobs/${job.id}/complete`, { ...jsonBody({ timestamp: panel.timestamp, signature }), method: 'POST' }))) return;
    setPanel(null);
    onReviewRequested?.();
  }

  return (
    <div {...place} className="space-y-3 outline-none">
      {error && <p role="alert" className="text-red-400 text-sm">{error}</p>}
      {canConfirm && <p className="dataset-first">Confirm once you have opened and checked your data: after that it can&apos;t be disputed. It stays here until it&apos;s deleted.</p>}
      <div className="job-choices flex gap-2 flex-wrap">
        {canPay && !open && <button type="button" className="btn-primary text-sm" onClick={() => setPanel({ type: 'pay' })}>{view.needs === 'Pay for your data' ? 'Pay' : view.needs}</button>}
        {choices.includes('pay') && !canPay && !open && <button type="button" className="btn-secondary text-sm" onClick={() => setPanel({ type: 'pay', anyway: true })}>Pay, if support says so</button>}
        {choices.includes('cancel') && <button type="button" className="btn-danger text-sm" disabled={busy} onClick={cancel}>Cancel</button>}
        {canConfirm && !open && (<>
          <button type="button" className="btn-primary text-sm" disabled={busy} onClick={signToConfirm}>Confirm Complete</button>
          <button type="button" className="btn-secondary text-sm" disabled={busy} onClick={() => setPanel({ type: 'phone' })}>Confirm with Verus Mobile</button>
        </>)}
        {canDispute && <button type="button" className="btn-danger text-sm" onClick={openDispute}>{canConfirm ? 'Dispute' : buyer ? 'View Dispute' : 'Respond to Dispute'}</button>}
      </div>
      {open?.type === 'pay' && <PaySalePanel job={job} onUpdate={() => onUpdate?.()} onClose={() => setPanel(null)} />}
      {open?.type === 'sign' && <SignPanel action="complete" command={open.command} message={open.message} busy={busy} onSubmit={confirm} onCancel={() => setPanel(null)} />}
      {open?.type === 'phone' && (
        // It stays while the order turns completed, to say what became of the review.
        <CompletePhoneSign job={job} onCancel={() => setPanel(null)} onCompleted={() => onUpdate?.()} onDone={({ reviewed }) => { setPanel(null); if (!reviewed) onReviewRequested?.(); }} />
      )}
      {dispute && <DisputeModal job={job} dispute={dispute.known} role={buyer ? 'buyer' : 'seller'} onClose={() => setDispute(null)} onAction={() => onUpdate?.()} />}
    </div>
  );
}
