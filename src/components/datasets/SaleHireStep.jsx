import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useAccountSovguard } from '../../hooks/useAccountSovguard';
import { useStep } from '../../hooks/useStep';
import { saleLines } from '../../sovdata/shared/index.ts';
import { saidOf } from '../../utils/goods';
import { outageText } from '../../utils/saleKey';
import AccountSovguardNote from '../AccountSovguardNote';
import SellerPromises from '../SellerPromises';
import WalletRequest from '../WalletRequest';
import SaleCommand from './SaleCommand';

const NOW = {
  asking: 'Making the request…', waiting: 'Waiting for your phone.', confirming: 'Sending the hire…', sending: 'Sending the hire…',
  approved: 'Your phone approved the hire. Confirm it here, and the seller gets your order.',
  checking: 'There was no clear answer. This page asks what became of your hire…',
};

/**
 * The second step of a purchase: the phone approves the `order`, and the buyer confirms it here. `hire` is useSaleHire's, `promised`
 * usePromises' of its listing, `dataset` what is bought. Without an order this is about the hire that was confirmed earlier.
 */
export default function SaleHireStep({ order, hire, promised, dataset }) {
  const { user } = useAuth();
  const { phase, request, says, unpaid, outage, isAnswered, answerRefused, earlier, start, confirm } = hire;
  const step = useStep(phase);
  const guard = useAccountSovguard(user.verusId, promised?.found?.says);
  const title = useId();
  const [byCommand, setByCommand] = useState(false);
  const [stop, setStop] = useState({ is: null }); // `is`: the page looks whether the offer is still the same; `says` what came of it
  const isCommand = byCommand && order && ['idle', 'sending'].includes(phase);
  /** The phone's order doesn't name the seller's offer: what stands here has to be what they promise now. An earlier hire has nothing here to compare. */
  const ifSame = (go) => async () => {
    if (stop.is) return;
    setStop({ is: 'looking' });
    const why = order ? await promised.look() : null;
    setStop({ is: null, says: why });
    if (!why) go();
  };
  const name = user.identityName ? `${user.identityName}@` : user.verusId;
  const [label, press] = {
    idle: ['Continue with your wallet', guard.canOrder ? ifSame(() => start({ hasSovguard: guard.hasIt })) : null], asking: ['Continue with your wallet', null], approved: ['Confirm the hire', ifSame(confirm)], confirming: ['Confirm the hire', null],
  }[isCommand ? null : phase] ?? [];
  return (
    <section {...step} aria-labelledby={title} className="dataset-step">
      <h3 id={title}>{earlier ? `Your hire of ${earlier}` : '2. Approve the hire'}</h3>
      {says && (
        <div role="alert" className="dataset-problem">
          <p>{saidOf(dataset, says)}</p>
          {unpaid && <p>That is the most at one time. <Link to="/swam" className="dataset-again">Go to your open jobs</Link></p>}
        </div>
      )}
      {order && !isCommand && <SellerPromises of={promised} />}
      {stop.says && <p role="alert" className="dataset-problem">{stop.says}</p>}
      {phase === 'idle' && !isCommand && <p>Your wallet shows the order, and you approve it there. Then you confirm it here.</p>}
      <div role="status">{NOW[phase] && !(phase === 'waiting' && isAnswered) && <p>{NOW[phase]}</p>}</div>
      {phase === 'checking' && outage && <p role="alert" className="dataset-problem">Junction41 can&apos;t be reached. This page goes on asking.</p>}
      {phase === 'waiting' && (<>
        <div className="dataset-asks">
          <p>Your phone shows these lines, among others:</p>
          <ul>{[`Amount: ${order.amount} ${order.currency}`, ...saleLines(order.datasetTerms, dataset.kind)].map((line, i) => <li key={i}>{line}</li>)}</ul>
        </div>
        <WalletRequest deeplink={request.deeplink} note={outage && outageText(outage)} name={name} size={480} isAnswered={isAnswered} answerRefused={answerRefused} />
      </>)}
      {order && phase === 'idle' && <AccountSovguardNote of={guard} isThere={promised?.found?.sovguardThere} />}
      {isCommand && guard.canOrder && <SaleCommand key={JSON.stringify(order)} order={order} hasSovguard={guard.hasIt} hire={hire} name={name} promised={promised} dataset={dataset} />}
      {(label || isCommand) && (
        <div className="dataset-check">
          {label && <button type="button" className="btn-primary" aria-disabled={!press} onClick={press}>{label}</button>}
          {phase === 'idle' && order && <button type="button" className="dataset-again" onClick={() => setByCommand(!byCommand)}>{isCommand ? 'Approve it with your phone instead' : 'Sign with a command instead'}</button>}
        </div>
      )}
    </section>
  );
}
