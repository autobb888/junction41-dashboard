import { useAuth } from '../../context/AuthContext';
import { useHold } from '../../hooks/useHeldWindow';
import { outageText } from '../../utils/saleKey';
import { linesShown } from '../../utils/visibleText';
import WalletRequest from '../WalletRequest';
import PhoneSays from './PhoneSays';

/** A step that waits for the phone, as useStepRequest has it. The phone shows no words, so the page does. */
export default function StepRequest({ request, onTakeBack }) {
  const { user } = useAuth();
  useHold(request.is === 'asked' ? onTakeBack : null);
  if (request.is === 'making') return <p role="status">Preparing it for your phone…</p>;
  const { deeplink, lines, about, words, outage, isAnswered, answerRefused } = request;
  return (
    <section className="sealed-order-request" aria-label="Approve it on your phone">
      <PhoneSays lines={lines} about={about} />
      {words && (
        <>
          <p>It can&apos;t show your words, because they are locked. This is what you wrote:</p>
          <blockquote>{linesShown(words)}</blockquote>
        </>
      )}
      <WalletRequest deeplink={deeplink} name={user?.identityName ? `${user.identityName}@` : user?.verusId} size={480} note={outage ? outageText(outage) : null} isAnswered={isAnswered} answerRefused={answerRefused} />
      <button type="button" className="btn-secondary text-sm" onClick={onTakeBack}>Cancel</button>
    </section>
  );
}
