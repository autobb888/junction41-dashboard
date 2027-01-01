import { useAuth } from '../../context/AuthContext';
import { useHold } from '../../hooks/useHeldWindow';
import { upperFirst } from '../../utils/payee';
import { outageText } from '../../utils/saleKey';
import { linesShown } from '../../utils/visibleText';
import WalletRequest from '../WalletRequest';
import PhoneSays from './PhoneSays';

/** A step that waits for the phone, as useStepRequest has it. `got`: gotText. `warning`: what the buyer has to know before they sign, or null. The phone shows no words, so the page does, also those of a review, which it shows only within the text to sign. */
export default function StepRequest({ got, warning, request, onTakeBack }) {
  const { user } = useAuth();
  useHold(request.is === 'asked' && !request.isSaving ? onTakeBack : null);
  if (request.is === 'making') return <p role="status">Preparing it for your phone…</p>;
  if (request.isSaving) return <p role="status">{`${upperFirst(got)} is accepted. Junction41 is still saving your review. Leave this page open for a moment.`}</p>;
  const { deeplink, lines, about, words, review, outage, isAnswered, answerRefused } = request;
  return (
    <section className="sealed-order-request" aria-label="Approve it on your phone">
      {warning && <p>{warning}</p>}
      <PhoneSays lines={lines} about={about} />
      {words && (
        <>
          <p>It can&apos;t show your words, because they are locked. This is what you wrote:</p>
          <blockquote>{linesShown(words)}</blockquote>
        </>
      )}
      {review?.words && (
        <>
          <p>The words of your review:</p>
          <blockquote>{linesShown(review.words)}</blockquote>
        </>
      )}
      <WalletRequest deeplink={deeplink} name={user?.identityName ? `${user.identityName}@` : user?.verusId} size={480} note={outage ? outageText(outage) : null} isAnswered={isAnswered} answerRefused={answerRefused} />
      <button type="button" className="btn-secondary text-sm" onClick={onTakeBack}>Cancel</button>
    </section>
  );
}
