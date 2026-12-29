import { useContext, useEffect, useState } from 'react';
import { HireContext } from '../../context/HireContext';
import { hireWords } from '../../hires/words';
import { useSealedSteps } from '../../hooks/useSealedSteps';
import { legKey, missingLeg, missingLegText, seenForLeg } from '../../utils/legPay';
import { payeeText } from '../../utils/payee';
import PayMore from './PayMore';

const AGREED = {
  time: 'More time was agreed. It counts',
  budget: 'A higher price was agreed. It counts',
  rework: 'You said yes to the work again. It begins',
};
const SENT = "Both payments are on their way. This goes on by itself once they are confirmed. Don't send them again.";

/** What was agreed and has to be paid, in words, with the button that opens the payment. */
function ToPay({ job, more, onPay }) {
  const { what, amount, fee, currency, paid, id, code } = more;
  if (code) return <p role="alert" className="dataset-problem">{hireWords(more)}</p>;
  const payee = payeeText(job.runBy);
  const seen = seenForLeg(job, legKey(job.id, { kind: what === 'rework' ? 'rework' : 'extension', id }));
  if ((paid.agent || seen.agent) && (paid.fee || seen.fee)) return <p role="status">{SENT}</p>;
  const missing = missingLeg(paid);
  return (
    <div className="step-box">
      <p>{`${AGREED[what]} once you pay ${amount} ${currency}, and ${fee} ${currency} to Junction41.`} {missing && missingLegText(paid, payee)}</p>
      <button type="button" className="btn-primary text-sm" onClick={onPay}>{missing ? (missing === 'fee' ? "Pay Junction41's fee" : `Pay ${payee}`) : `Pay ${amount} ${currency}`}</button>
    </div>
  );
}

/**
 * What the buyer of a sealed hire does after the order, where the hire is open in this browser. `onState({ panelOpen, extensionRequests, extensionsToPay })`
 * tells the rest of the page what is open and what waits here. `news` counts what came over the chat.
 */
export default function SealedSteps({ job, news, onUpdate, onState }) {
  const { hire } = useContext(HireContext);
  const isOpen = hire?.is === 'open' && hire.seller === 'taken';
  const reasons = isOpen ? hire.items.filter(({ type, kind }) => type === 'step' || /_reason$|_response$/.test(kind)).length : 0;
  const { toPay, problem, look } = useSealedSteps(job.id, { isOpen, changed: `${job.status} ${reasons} ${news}` });
  const [payingId, setPayingId] = useState(null);
  const paying = toPay.find(({ id, code }) => id === payingId && !code);

  const [panelOpen, extensionsToPay] = [Boolean(paying), toPay.filter(({ code, what }) => !code && what !== 'rework').length];
  useEffect(() => { onState({ panelOpen, extensionRequests: 0, extensionsToPay }); }, [panelOpen, extensionsToPay, onState]);

  if (!isOpen) return null;
  const done = () => { setPayingId(null); look(); onUpdate?.(); };
  return (
    <div className="sealed-steps">
      {problem && <p role="status" className="dataset-problem">{hireWords(problem)}</p>}
      {paying ? <PayMore key={paying.id} job={job} more={paying} onDone={done} onClose={() => setPayingId(null)} />
        : toPay.map((more) => <ToPay key={more.id} job={job} more={more} onPay={() => setPayingId(more.id)} />)}
    </div>
  );
}
