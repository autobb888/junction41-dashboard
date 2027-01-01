import { useContext, useEffect, useId, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { HireContext } from '../../context/HireContext';
import { useStep } from '../../hooks/useStep';
import { apiFetch } from '../../utils/api';
import { jsonBody } from '../../utils/fetchWithin';
import { saidOf } from '../../utils/goods';
import { apiErrorMessage } from '../../utils/paymentState';
import { DISPUTE_UNREAD, fetchDispute } from '../../utils/readDispute';
import { MEANT_THIS } from '../../utils/legPay';
import { saleView } from '../../utils/saleStage';
import { isSealed, stepBody } from '../../utils/sealedHire';
import { signMessageCommand } from '../../utils/shellQuote';
import CompletePhoneSign from '../CompletePhoneSign';
import DisputeModal from '../DisputeModal';
import SealedSteps from '../hires/SealedSteps';
import SignPanel from '../SignPanel';
import PaySalePanel from './PaySalePanel';

/** The way that the order was made with comes first. */
const CONFIRM = [{ by: 'phone', label: 'Confirm with Verus Mobile' }, { by: 'command', label: 'Confirm with a command' }];
const NO_STEPS = { panelOpen: false, extensionRequests: 0, budgetRequests: 0, extensionsToPay: 0, extensions: [] };

/**
 * What can be done with an order for a dataset: cancel it before its data is ready, pay it, confirm it, dispute it. The
 * seller's program does the rest by itself. It takes the props of JobActions, which draws it for such an order.
 *
 * A sealed one is paid only where its hire is open and what the seller has ready was held against the order (`why`, hires/agreed.js), and its buyer says yes or
 * complains as in any other sealed hire (SealedSteps). Where a program made it, that is done here without words.
 */
export default function SaleActions({ job, away, onUpdate, autoOpenPayment, onAutoOpenConsumed, onReviewRequested, reviewWithStep, onStateChange, extensionsVersion = 0, ask }) {
  const { user } = useAuth();
  const buyer = job.buyerVerusId === user?.verusId;
  const seller = job.sellerVerusId === user?.verusId;
  const view = saleView(job, { seller });
  const ends = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [panel, setPanel] = useState(null); // { type: 'pay' | 'phone' | 'sign', … }
  const [disputing, setDisputing] = useState(null); // { known }: its window is open

  const { hire, why } = useContext(HireContext);
  const isMineSealed = buyer && isSealed(job);
  const bySteps = isMineSealed && (hire?.is === 'open' || job.hire?.form === 'signdata');
  const [steps, setSteps] = useState(NO_STEPS);
  const { step } = view;
  const canPay = view.canPay && !why;
  const choices = why ? view.choices.filter((choice) => choice !== 'pay') : view.choices;
  const toPay = canPay || step === 3;
  const place = useStep(null); // it has the focus when a button of its own goes
  const canConfirm = choices.includes('confirm') && !bySteps;
  const canDispute = choices.includes('dispute') && !bySteps;

  // The order may move on while something is open here, by Junction41 or by somebody on another device. What can't be done any
  // more closes, for good; and a refusal goes, because the card says what is true now.
  const [status, setStatus] = useState(job.status);
  if (status !== job.status) { setStatus(job.status); setError(null); }
  const stillOpen = {
    pay: toPay || (step && panel?.anyway), // beside a payment that can't be matched only if it was asked for
    sign: canConfirm,
    phone: canConfirm || job.status === 'completed', // it stays to say what became of the review
  };
  const open = panel && stillOpen[panel.type] ? panel : null;
  if (panel && !open) setPanel(null);
  const isFiled = ['disputed', 'defaulted'].includes(job.status);
  const dispute = disputing && canDispute && Boolean(disputing.known) === isFiled ? disputing : null;
  if (disputing && !dispute) setDisputing(null);

  const panelOpen = Boolean(open || dispute) || steps.panelOpen;
  useEffect(() => { onStateChange?.({ ...steps, panelOpen }); }, [panelOpen, steps, onStateChange]);

  useEffect(() => {
    if (!autoOpenPayment || !toPay) return;
    setPanel({ type: 'pay' });
    onAutoOpenConsumed?.();
  }, [autoOpenPayment, toPay, onAutoOpenConsumed]);

  async function openDispute() {
    if (!isFiled) { setDisputing({ known: null }); return; }
    setBusy(true);
    setError(null);
    const known = await fetchDispute(job.id);
    if (known) setDisputing({ known });
    else setError(DISPUTE_UNREAD);
    setBusy(false);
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
      onUpdate?.(); // it may have done it, and only the answer got lost
    }
    setBusy(false);
    return done;
  }

  const cancel = () => send(apiFetch(`/v1/jobs/${job.id}/cancel`, { ...jsonBody(stepBody(job)), method: 'POST' }));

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
      {view.canPay && why && <p role="status">{why}</p>}
      {bySteps && choices.includes('confirm') && <p className="dataset-first">{saidOf(job.sale, "Accept once you have opened and checked your data. After that a dispute isn't possible any more. The data stays here until it's deleted.")}</p>}
      {canConfirm && <p id={ends} className="dataset-first">{saidOf(job.sale, "Confirm once you have opened and checked your data. After you confirm, a dispute is no longer possible. The data stays here until it's deleted.")}</p>}
      <div className="job-choices flex gap-2 flex-wrap">
        {canPay && !open && <button type="button" className="btn-primary text-sm" onClick={() => setPanel({ type: 'pay' })}>{!view.parts.agent && !view.parts.fee ? 'Pay' : view.needs}</button>}
        {choices.includes('pay') && !canPay && !open && <button type="button" className="btn-secondary text-sm" onClick={() => setPanel({ type: 'pay', anyway: true })}>{view.isMeant ? MEANT_THIS : 'Pay, if support says so'}</button>}
        {choices.includes('cancel') && <button type="button" className="btn-danger text-sm" disabled={busy} onClick={cancel}>Cancel</button>}
        {canConfirm && !open && (view.openedWith === 'phone' ? CONFIRM : [...CONFIRM].reverse()).map(({ by, label }, i) => (
          <button key={by} type="button" className={`${i === 0 ? 'btn-primary' : 'btn-secondary'} text-sm`} disabled={busy} aria-describedby={ends} onClick={by === 'phone' ? () => setPanel({ type: 'phone' }) : signToConfirm}>{label}</button>
        ))}
        {canDispute && <button type="button" className="btn-danger text-sm" disabled={busy} onClick={openDispute}>{canConfirm ? 'Dispute' : buyer ? 'View Dispute' : job.status === 'defaulted' ? 'Pay the refund' : 'Respond to Dispute'}</button>}
      </div>
      {open?.type === 'pay' && <PaySalePanel job={job} away={away} onUpdate={() => onUpdate?.()} onClose={() => setPanel(null)} />}
      {open?.type === 'sign' && <SignPanel action="complete" command={open.command} message={open.message} busy={busy} onSubmit={confirm} onCancel={() => setPanel(null)} />}
      {open?.type === 'phone' && (
        // It stays while the order turns completed, to say what became of the review.
        <CompletePhoneSign job={job} onCancel={() => setPanel(null)} onCompleted={() => onUpdate?.()} onDone={({ reviewed }) => { setPanel(null); if (!reviewed) onReviewRequested?.(); }} />
      )}
      {bySteps && <SealedSteps job={job} news={extensionsVersion} command={ask} onUpdate={onUpdate} onState={setSteps} review={reviewWithStep} />}
      {dispute && <DisputeModal job={job} dispute={dispute.known} role={buyer ? 'buyer' : 'seller'} onClose={() => setDisputing(null)} onAction={() => onUpdate?.()} />}
    </div>
  );
}
