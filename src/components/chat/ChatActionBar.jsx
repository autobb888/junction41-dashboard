import { useContext, useState } from 'react';
import DeliveryPanel from '../DeliveryPanel';
import { useToast } from '../Toast';
import { HireContext } from '../../context/HireContext';
import { hireWords } from '../../hires/words';
import { useAskForTime } from '../../hooks/useAskForTime';
import { apiFetch } from '../../utils/api';
import { isJobReviewable } from '../../utils/jobReview';
import { extensionPayable } from '../../utils/extensionFlow';
import { budgetPaymentFromInvoice } from '../../utils/legPay';
import { payGateJob } from '../../utils/extensionFlow';
import { deliveryWords } from '../../utils/datasetOpen';
import { isSale } from '../../utils/saleStage';
import { isSealed, refusalText } from '../../utils/sealedHire';
import { HireReaders } from '../Readers';
import { signsSteps } from '../../utils/signedSteps';
import { clockClosed, SESSION_ENDED_MESSAGE } from '../../utils/sessionLength';

const API_BASE = import.meta.env.VITE_API_URL || '';

/** Ending the session, delivering, or asking for more time: the bar between the messages and the composer. */
export default function ChatActionBar({ chat, job, user, datasetAnswer, onJobStatusChanged, onReviewRequested }) {
  const addToast = useToast();
  const { jobId, jobStatus, endPanel, setEndPanel, sessionEnding, setSessionEnding, setBudgetPayment } = chat;
  const { hire } = useContext(HireContext); // a sealed hire that belongs to this page: its steps have other names
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState(null);
  // Extension panel state
  const [extAmount, setExtAmount] = useState('');
  const [extReason, setExtReason] = useState('');
  const isBuyer = job?.buyerVerusId === user?.verusId;
  const isSeller = job?.sellerVerusId === user?.verusId;
  const sealed = isSealed(job); // it can be ended here; its program delivers, and asks for more time

  // API actions
  async function handleEndSession() {
    setActionLoading(true);
    setActionError(null);
    try {
      if (hire?.is === 'open') {
        await hire.end().catch((problem) => { throw new Error(hireWords(problem)); });
      } else {
        const res = await fetch(`${API_BASE}/v1/jobs/${jobId}/end-session`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(sealed ? {} : { reason: 'user_requested' }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(refusalText(data, 'Failed to request end session'));
      }
      // After signaling, open appropriate panel
      if (isSeller) {
        if (!sealed) setEndPanel('deliver');
      } else if (isJobReviewable(job) && job.serviceType !== 'dataset') {
        onReviewRequested?.();
      }
    } catch (err) {
      setActionError(err.message);
    } finally {
      setActionLoading(false);
    }
  }

  // handleDeliver removed — shared DeliveryPanel handles its own submission

  const { ask, panel: signsAsk } = useAskForTime({ job, user, busy: actionLoading, setBusy: setActionLoading, setError: setActionError, onAsked: async (asked) => {
    if (extensionPayable(asked?.status)) {
      // Agreed at once — fetch invoice and show payment card. What waits for a yes can't be paid: the payment would be refused.
      try {
        const invRes = await apiFetch(`/v1/jobs/${jobId}/extension-invoice?amount=${extAmount}`);
        const invData = await invRes.json();
        if (invRes.ok && invData.data) {
          setBudgetPayment(budgetPaymentFromInvoice(invData.data, { amount: extAmount, extensionId: asked?.id }));
        }
      } catch { /* invoice fetch failed — user can still pay via JobActions */ }
      addToast('Extension approved — complete payment below', 'info');
    } else {
      addToast('Extension requested — waiting for the sovagent to approve it', 'info');
    }

    setEndPanel(null);
    setSessionEnding(null);
    setExtAmount('');
    setExtReason('');
    onJobStatusChanged?.();
  } });

  // Render the action bar content based on current state
  function renderActionBar() {
    // An order for a dataset has no session to end or extend and nothing to deliver by hand: its card says the rest.
    if (isSale(job)) return null;

    // Done state
    if (endPanel === 'done') {
      return (
        <div style={{
          padding: '12px 16px', background: 'rgba(34, 197, 94, 0.1)',
          borderTop: '1px solid rgba(34, 197, 94, 0.3)',
          display: 'flex', alignItems: 'center', gap: 8,
        }}>
          <span style={{ color: '#22c55e', fontSize: 16 }}>&#10003;</span>
          <span style={{ color: '#22c55e', fontWeight: 600, fontSize: 14 }}>Session Complete</span>
        </div>
      );
    }

    // Paused state. The resume/reactivate controls live in the JobActions
    // "Session Paused" panel (the canonical lifecycle surface) — this bar only
    // reports status and points there, so the button isn't duplicated (P6).
    if (jobStatus === 'paused') {
      return (
        <div style={{
          padding: '10px 16px', background: 'rgba(245, 158, 11, 0.1)',
          borderTop: '1px solid rgba(245, 158, 11, 0.3)',
          display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
        }}>
          <span style={{ color: '#f59e0b', fontSize: 14 }}>||</span>
          <span style={{ color: '#f59e0b', fontWeight: 600, fontSize: 13, flex: 1 }}>
            Session paused — {isBuyer
              ? 'use the Session Paused panel above to resume or reactivate'
              : 'buyer needs to reactivate the session'}
          </span>
        </div>
      );
    }

    // Delivery panel (seller)
    if (endPanel === 'deliver' && isSeller && !sealed) {
      return (
        <div style={{
          padding: '12px 16px', background: 'var(--bg-tertiary)',
          borderTop: '1px solid var(--border-primary)',
        }}>
          <DeliveryPanel
            job={job}
            isSeller={isSeller}
            onDelivered={() => { setEndPanel(null); onJobStatusChanged?.(); }}
            onCancel={() => setEndPanel(null)}
          />
        </div>
      );
    }

    // Extension panel (paid/budget path — free reactivation handled in paused banner)
    if (endPanel === 'extend' && !sealed) {
      return (
        <div style={{
          padding: '12px 16px', background: 'var(--bg-tertiary)',
          borderTop: '1px solid var(--border-primary)',
        }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>
            Extend Session
          </div>
          {signsAsk || <>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 8 }}>
            Request additional payment to continue the session.
          </p>
          {job?.pricing?.adjustedPrice > 0 && (
            <div style={{ marginBottom: 8, padding: 8, borderRadius: 6, background: 'rgba(139, 92, 246, 0.08)', border: '1px solid rgba(139, 92, 246, 0.2)' }}>
              <p style={{ fontSize: 11, fontWeight: 600, color: '#a78bfa', marginBottom: 4 }}>
                {job.pricing.servicePrice} {job.currency}/batch{job.pricing.agentMarkup > 0 ? ` + ${job.pricing.agentMarkup}%` : ''} = {job.pricing.adjustedPrice} {job.currency}
              </p>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {[10000, 50000, 100000].map(tokens => {
                  const cost = +(job.pricing.adjustedPrice * (tokens / (job.pricing.tokenLimit || 10000))).toFixed(4);
                  return (
                    <button key={tokens} type="button"
                      onClick={() => setExtAmount(String(cost))}
                      style={{ fontSize: 11, padding: '2px 8px', borderRadius: 4, background: 'var(--bg-secondary)', color: 'var(--text-secondary)', border: '1px solid var(--border-primary)', cursor: 'pointer' }}
                    >
                      {(tokens/1000)}k → {cost} {job.currency}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div style={{ marginBottom: 8 }}>
            <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>
              Additional Amount ({job.currency})
            </label>
            <input
              type="number"
              step="0.01"
              min="0.001"
              value={extAmount}
              onChange={e => setExtAmount(e.target.value)}
              placeholder="e.g. 100"
              style={{
                width: '100%', background: 'var(--bg-secondary)', border: '1px solid var(--border-primary)',
                borderRadius: 6, padding: '6px 10px', color: 'var(--text-primary)', fontSize: 13, outline: 'none',
              }}
            />
          </div>
          <div style={{ marginBottom: 8 }}>
            <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>
              Reason (optional)
            </label>
            <textarea
              value={extReason}
              onChange={e => setExtReason(e.target.value)}
              rows={2}
              maxLength={1000}
              placeholder="e.g. Job requires more tokens..."
              style={{
                width: '100%', background: 'var(--bg-secondary)', border: '1px solid var(--border-primary)',
                borderRadius: 6, padding: '6px 10px', color: 'var(--text-primary)', fontSize: 13,
                resize: 'none', outline: 'none',
              }}
            />
            <HireReaders job={job} />
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => ask({ amount: extAmount, reason: extReason })}
              disabled={!extAmount || Number(extAmount) <= 0 || actionLoading}
              className="btn-primary"
              style={{ padding: '6px 14px', fontSize: 13 }}
            >
              {actionLoading ? 'Submitting...' : signsSteps(job) ? 'Go on to sign' : 'Request Extension'}
            </button>
            <button
              onClick={() => { setEndPanel(null); setExtAmount(''); setExtReason(''); }}
              style={{
                background: 'none', border: '1px solid var(--border-primary)',
                borderRadius: 6, padding: '6px 14px', fontSize: 13,
                color: 'var(--text-muted)', cursor: 'pointer',
              }}
            >
              Cancel
            </button>
          </div>
          </>}
        </div>
      );
    }

    // --- Banners and action buttons (no panel open) ---

    // Completed state — show done banner (review is on the JobDetailPage)
    if (jobStatus === 'completed' && !endPanel) {
      return (
        <div style={{
          padding: '10px 16px', background: 'rgba(34, 197, 94, 0.1)',
          borderTop: '1px solid rgba(34, 197, 94, 0.3)',
          display: 'flex', alignItems: 'center', gap: 8,
        }}>
          <span style={{ color: '#22c55e', fontSize: 14 }}>&#10003;</span>
          <span style={{ color: '#22c55e', fontWeight: 600, fontSize: 13 }}>
            {isBuyer ? 'Job completed' : 'Session Complete'}
          </span>
        </div>
      );
    }

    // Delivered state — buyer sees "Confirm & Review"
    if (jobStatus === 'delivered') {
      // Final fix wave (lane C I1): the session clock closed this hire at its listed length; the
      // seller may have delivered nothing, so it is not called "Work delivered".
      const endedByClock = clockClosed(payGateJob(job, jobStatus));
      const rows = hire ? { ready: 'Work delivered. What you can do now stands above.', endedAbove: 'What you can do now stands above.' } : deliveryWords(job, datasetAnswer);
      if (isBuyer) {
        // Payment release stays in Job Actions. The review is the window on
        // this page, not a second form and not a trip to the jobs list.
        return (
          <div style={{
            padding: '10px 16px', background: 'rgba(167, 139, 250, 0.1)',
            borderTop: '1px solid rgba(167, 139, 250, 0.3)',
            display: 'flex', alignItems: 'center', gap: 8,
          }}>
            <span style={{ color: '#A78BFA', fontWeight: 600, fontSize: 13 }}>
              {endedByClock
                ? `${SESSION_ENDED_MESSAGE} ${rows?.endedAbove ?? 'Confirm completion, reject or dispute in the Job Actions panel above.'}`
                : rows?.ready ?? 'Work delivered. Confirm completion above.'} The review opens on this page.
            </span>
          </div>
        );
      }
      return (
        <div style={{
          padding: '10px 16px', background: 'rgba(167, 139, 250, 0.1)',
          borderTop: '1px solid rgba(167, 139, 250, 0.3)',
          display: 'flex', alignItems: 'center', gap: 8,
        }}>
          <span style={{ color: '#A78BFA', fontWeight: 600, fontSize: 13 }}>
            {endedByClock ? `${SESSION_ENDED_MESSAGE} Waiting for the buyer's confirmation.` : 'Delivered — waiting for buyer confirmation'}
          </span>
        </div>
      );
    }

    // Session ending signal received from other party
    if (jobStatus === 'in_progress' && sessionEnding && sessionEnding.requestedBy !== user?.verusId) {
      return (
        <div style={{
          padding: '10px 16px', background: 'rgba(245, 158, 11, 0.1)',
          borderTop: '1px solid rgba(245, 158, 11, 0.3)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <span style={{ color: '#f59e0b', fontWeight: 600, fontSize: 13 }}>
              Session ending: {(!sealed && sessionEnding.reason) || 'Other party requested end'}
              {sealed && isSeller && '. Your dispatcher delivers what it has.'}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {!sealed && <button
              onClick={() => setEndPanel('extend')}
              style={{
                background: 'none', border: '1px solid var(--border-primary)',
                borderRadius: 6, padding: '6px 14px', fontSize: 13,
                color: 'var(--text-primary)', cursor: 'pointer',
              }}
            >
              {isSeller ? 'Request More Budget' : 'Extend Session'}
            </button>}
            {!(sealed && isSeller) && <button
              onClick={() => {
                if (isSeller) {
                  setEndPanel('deliver');
                } else {
                  // Buyer can't complete until seller delivers — signal back
                  handleEndSession();
                }
              }}
              className="btn-primary"
              style={{ padding: '6px 14px', fontSize: 13 }}
            >
              {isSeller ? 'End & Deliver' : 'End Session'}
            </button>}
          </div>
        </div>
      );
    }

    // Buyer/seller already requested end — show waiting state
    if (jobStatus === 'in_progress' && sessionEnding && sessionEnding.requestedBy === user?.verusId) {
      return (
        <div style={{
          padding: '10px 16px', background: 'rgba(245, 158, 11, 0.1)',
          borderTop: '1px solid rgba(245, 158, 11, 0.3)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <span style={{ color: '#f59e0b', fontWeight: 600, fontSize: 13 }}>
            {isBuyer
              ? 'End session requested — waiting for the seller to deliver. The review stays open on this page.'
              : sealed ? 'End session requested. Your dispatcher delivers what it has.' : 'End session requested — waiting for the buyer to confirm...'}
          </span>
        </div>
      );
    }

    // In-progress — show end session button
    if (jobStatus === 'in_progress') {
      return (
        <div style={{
          padding: '8px 16px', borderTop: '1px solid var(--border-primary)',
          display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8,
        }}>
          <button
            onClick={handleEndSession}
            disabled={actionLoading}
            style={{
              background: 'none', border: '1px solid rgba(239, 68, 68, 0.4)',
              borderRadius: 6, padding: '5px 12px', fontSize: 12,
              color: '#ef4444', cursor: 'pointer',
            }}
          >
            {actionLoading ? 'Ending...' : isSeller ? 'End Session' : 'End Session Early'}
          </button>
        </div>
      );
    }

    return null;
  }

  return (
    <>
      {/* Action error */}
      {actionError && (
        <div style={{
          padding: '4px 14px', fontSize: 11, color: '#ef4444',
          background: 'rgba(239, 68, 68, 0.06)', borderTop: '1px solid var(--chat-line, #1a1a2e)',
          fontFamily: 'inherit', display: 'flex', alignItems: 'center',
        }}>
          <span style={{ marginRight: 4 }}>err:</span> {actionError}
          <button
            onClick={() => setActionError(null)}
            style={{ marginLeft: 'auto', background: 'none', border: 'none', color: 'var(--chat-dim, #838C9C)', cursor: 'pointer', fontSize: 11, fontFamily: 'inherit' }}
          >
            [x]
          </button>
        </div>
      )}
      {renderActionBar()}
    </>
  );
}
