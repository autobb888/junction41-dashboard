// Follow-up Task 7: "Confirm with Verus Mobile" — confirm the job complete with the phone alone, and, if the buyer picks
// stars, leave the review in the same scan.
//
// It draws what useCompletePhone (src/hooks/useCompletePhone.js) holds: optional stars and note (no rating is chosen
// for the buyer), the "Show phone code" button, the QR (or, past QR capacity, only the deeplink button, which is what a
// phone-only buyer taps), what the phone will sign, the experimental-deeplinks switch note, and the stale-code, retry
// and review-outcome notices. Changing the stars or the note takes a drawn code down.
import { useState } from 'react';
import QRCode from 'react-qr-code';
import { safeWalletDeeplink } from '../utils/walletDeeplink';
import { GENREQ_LABEL } from '../utils/walletProtocol';
import AnswerHere from './AnswerHere';
import ExperimentalDeeplinksNote from './ExperimentalDeeplinksNote';
import useCompletePhone from '../hooks/useCompletePhone';
import { useStep } from '../hooks/useStep';
import { QR_MAX_CHARS, QR_SIZE } from '../utils/completePhone';
import { reviewHolds } from '../utils/sealedHire';
import { ReviewReaders } from './Readers';
import { MOST } from '../utils/ruleNumbers';

const STAR_LABELS = ['Poor', 'Fair', 'Good', 'Great', 'Excellent'];

