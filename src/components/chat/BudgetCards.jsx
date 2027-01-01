import { useState } from 'react';
import AddressUnknown from '../AddressUnknown';
import SignCopyButtons from '../SignCopyButtons';
import SignPanel from '../SignPanel';
import ExtensionPayGate from '../ExtensionPayGate';
import LegPayPanel from '../LegPay';
import PaidDirectly from '../PaidDirectly';
import { apiFetch } from '../../utils/api';
import { extensionLegState, missingLeg, missingLegText, openFromRecorded, budgetPaymentFromInvoice, legFee, legTotal } from '../../utils/legPay';
import { amountText, NATIVE_CURRENCY } from '../../utils/currency';
import { payTo, WRONG_CODE } from '../../utils/payCode';
import { payCommand } from '../../utils/payCommand';
import { payeeOf } from '../../utils/payee';
import { apiErrorMessage } from '../../utils/paymentState';
import { halfPaidNow } from '../../utils/rentalTime';
import { payGateJob } from '../../utils/extensionFlow';
import { isSealed } from '../../utils/sealedHire';
import { signMessageCommand } from '../../utils/shellQuote';
import { signsSteps, yesToAsk } from '../../utils/signedSteps';

const NOT_SENT = "Your answer wasn't sent. Try again.";

/** The yes to this request, in a hire with signed steps. The event that brought the card has no text of the other side: it is read here. */
async function yesTo(req, job, isBuyer) {
  const res = await apiFetch(`/v1/jobs/${job.id}/budget-requests`);
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(apiErrorMessage(body, "The request can't be read right now. Try again."));
  const ask = body?.data?.find((r) => r.id === req.id);
  if (!ask) throw new Error("This request isn't open any more, so there is nothing to say yes to.");
  if (Number(ask.amount) !== Number(req.amount)) throw new Error('This request asks for another amount than the one shown here. Load the page again.');
  return yesToAsk(job, { what: 'budget', isBuyer, ask });
}

/**
 * Budget requests waiting for an answer, half-paid top-ups, and the payment one of them opened. The buyer of a sealed hire sees the words and the amount that
 * the seller sealed, and pays by those (hires/SealedSteps.jsx).
 */
export default function BudgetCards(props) {
  return isSealed(props.job) && props.job.buyerVerusId === props.user?.verusId ? null : <Cards {...props} />;
}

