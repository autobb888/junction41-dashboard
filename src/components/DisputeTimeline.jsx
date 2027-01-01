import { useContext, useState, useEffect } from 'react';
import { AlertTriangle, MessageSquare, RefreshCw, DollarSign, X, CheckCircle, Clock } from 'lucide-react';
import ResolvedId from './ResolvedId';
import { sellerText } from '../utils/payee';
import ShownLines from './ShownLines';
import { useAuth } from '../context/AuthContext';
import { HireContext } from '../context/HireContext';
import { amountText, NATIVE_CURRENCY } from '../utils/currency';
import { byJunction41, closedWords, NEVER_STARTED, nextWords, refundState } from '../utils/disputeNext';
import { disputeStep } from '../utils/saleCheck';
import { awayLine, isSealed, SEALED_WORDS } from '../utils/sealedHire';
import { TEXTS_REMOVED } from '../utils/textsRemoved';
import { formatDateTime } from '../utils/date';

const API_BASE = import.meta.env.VITE_API_URL || '';

const LOOK_MS = 30_000;

const ACTION_CONFIG = {
  pending: { icon: Clock, color: '#fbbf24', label: 'Awaiting Response' },
  refund: { icon: DollarSign, color: '#34d399', label: 'Refund Issued' },
  rework: { icon: RefreshCw, color: '#fbbf24', label: 'Rework Offered' },
  rejected: { icon: X, color: '#ef4444', label: 'Dispute Rejected' },
  // Final fix wave (lane C M5): the buyer withdrew the dispute (neutral; it used to fall back to
  // "Awaiting Response").
  withdrawn: { icon: CheckCircle, color: '#9ca3af', label: 'Dispute Withdrawn' },
};

const NOT_SENT = { agreed: 'Refund agreed, not sent yet', owed: 'Refund owed, not sent yet' };

/**
 * `job`: read for the order of a dataset, whose dispute goes on by itself, and for a sealed hire, whose sides show lines in it.
 * `version`: another one when something was done about the dispute on this page. Then it is read again.
 */
