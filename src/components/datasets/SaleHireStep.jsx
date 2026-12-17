import { useId } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useStep } from '../../hooks/useStep';
import { saleLines } from '../../sovdata/shared/index.ts';
import { outageText } from '../../utils/saleKey';
import WalletRequest from '../WalletRequest';

const NOW = {
  asking: 'Making the request…', waiting: 'Waiting for your phone.', confirming: 'Sending the hire…',
  approved: 'Your phone approved the hire. Confirm it here, and the seller gets your order.',
  checking: 'There was no clear answer. This page asks what became of your hire…',
};

/**
 * The second step of a purchase: the phone approves the `order`, and the buyer confirms it here. `hire` is useSaleHire's. Without
 * an order, or before it, this is about the hire that was confirmed here earlier.
 */
export default function SaleHireStep({ order, hire }) {
  const { user } = useAuth();
  const { phase, request, says, unpaid, outage, earlier, start, confirm } = hire;
  const step = useStep(phase);
  const title = useId();
  const name = user.identityName ? `${user.identityName}@` : user.verusId;
  const [label, press] = {
    idle: ['Continue with your wallet', start], asking: ['Continue with your wallet', null], approved: ['Confirm the hire', confirm], confirming: ['Confirm the hire', null],
  }[phase] ?? [];
  return (
    <section {...step} aria-labelledby={title} className="dataset-step">
      <h3 id={title}>{earlier ? `Your hire of ${earlier}` : '2. Approve the hire'}</h3>
      {says && (
        <div role="alert" className="dataset-problem">
          <p>{says}</p>
          {unpaid && <p>That is the most at one time. <Link to="/swam" className="dataset-again">Go to your open jobs</Link></p>}
        </div>
      )}
      {phase === 'idle' && <p>Your wallet shows the order, and you approve it there. Then you confirm it here.</p>}
      <div role="status">{NOW[phase] && <p>{NOW[phase]}</p>}</div>
      {phase === 'checking' && outage && <p role="alert" className="dataset-problem">Junction41 can&apos;t be reached. This page goes on asking.</p>}
      {phase === 'waiting' && (<>
        <div className="dataset-asks">
          <p>Your phone shows these lines, among others:</p>
          <ul>{[`Amount: ${order.amount} ${order.currency}`, ...saleLines(order.datasetTerms)].map((line, i) => <li key={i}>{line}</li>)}</ul>
        </div>
        <WalletRequest deeplink={request.deeplink} note={outage && outageText(outage)} name={name} size={480} />
      </>)}
      {label && <div className="dataset-check"><button type="button" className="btn-primary" aria-disabled={!press} onClick={press}>{label}</button></div>}
    </section>
  );
}