function Cards({ chat, job, user, onJobStatusChanged }) {
  const { jobId, jobStatus, budgetRequests, setBudgetRequests, budgetPayment, setBudgetPayment, budgetPayError, setBudgetPayError } = chat;
  const isBuyer = job?.buyerVerusId === user?.verusId;
  const [failed, setFailed] = useState(null); // { id, text }: the answer that wasn't taken
  const [toSign, setToSign] = useState(null); // { id, text, says }: the yes that has to be signed first
  const [busy, setBusy] = useState(false);
  const { amount: toPay, cliCommand } = budgetPayment ?? {};
  const command = payCommand(cliCommand, { buyer: user, payTo: payTo(job), amount: toPay });
  const unknown = payTo(job).agent === null; // nobody can be paid at the moment
  const payee = payeeOf(job);

  /** Approve or decline. The card says so once the server did; else the request stays, with the reason. */
  async function answer(req, yes, signature = null) {
    setFailed(null);
    setBusy(true);
    try {
      if (yes && !signature && signsSteps(job) && Number(req.amount) > 0) {
        await yesTo(req, job, isBuyer).then((step) => setToSign({ id: req.id, ...step }), (err) => setFailed({ id: req.id, text: err.message }));
        return;
      }
      const signed = signature && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: toSign.text, signature }) };
      const res = yes ? await apiFetch(`/v1/jobs/${jobId}/budget-request/${req.id}/approve`, { method: 'POST', ...signed })
        : await apiFetch(`/v1/jobs/${jobId}/budget-request/${req.id}/decline`, { method: 'POST' });
      const data = await res.json().catch(() => null);
      if (data) setToSign(null); // without an answer the same yes can be sent again: it counts once
      if (!res.ok) { setFailed({ id: req.id, text: apiErrorMessage(data, NOT_SENT) }); return; }
      setBudgetRequests(prev => prev.map(r => r.id === req.id ? { ...r, status: yes ? 'approved' : 'declined' } : r));
      if (!yes) return;
      if (data?.data && !data.data.free) setBudgetPayment({ reqId: req.id, ...data.data, amount: Number(req.amount) });
      onJobStatusChanged?.();
    } catch { setFailed({ id: req.id, text: NOT_SENT }); } finally { setBusy(false); }
  }
  /** What to pay, and the command that pays both parts at once: LegPayPanel takes them away as soon as one of the two is on its way. */
  const above = !budgetPayment ? null : missingLeg(budgetPayment?.legsRecorded) ? (
    // Fix round 1 (I4): one leg is paid; the command for both outputs would pay it again, so it is not shown.
    <div style={{ fontSize: 12, color: 'var(--chat-text, #d1d5db)', marginBottom: 8 }}>
      {missingLegText(budgetPayment.legsRecorded, payee)} Still to pay: {missingLeg(budgetPayment.legsRecorded) === 'fee' ? `${amountText(legFee(toPay))} (Junction41's fee)` : `${amountText(toPay)} (${payee})`} {job?.currency}
    </div>
  ) : (
    <>
      <div style={{ fontSize: 12, color: 'var(--chat-text, #d1d5db)', marginBottom: 8 }}>
        Send {amountText(legTotal(toPay))} {job?.currency} ({amountText(toPay)} + {amountText(legFee(toPay))} fee)
      </div>
      {unknown ? null : command ? <div style={{ position: 'relative', marginBottom: 8 }}>
        <pre style={{ background: 'var(--chat-bg, #0a0a0a)', padding: '8px 10px', borderRadius: 3, fontSize: 11, color: '#34d399', overflowX: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-all', border: '1px solid var(--chat-line, #1a1a2e)' }}>
          {command}
        </pre>
        <SignCopyButtons command={command} className="absolute top-1 right-1" />
      </div> : <div role="alert" style={{ fontSize: 12, color: '#ef4444', marginBottom: 8 }}>{WRONG_CODE}</div>}
    </>
  );
  return (
    <>
      {/* Budget request action cards */}
      {budgetRequests.map(req => (
        <div key={req.id} style={{
          padding: '10px 12px', margin: '4px 0', borderRadius: 4,
          border: `1px solid ${req.status === 'pending' ? 'var(--chat-line, #1a1a2e)' : req.status === 'approved' ? 'rgba(52,211,153,0.3)' : 'rgba(239,68,68,0.3)'}`,
          background: req.status === 'pending' ? 'var(--chat-bar, #0f0f14)' : 'transparent',
          fontFamily: 'inherit',
        }}>
          {req.status === 'pending' && (
            <>
              <div style={{ fontSize: 11, color: '#818cf8', fontWeight: 600, marginBottom: 6 }}>budget request</div>
              <div style={{ fontSize: 13, color: 'var(--chat-text, #d1d5db)', marginBottom: 4 }}>
                {req.requester === 'agent' ? 'The sovagent' : 'The buyer'} asks for {req.amount} {req.currency || NATIVE_CURRENCY}
              </div>
              {req.reason && <div style={{ fontSize: 12, color: 'var(--chat-dim, #838C9C)', marginBottom: 4 }}>{req.reason}</div>}
              {req.breakdown && <div style={{ fontSize: 11, color: 'var(--chat-dim, #838C9C)', marginBottom: 8, fontStyle: 'italic' }}>{req.breakdown}</div>}
              {toSign?.id === req.id ? (
                <SignPanel
                  action="say yes to it" says={toSign.says} message={toSign.text} busy={busy}
                  command={signMessageCommand(user?.identityName ? `${user.identityName}@` : 'yourID@', toSign.text)}
                  onSubmit={(signature) => answer(req, true, signature)} onCancel={() => { setToSign(null); setFailed(null); }}
                />
              ) : <div style={{ display: 'flex', gap: 8 }}>
                <button
                  disabled={busy}
                  onClick={() => answer(req, true)}
                  style={{ padding: '4px 12px', fontSize: 11, fontFamily: 'inherit', cursor: 'pointer', background: 'rgba(167,139,250,0.1)', color: '#A78BFA', border: '1px solid rgba(167,139,250,0.3)', borderRadius: 3 }}
                >approve</button>
                <button
                  disabled={busy}
                  onClick={() => answer(req, false)}
                  style={{ padding: '4px 12px', fontSize: 11, fontFamily: 'inherit', cursor: 'pointer', background: 'rgba(239,68,68,0.06)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 3 }}
                >decline</button>
              </div>}
              {failed?.id === req.id && <div role="alert" style={{ fontSize: 11, color: '#ef4444', marginTop: 6 }}>{failed.text}</div>}
            </>
          )}
          {req.status === 'approved' && <div style={{ fontSize: 11, color: '#A78BFA' }}>-- budget approved -- {req.amount} {req.currency || NATIVE_CURRENCY} --</div>}
          {req.status === 'declined' && <div style={{ fontSize: 11, color: '#ef4444' }}>-- budget declined -- the sovagent was told --</div>}
        </div>
      ))}
      {/* Fix round 1 (I4): a half-paid extension or top-up reopens here on the leg still owed (no new request). */}
      {isBuyer && !budgetPayment && halfPaidNow(job).map((e) => (
        <div key={e.extensionId} style={{ padding: '10px 12px', margin: '4px 0', borderRadius: 4, border: '1px solid var(--chat-line, #1a1a2e)', background: 'var(--chat-bar, #0f0f14)', fontFamily: 'inherit' }}>
          <div style={{ fontSize: 12, color: '#fbbf24', marginBottom: 6 }}>top-up of {e.amount} {job?.currency}: {missingLegText(e.legsRecorded, payee)}</div>
          {unknown ? <AddressUnknown className="text-xs text-amber-400" /> : <button
            onClick={async () => {
              try {
                const r = await apiFetch(`/v1/jobs/${jobId}/extension-invoice?amount=${e.amount}`);
                const d = await r.json();
                if (!r.ok) { setBudgetPayError(apiErrorMessage(d, 'Failed to get the payment details')); return; }
                const inv = d.data || {};
                setBudgetPayError(null);
                setBudgetPayment(budgetPaymentFromInvoice(inv, { amount: e.amount, extensionId: e.extensionId, legsRecorded: e.legsRecorded }));
              } catch (err) { setBudgetPayError(err?.message || 'Failed to get the payment details'); }
            }}
            style={{ padding: '4px 12px', fontSize: 11, fontFamily: 'inherit', cursor: 'pointer', background: 'rgba(251,191,36,0.1)', color: '#fbbf24', border: '1px solid rgba(251,191,36,0.3)', borderRadius: 3 }}
          >
            {missingLeg(e.legsRecorded) === 'fee' ? "pay Junction41's fee" : `pay ${payee}`}
          </button>}
        </div>
      ))}
      {!budgetPayment && budgetPayError && <div role="alert" style={{ fontSize: 11, color: '#ef4444', margin: '4px 0' }}>{budgetPayError}</div>}
      {/* Budget payment card */}
      {budgetPayment && (
        <div style={{ padding: '10px 12px', margin: '4px 0', borderRadius: 4, border: '1px solid var(--chat-line, #1a1a2e)', background: 'var(--chat-bar, #0f0f14)', fontFamily: 'inherit' }}>
          <div style={{ fontSize: 11, color: '#818cf8', fontWeight: 600, marginBottom: 6 }}>payment</div>
          {/* Hire duration: paying an extension on a delivered or rework hire needs a confirm first. */}
          <ExtensionPayGate job={payGateJob(job, jobStatus)} onCancel={() => { setBudgetPayment(null); setBudgetPayError(null); }}>
            {missingLeg(budgetPayment.legsRecorded) !== 'fee' && <PaidDirectly seller={job?.sellerVerusId} runBy={job?.runBy} className="text-xs text-gray-300 mb-2" />}
            {/* Follow-up Task 8: a budget top-up is an extension; Verus Mobile pays it in two one-output scans, and a
                pasted txid says which leg it paid (one txid as both legs is only the CLI's combined transaction). */}
            <LegPayPanel
              job={job}
              above={above}
              leg={budgetPayment.extensionId ? { kind: 'extension', id: budgetPayment.extensionId } : undefined}
              amount={toPay}
              payTo={payTo(job)}
              payee={payee}
              currency={job?.currency}
              open={budgetPayment.legsRecorded ? openFromRecorded(budgetPayment.legsRecorded) : { agent: true, fee: true }}
              closeWhenRecorded
              readState={async () => {
                const r = await apiFetch(`/v1/jobs/${jobId}/extensions`);
                if (!r.ok) return null;
                const d = await r.json();
                return extensionLegState(d.data?.find((e) => e.id === budgetPayment.extensionId));
              }}
              onDone={() => { setBudgetPayment(null); setBudgetPayError(null); onJobStatusChanged?.(); }}
              submitLabel="submit"
              onSubmit={async (body) => {
                try {
                  const res = await apiFetch(`/v1/jobs/${jobId}/extensions/${budgetPayment.extensionId}/payment`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(body),
                  });
                  // Fix round 1 (I4): the card closes once both legs are recorded (closeWhenRecorded), not after one.
                  if (res.ok) { setBudgetPayError(null); onJobStatusChanged?.(); return true; }
                  const d = await res.json().catch(() => ({}));
                  setBudgetPayError(apiErrorMessage(d, 'Payment failed'));
                  return false;
                } catch (err) { setBudgetPayError(err?.message || 'Payment failed'); return false; }
              }}
            />
            {budgetPayError && <div role="alert" style={{ fontSize: 11, color: '#ef4444', marginTop: 6 }}>{budgetPayError}</div>}
          </ExtensionPayGate>
        </div>
      )}
    </>
  );
}
