import { useId } from 'react';
import { NATIVE_CURRENCY } from '../../utils/currency';
import { closesText, endsText } from '../../utils/disputeWithdraw';
import { toBuyer } from '../../utils/goods';
import { MOST } from '../../utils/ruleNumbers';
import { keyIsNeeded } from '../../utils/saleCheck';
import { isSale } from '../../utils/saleStage';
import { isRental, reviewHolds, STARS_ONLY } from '../../utils/sealedHire';
import { ReviewReaders } from '../Readers';
import SaleProof from '../datasets/SaleProof';
import MoreTokens from '../MoreTokens';
import Stars from '../Stars';

const GO = 'Go on with your phone';

/** No <form>: Enter must not send words that somebody is still writing. */
function Form({ canGo, onGo, onCancel, children }) {
  return (
    <div className="step-box step-form">
      {children}
      <div className="step-buttons">
        <button type="button" className="btn-primary text-sm" disabled={!canGo} onClick={onGo}>{GO}</button>
        <button type="button" className="btn-secondary text-sm" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

function Words({ label, value, onChange, most = MOST.reason }) {
  const id = useId();
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <textarea id={id} rows={3} maxLength={most} value={value} onChange={(e) => onChange(e.target.value)} />
    </>
  );
}

const isAmount = (text) => /^\d+(?:\.\d{1,8})?$/.test(text) && Number(text) > 0;

/** Each gives `onGo` the step for the phone. What was typed stays in `draft`, which the page has and nothing keeps. */
/** The yes to what came (`ends`: yesWords, where it ends something that runs), with a review if the buyer wants one and Junction41 takes one: the phone signs both with one scan. */
export function Accept({ job, ends, takesReview, draft, onDraft, onGo, onCancel }) {
  const { review } = draft;
  const rating = takesReview ? draft.rating : 0;
  const isPublic = reviewHolds(job) === 'public';
  const words = isPublic ? review.trim() : '';
  return (
    <Form canGo onGo={() => onGo({ action: 'complete', ...(rating > 0 && { review: { rating, words } }) })} onCancel={onCancel}>
      {ends && <p>{ends.warns}</p>}
      <p>{ends ? `You can't undo that.${takesReview ? ' If you choose stars, one scan does both. Leave them empty to end it without a review: you can still write it afterwards.' : ''}`
        : `You can't take your yes back.${takesReview ? ' If you choose stars, one scan signs your yes and your review. Leave them empty to accept without one: you can still write it afterwards.' : ''}`}</p>
      {takesReview && <Stars value={rating} onChange={(n) => onDraft({ ...draft, rating: n })} />}
      {rating > 0 && (isPublic ? (
        <>
          <Words label="Your words. Everybody can read them." most={MOST.review} value={review} onChange={(typed) => onDraft({ ...draft, review: typed })} />
          <ReviewReaders job={job} isPublic />
        </>
      ) : <p className="dataset-hint">{STARS_ONLY}</p>)}
    </Form>
  );
}

/** About data or a skill the buyer may let Junction41 look at the sale too, and only with the dispute itself. */
export function Complaint({ job, draft, onDraft, onGo, onCancel }) {
  const text = draft.text.trim();
  const isSold = isSale(job);
  const withProof = isSold && (draft.withProof === true || keyIsNeeded(job));
  return (
    <Form canGo={Boolean(text)} onGo={() => onGo({ action: 'dispute', text, ...(withProof && { withProof }) })} onCancel={onCancel}>
      {closesText(job) && <p>{closesText(job)}</p>}
      <Words label="What is wrong?" value={draft.text} onChange={(words) => onDraft({ ...draft, text: words })} />
      {isSold && <SaleProof job={job} on={withProof} onChange={(is) => onDraft({ ...draft, withProof: is })} />}
      {isSold && job.sale.ifBad && <p className="dataset-hint">{toBuyer(job.sale, job.sale.ifBad.text)}</p>}
      <p className="dataset-hint">The seller gets these words, sealed, as soon as you go on. The dispute is open once your phone has approved it.</p>
    </Form>
  );
}

export function MoreTime({ job, draft, onDraft, onGo, onCancel }) {
  const id = useId();
  const [text, amount] = [draft.text.trim(), draft.amount.trim()];
  return (
    <Form canGo={Boolean(text) && isAmount(amount)} onGo={() => onGo({ action: 'more', text, amount })} onCancel={onCancel}>
      <MoreTokens job={job} onPick={(sum) => onDraft({ ...draft, amount: sum })} />
      <label htmlFor={id}>{`What do you offer for it, in ${NATIVE_CURRENCY}?`}</label>
      <input id={id} type="text" inputMode="decimal" autoComplete="off" value={draft.amount} onChange={(e) => onDraft({ ...draft, amount: e.target.value })} />
      {isRental(job) && <p className="dataset-hint">A rental goes on for whole periods: name the price of one, or a multiple of it.</p>}
      <Words label="What do you need the time for?" value={draft.text} onChange={(words) => onDraft({ ...draft, text: words })} />
      <p className="dataset-hint">The seller gets these words, sealed, as soon as you go on, and is asked once your phone has approved it. If they say yes, you pay the amount and Junction41&apos;s fee.</p>
    </Form>
  );
}

export function TakeBack({ job, onGo, onCancel }) {
  return (
    <Form canGo onGo={() => onGo({ action: 'dispute_withdraw' })} onCancel={onCancel}>
      <p>{endsText(job) ?? "If you take it back, this hire ends, nothing goes back to you, and you can't open another dispute."}</p>
    </Form>
  );
}