export default function CompletePhoneSign({ job, onDone, onCancel, onCompleted }) {
  const [rating, setRating] = useState(0);
  const [note, setNote] = useState('');
  const [prosePublic, setProsePublic] = useState(true); // the review window's default (shielded hires only)
  const shielded = job.payment?.kind === 'shielded';
  const takesReview = !job.withinBrand; // within one brand Junction41 takes none
  const holds = reviewHolds(job); // the words with the review of a sealed hire are public, or there are none
  const phone = useCompletePhone({ jobId: job.id, onDone, onCompleted });
  // Fix round 1 (I-2): while the browser confirms, the review is what the phone signed; it cannot change under it.
  const locked = phone.saving;
  const link = phone.challenge ? safeWalletDeeplink(phone.challenge.deeplink) : null;
  const fitsQr = link && link.length <= QR_MAX_CHARS;
  const code = useStep(link); // the code comes into view when it is there

  const edit = (fn) => { phone.invalidate(); fn(); };

  if (phone.completed) {
    return (
      <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700" data-testid="complete-phone">
        <h4 className="text-white font-medium text-sm">Job confirmed complete</h4>
        <p role="status" className="text-xs text-amber-300" data-testid="complete-phone-review-outcome">{phone.completed.text}</p>
        {phone.error && <p role="alert" className="text-xs text-amber-300">{phone.error}</p>}
        <div className="flex gap-2">
          {phone.needsSave && (
            <button type="button" onClick={phone.retrySave} disabled={phone.saving} className="text-xs px-3 py-1.5 rounded-lg font-medium text-black bg-teal-400 disabled:opacity-50">
              {phone.saving ? 'Saving the review…' : 'Save the review'}
            </button>
          )}
          <button type="button" onClick={phone.dismiss} className="btn-secondary text-sm">Done</button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700" data-testid="complete-phone">
      <h4 className="text-white font-medium text-sm">Confirm complete with {GENREQ_LABEL}</h4>
      <p className="text-gray-400 text-xs">
        One scan confirms the work was delivered.{takesReview && ' Pick stars first if you also want to leave your review in the same scan; leave them empty to confirm only.'}
      </p>

      {takesReview && (
        <div>
          <span className="block text-xs text-gray-400 mb-1">Review (optional)</span>
          <div className="flex gap-1 items-center" role="group" aria-label="Rating">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                aria-label={`${star} star${star > 1 ? 's' : ''}`}
                aria-pressed={star === rating}
                disabled={locked}
                onClick={() => { if (star !== rating) edit(() => setRating(star)); }}
                className="text-2xl disabled:opacity-50"
              >
                {star <= rating ? '★' : '☆'}
              </button>
            ))}
            {rating > 0 && <span className="text-xs text-gray-400 ml-2">{STAR_LABELS[rating - 1]}</span>}
            {rating > 0 && (
              <button type="button" disabled={locked} onClick={() => edit(() => { setRating(0); setNote(''); })} className="text-xs text-gray-400 underline ml-3 disabled:opacity-50">
                No review
              </button>
            )}
          </div>
          {rating > 0 && holds === 'stars' && <p className="text-xs text-gray-400 mt-2">Stars only: this hire is sealed, and words with its review would stay readable at Junction41.</p>}
          {rating > 0 && holds !== 'stars' && (
            <textarea
              aria-label="Review note"
              value={note}
              disabled={locked}
              maxLength={MOST.review}
              onChange={(e) => { const v = e.target.value; edit(() => setNote(v)); }}
              placeholder={holds === 'public' ? 'A public note (optional)' : 'A note for the sovagent (optional)'}
              className="mt-2 w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:border-verus-blue focus:outline-none"
              rows={3}
            />
          )}
          {rating > 0 && <ReviewReaders job={job} isPublic={prosePublic} />}
          {rating > 0 && shielded && holds === 'words' && (
            <label className="flex items-center gap-2 cursor-pointer text-sm text-gray-400 mt-2">
              <input
                type="checkbox"
                checked={prosePublic}
                disabled={locked}
                onChange={(e) => { const v = e.target.checked; edit(() => setProsePublic(v)); }}
                className="accent-teal-500"
              />
              <span>
                {prosePublic
                  ? 'Public review — the words can appear with the score'
                  : 'Stars only — the words are for the sovagent'}
              </span>
            </label>
          )}
        </div>
      )}

      <ExperimentalDeeplinksNote required />

      {link ? (
        <div {...code} className="space-y-2 outline-none">
          <AnswerHere isAnswered={phone.isAnswered} answerRefused={phone.answerRefused} className="text-xs" />
          {fitsQr ? (
            <div className="bg-white p-4 rounded-lg inline-block max-w-full">
              <QRCode value={link} size={QR_SIZE} level="L" title="Confirm complete QR" style={{ height: 'auto', maxWidth: '100%', width: `min(${QR_SIZE}px, 100%)` }} />
            </div>
          ) : (
            <p className="text-xs text-amber-300" data-testid="complete-phone-too-long">
              This request is too long for a QR code. Open this page on the phone that has {GENREQ_LABEL} and tap the button below, or shorten the note.
            </p>
          )}
          <div>
            <a href={link} className="inline-flex items-center justify-center gap-2 text-xs px-3 py-1.5 rounded-lg font-medium text-black bg-teal-400">
              Open in Verus Mobile
            </a>
          </div>
          <details>
            <summary className="text-xs text-gray-300 cursor-pointer">What the phone will ask you to sign</summary>
            <pre className="mt-2 rounded-lg p-2 text-[11px] text-gray-200 whitespace-pre-wrap break-all" style={{ background: 'var(--bg-inset, rgba(0,0,0,0.3))' }} data-testid="complete-phone-message">
              {[phone.challenge.completionMessage, phone.challenge.reviewMessage].filter(Boolean).join('\n\n')}
            </pre>
          </details>
          {!phone.isAnswered && <p className="text-xs text-gray-400" role="status">{phone.saving ? 'Confirming…' : 'Waiting for the phone…'}</p>}
          {phone.needsSave && (
            <button type="button" onClick={phone.retrySave} className="text-xs px-3 py-1.5 rounded-lg font-medium text-black bg-teal-400">
              Try the confirm again
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {phone.stale && (
            <p className="text-xs text-amber-300" role="status">
              You changed the review after the code was drawn, so that code will not be used. If you already approved it on the phone, show a new code and scan again.
            </p>
          )}
          <button
            type="button"
            onClick={() => phone.request({ rating, message: note, prosePublic: holds === 'public' || prosePublic, shielded: holds === 'public' || shielded })}
            disabled={phone.busy}
            className="text-xs px-3 py-1.5 rounded-lg font-medium text-black bg-teal-400 disabled:opacity-50"
          >
            {phone.busy ? 'Preparing the phone code…' : 'Show phone code'}
          </button>
        </div>
      )}
      {phone.error && <p role="alert" className="text-xs text-amber-300" data-testid="complete-phone-error">{phone.error}</p>}
      <div>
        <button type="button" onClick={onCancel} className="btn-secondary text-sm">Cancel</button>
      </div>
    </div>
  );
}