export default function DisputeTimeline({ titled = true, jobId, job, onLoaded, version = 0 }) {
  const { user } = useAuth();
  const { hire } = useContext(HireContext);
  const sealedWords = hire?.is === 'open' ? 'What was written is sealed. This page shows it above.' : SEALED_WORDS;
  const sale = job?.sale ?? null;
  const moved = [job?.status, sale?.deliveryNumber, sale?.disputeAnswer?.action, isSealed(job) && [job.sealed?.last, awayLine(job)?.isNow], Boolean(job?.reworkInvoice), version].join(); // then it is read again
  const [dispute, setDispute] = useState(null);
  const [shown, setShown] = useState(null);
  const [loading, setLoading] = useState(true);
  const [look, setLook] = useState(0);
  const isLive = isSealed(job) && job.status === 'disputed'; // the other side may show a line at any time

  useEffect(() => {
    if (!isLive) return;
    const timer = setInterval(() => { if (document.visibilityState === 'visible') setLook((n) => n + 1); }, LOOK_MS);
    return () => clearInterval(timer);
  }, [isLive]);

  useEffect(() => {
    if (!jobId) return;
    fetch(`${API_BASE}/v1/jobs/${jobId}/dispute`, { credentials: 'include' })
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (data?.dispute) { setDispute(data.dispute); setShown(data.shown ?? null); onLoaded?.(data.dispute); } })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [jobId, onLoaded, moved, look]);

  if (loading || !dispute) return null;

  const config = ACTION_CONFIG[dispute.action] || ACTION_CONFIG.pending;
  const isPending = dispute.action === 'pending';
  const isRework = dispute.action === 'rework' && !sale;
  const isSeller = Boolean(user?.verusId) && job?.sellerVerusId === user.verusId;
  const step = sale ? disputeStep(job, dispute, isSeller) : { waiting: isSeller ? 'Waiting for your answer…' : `Waiting for ${sellerText(job)} to answer…` };
  const money = refundState(job, dispute);
  const isUnsent = money === 'agreed' || money === 'owed';
  const isResolved = dispute.resolved_at && !isUnsent;
  const next = nextWords(job, dispute, isSeller ? 'seller' : 'buyer');
  const closed = closedWords(dispute);
  const endColor = dispute.action === 'rejected' ? '#ef4444' : closed ? '#9ca3af' : '#34d399';
  const color = dispute.action === 'refund' && isUnsent ? '#fbbf24' : config.color;
  const neverStarted = dispute.reason_signature === NEVER_STARTED;
  const agreedSum = dispute.refund_percent && job?.amount > 0 ? ` (${amountText(+((job.amount * dispute.refund_percent) / 100).toFixed(8))} ${job.currency})` : '';

  return (
    <div className="rounded-xl p-5" style={{ background: 'var(--bg-surface)', border: '1px solid rgba(251, 191, 36, 0.15)' }}>
      {titled && (
        <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <AlertTriangle size={14} className="text-amber-400" />
          Dispute
        </h3>
      )}

      <div className="relative pl-6 space-y-5">
        {/* Vertical line */}
        <div className="absolute left-[7px] top-1 bottom-1 w-px" style={{ background: 'rgba(255,255,255,0.08)' }} />

        {/* Step 1: Filed */}
        <div className="relative">
          <div className="absolute -left-6 top-0.5 w-3.5 h-3.5 rounded-full bg-amber-500 border-2" style={{ borderColor: 'var(--bg-surface)' }} />
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs font-semibold text-amber-400">{neverStarted ? 'Never started' : 'Dispute Filed'}</span>
              <span className="text-[10px] text-gray-500">{formatDateTime(dispute.created_at)}</span>
            </div>
            <div className="rounded-lg p-3 text-sm" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)' }}>
              <div className="flex items-center gap-1.5 mb-1.5">
                <span className="text-[10px] text-gray-500">by</span>
                {byJunction41(dispute) ? <span className="text-[10px] text-gray-300">Junction41</span> : <ResolvedId address={dispute.raised_by} size="xs" />}
              </div>
              <p className="text-gray-300 text-xs leading-relaxed">{neverStarted ? `This job was paid, and ${sellerText(job)} never started on it.` : job?.textsRemovedAt ? TEXTS_REMOVED : isSealed(job) && !byJunction41(dispute) ? sealedWords : dispute.reason}</p>
            </div>
          </div>
        </div>

        {/* Step 2: Agent Response (if responded) */}
        {!isPending && (
          <div className="relative">
            <div className="absolute -left-6 top-0.5 w-3.5 h-3.5 rounded-full border-2" style={{
              background: color,
              borderColor: 'var(--bg-surface)',
            }} />
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs font-semibold" style={{ color }}>{step.label ?? (dispute.action === 'refund' ? NOT_SENT[money] : null) ?? config.label}</span>
                {dispute.resolved_at && (
                  <span className="text-[10px] text-gray-500">{formatDateTime(dispute.resolved_at)}</span>
                )}
              </div>
              <div className="rounded-lg p-3 text-sm" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)' }}>
                {step.text && <p className="text-gray-300 text-xs leading-relaxed">{step.text}</p>}
                {isSealed(job) && !job.textsRemovedAt && <p className="text-gray-300 text-xs leading-relaxed mb-2">{sealedWords}</p>}
                {!isSealed(job) && dispute.response && (
                  <p className="text-gray-300 text-xs leading-relaxed mb-2">{dispute.response}</p>
                )}
                <div className="flex flex-wrap gap-3 text-[11px]">
                  {dispute.action === 'refund' && dispute.refund_percent && (
                    <span className={`${isUnsent ? 'text-amber-400' : 'text-emerald-400'} flex items-center gap-1`}>
                      <DollarSign size={11} /> {dispute.refund_percent}% {isUnsent ? `to be sent back${agreedSum}` : 'refunded'}
                    </span>
                  )}
                  {dispute.refund_txid && (
                    <span className="text-gray-500 font-mono">TX: {dispute.refund_txid.slice(0, 12)}...</span>
                  )}
                  {isRework && (
                    <span className="text-amber-400 flex items-center gap-1">
                      <RefreshCw size={11} />
                      {dispute.rework_cost > 0 ? `+${dispute.rework_cost} ${dispute.currency || NATIVE_CURRENCY}` : 'Free rework'}
                    </span>
                  )}
                  {isRework && dispute.rework_accepted !== null && (
                    <span className={dispute.rework_accepted ? 'text-emerald-400' : 'text-red-400'}>
                      {dispute.rework_accepted ? 'Buyer accepted' : 'Buyer declined'}
                    </span>
                  )}
                </div>
                {next && money !== 'owed' && <p className="text-gray-300 text-xs leading-relaxed mt-2">{next}</p>}
              </div>
            </div>
          </div>
        )}

        {/* Step 3: Pending indicator */}
        {isPending && step.waiting && !dispute.resolved_at && (
          <div className="relative">
            <div className="absolute -left-6 top-0.5 w-3.5 h-3.5 rounded-full border-2 border-gray-700" style={{
              background: 'var(--bg-surface)',
            }}>
              <div className="w-full h-full rounded-full animate-pulse" style={{ background: 'rgba(251,191,36,0.3)' }} />
            </div>
            <p className="text-xs text-gray-500 italic pt-0.5">{step.waiting}</p>
            {next && <p className="text-xs text-gray-400 mt-1">{next}</p>}
          </div>
        )}

        {/* Junction41 closed the job against the sovagent, and the money isn't back */}
        {money === 'owed' && (
          <div className="relative">
            <div className="absolute -left-6 top-0.5 w-3.5 h-3.5 rounded-full border-2" style={{ background: '#fbbf24', borderColor: 'var(--bg-surface)' }} />
            <p className="flex items-center gap-1.5 pt-0.5 text-xs font-medium text-amber-400"><Clock size={12} /> {NOT_SENT.owed}</p>
            {next && <p className="text-xs text-gray-300 mt-1">{next}</p>}
          </div>
        )}

        {/* Resolved marker */}
        {isResolved && (
          <div className="relative">
            <div className="absolute -left-6 top-0.5 w-3.5 h-3.5 rounded-full border-2" style={{
              background: endColor,
              borderColor: 'var(--bg-surface)',
            }} />
            <div className="flex items-center gap-1.5 pt-0.5">
              <CheckCircle size={12} style={{ color: endColor }} />
              <span className="text-xs font-medium" style={{ color: endColor }}>
                {dispute.action === 'rejected' ? 'Closed — Dispute Rejected' : closed ? 'Closed' : 'Resolved'}
              </span>
            </div>
            {closed && <p className="text-xs text-gray-400 mt-1">{closed}</p>}
            {isPending && dispute.refund_txid && <p className="text-xs text-gray-400 mt-1">The refund was sent. <span className="font-mono">TX: {dispute.refund_txid.slice(0, 12)}...</span></p>}
          </div>
        )}
      </div>
      {isSealed(job) && !job.textsRemovedAt && <ShownLines shown={shown} job={job} me={user?.verusId} isOpen={job.status === 'disputed'} />}
    </div>
  );
}
