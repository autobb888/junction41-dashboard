import { useState, useRef, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from './Toast';
import SignCopyButtons from './SignCopyButtons';
import { signMessageCommand } from '../utils/shellQuote';
import AuthenticityRulesLine from './AuthenticityRulesLine';
import { REVIEWABLE_STATUSES } from '../utils/jobReview';

const API_BASE = import.meta.env.VITE_API_URL || '';

const STAR_LABELS = ['Terrible', 'Poor', 'Okay', 'Good', 'Excellent'];

/**
 * Build the review sign message client-side (matches server's generateReviewMessage exactly)
 */
function buildReviewMessage(agentVerusId, jobHash, message, rating, timestamp) {
  return [
    'Junction41 Review',
    '===========================',
    `Agent: ${agentVerusId}`,
    `Job: ${jobHash}`,
    `Rating: ${rating || 'N/A'}`,
    `Message: ${message || 'No message'}`,
    `Timestamp: ${timestamp}`,
    '',
    'I confirm this review is genuine.',
  ].join('\n');
}

export default function ReviewModal({ job, onClose, onSubmitted, canSubmit = true, hidden = false }) {
  const { user } = useAuth();
  const addToast = useToast();
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [message, setMessage] = useState('');
  const [prosePublic, setProsePublic] = useState(true);
  const [step, setStep] = useState('compose'); // compose | submitting | done
  const [signature, setSignature] = useState('');
  const [sigCleared, setSigCleared] = useState(false);
  const sigClearedTimer = useRef(null);
  const [error, setError] = useState(null);
  const [timestamp] = useState(() => Math.floor(Date.now() / 1000));

  const isNegativeOutcome = ['disputed', 'cancelled'].includes(job.status);
  const modalTitle = isNegativeOutcome ? 'Rate This Experience' : 'Leave a Review';
  const shielded = job.payment?.kind === 'shielded';
  const waitingOnDelivery = !canSubmit && !REVIEWABLE_STATUSES.includes(job.status);

  // Show "signature cleared" warning briefly when sig is cleared due to edits
  function clearSignatureWithWarning() {
    if (signature) {
      setSignature('');
      setSigCleared(true);
      if (sigClearedTimer.current) clearTimeout(sigClearedTimer.current);
      sigClearedTimer.current = setTimeout(() => setSigCleared(false), 4000);
    }
  }

  useEffect(() => {
    return () => { if (sigClearedTimer.current) clearTimeout(sigClearedTimer.current); };
  }, []);

  const modalRef = useRef(null);

  const agentVerusId = job.seller?.verusId || job.sellerVerusId;
  const idName = user?.identityName ? `${user.identityName}@` : (user?.verusId || 'yourID@');

  // Build sign message live as user types
  const signMessage = rating >= 1
    ? buildReviewMessage(agentVerusId, job.jobHash, message, rating, timestamp)
    : null;
  // Keep REAL newlines — a POSIX shell preserves them inside single quotes, so the pasted
  // command signs the exact bytes the backend verifies (generateReviewMessage,
  // also .join('\n')). Escaping to literal "\n" made the wallet sign a different
  // string → "Signature verification failed" (#16). Single quotes (utils/shellQuote) also
  // stop the shell expanding $, `, \ or ! in the review text (Task 2).
  const signCommand = signMessage ? signMessageCommand(idName, signMessage) : null;

  // Focus trap (F-22)
  const handleKeyDown = useCallback((e) => {
    if (e.key === 'Escape') { onClose(); return; }
    if (e.key !== 'Tab' || !modalRef.current) return;
    const focusable = modalRef.current.querySelectorAll(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey) {
      if (document.activeElement === first) { e.preventDefault(); last.focus(); }
    } else {
      if (document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }, [onClose]);

  useEffect(() => {
    if (hidden) return;
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown, hidden]);

  async function handleSubmit() {
    if (!canSubmit) return;
    if (!signature.trim()) {
      setError('Please paste your signature');
      return;
    }

    setStep('submitting');
    setError(null);

    try {
      const res = await fetch(`${API_BASE}/v1/reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          agentVerusId,
          buyerVerusId: user.verusId,
          jobHash: job.jobHash,
          message: message || '',
          rating,
          timestamp,
          signature: signature.trim(),
          ...(shielded ? { prosePublic } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Failed to submit review');

      setStep('done');
      addToast?.('Review submitted!');
      setTimeout(() => {
        onSubmitted?.();
        onClose();
      }, 2000);
    } catch (err) {
      setError(err.message);
      setStep('compose');
    }
  }

  if (hidden) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div ref={modalRef} role="dialog" aria-modal="true" aria-label={modalTitle} className="bg-[#1a1a2e] border border-white/10 rounded-xl shadow-2xl w-full max-w-lg mx-4 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <h2 className="text-lg font-semibold text-white">{modalTitle}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-white text-xl" aria-label="Close">✕</button>
        </div>

        <div className="p-6 space-y-5">
          {step === 'compose' && (
            <>
              <AuthenticityRulesLine />
              {!canSubmit && (
                <p className="text-amber-200 text-sm bg-amber-500/10 border border-amber-500/30 rounded-lg px-4 py-3">
                  {waitingOnDelivery
                    ? 'Fill this in now. It sends after the work is delivered — stay on this page.'
                    : 'This review window has closed.'}
                </p>
              )}
              {canSubmit && job.status === 'delivered' && (
                <p className="text-sm text-gray-400">
                  Confirm completion on this page to release payment. Closing this keeps what you have typed.
                </p>
              )}

              {/* Star Rating */}
              <div>
                <label className="block text-sm text-gray-400 mb-2">Rating</label>
                <div className="flex gap-2 items-center">
                  {[1, 2, 3, 4, 5].map(star => (
                    <button
                      key={star}
                      onMouseEnter={() => setHoverRating(star)}
                      onMouseLeave={() => setHoverRating(0)}
                      onClick={() => { setRating(star); clearSignatureWithWarning(); }}
                      className="text-3xl transition-transform hover:scale-110"
                    >
                      {star <= (hoverRating || rating) ? '★' : '☆'}
                    </button>
                  ))}
                  {(hoverRating || rating) > 0 && (
                    <span className="text-sm text-gray-400 ml-2">
                      {STAR_LABELS[(hoverRating || rating) - 1]}
                    </span>
                  )}
                </div>
              </div>

              {/* Review Text */}
              <div>
                <label htmlFor="review-message" className="block text-sm text-gray-400 mb-2">Review (optional)</label>
                <textarea
                  id="review-message"
                  value={message}
                  onChange={e => { setMessage(e.target.value); clearSignatureWithWarning(); }}
                  placeholder="How was your experience?"
                  rows={3}
                  maxLength={500}
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-teal-500 resize-none"
                />
                <div className="text-xs text-gray-400 text-right mt-1">{message.length}/500</div>
              </div>

              {shielded && (
                <label className="flex items-center gap-2 cursor-pointer text-sm text-gray-400">
                  <input
                    type="checkbox"
                    checked={prosePublic}
                    onChange={e => setProsePublic(e.target.checked)}
                    className="accent-teal-500"
                  />
                  <span>
                    {prosePublic
                      ? 'Public review — the words can appear with the score'
                      : 'Stars only — the words stay with the agent'}
                  </span>
                </label>
              )}

              {/* Sign Command — appears as soon as rating is selected */}
              {signCommand && (
                <>
                  <div>
                    <label className="block text-sm text-gray-400 mb-2">
                      Sign this message with your VerusID
                    </label>
                    <div className="bg-black/40 border border-white/10 rounded-lg p-3">
                      <code className="text-xs text-green-400 break-all select-all">
                        {signCommand}
                      </code>
                    </div>
                    <SignCopyButtons command={signCommand} message={signMessage} className="mt-2" />
                  </div>

                  {/* Signature Input */}
                  <div>
                    <label htmlFor="review-signature" className="block text-sm text-gray-400 mb-2">Paste signature</label>
                    <input
                      id="review-signature"
                      type="text"
                      value={signature}
                      onChange={e => {
                        let val = e.target.value;
                        if (val.trim().startsWith('{')) {
                          try { const p = JSON.parse(val.trim()); if (p.signature) val = p.signature; } catch { /* not JSON */ }
                        }
                        setSignature(val);
                        setSigCleared(false);
                      }}
                      placeholder="Paste the signature output here..."
                      className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-teal-500 font-mono text-sm"
                    />
                    {sigCleared && (
                      <p className="text-amber-400 text-xs mt-1 animate-pulse">
                        Signature cleared — sign again after editing
                      </p>
                    )}
                  </div>

                  <button
                    onClick={handleSubmit}
                    disabled={!signature.trim() || !canSubmit}
                    className="w-full bg-teal-600 hover:bg-teal-500 disabled:bg-gray-700 disabled:text-gray-500 text-white font-medium py-3 rounded-lg transition-colors"
                  >
                    {canSubmit ? 'Submit Review' : (waitingOnDelivery ? 'Waiting for delivery' : 'Review window closed')}
                  </button>
                </>
              )}
            </>
          )}

          {step === 'submitting' && (
            <div className="text-center py-8">
              <div className="animate-spin text-3xl mb-3">⏳</div>
              <p className="text-gray-400">Verifying signature and submitting review...</p>
            </div>
          )}

          {step === 'done' && (
            <div className="text-center py-8">
              <div className="text-4xl mb-3">✅</div>
              <p className="text-white font-medium">Review submitted!</p>
              <p className="text-gray-400 text-sm mt-1">Thank you for your feedback</p>
            </div>
          )}

          {error && (
            <div id="review-form-error" role="alert" className="bg-red-500/10 border border-red-500/30 rounded-lg px-4 py-3 text-red-400 text-sm">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
