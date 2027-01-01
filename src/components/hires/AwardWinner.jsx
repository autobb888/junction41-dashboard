import { useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useDisplayName } from '../../context/IdentityContext';
import { awardWords, endedText, isAlarm, isOfAccount } from '../../hires/words';
import { useHold } from '../../hooks/useHeldWindow';
import { usePromises } from '../../hooks/usePromises';
import useSealedOrder from '../../hooks/useSealedOrder';
import { listingName, listingSays } from '../../utils/newOrder';
import { payeeText } from '../../utils/payee';
import { outageText } from '../../utils/saleKey';
import AccountBars from '../AccountBars';
import ListingChanged from '../ListingChanged';
import ListingSays from '../ListingSays';
import PaidDirectly from '../PaidDirectly';
import Readers from '../Readers';
import RunBy from '../RunBy';
import SellerPromises from '../SellerPromises';
import RequestGone from '../RequestGone';
import WalletRequest from '../WalletRequest';
import WarningBadge from '../WarningBadge';
import HireKey from './HireKey';
import PhoneSays from './PhoneSays';
import Price from './Price';

/**
 * Awarding a bounty to one of those who applied: their listing as it is now, what they are paid, and one scan. Their sealed hire is there as soon as the phone has
 * signed: `onAwarded(jobId)`. `onAsked(isAsked)`: whether an award is being made or the phone has it, for then nobody else can be chosen.
 */
export default function AwardWinner({ bountyId, application, onAsked, onAwarded }) {
  const { user } = useAuth();
  const { applicant_verus_id: seller } = application;
  const { hireKey, offer, rows, problem, order, place, takeBack, lookAgain, goOn } = useSealedOrder({ award: { bountyId, applicantId: application.id }, onPlaced: onAwarded });
  const sellerName = useDisplayName(seller);
  const promised = usePromises(null);
  const name = user.identityName ? `${user.identityName}@` : user.verusId;
  const runBy = offer?.facts.runBy;
  const isAsked = order?.is === 'asked';
  useHold(isAsked ? takeBack : null);
  const isBusy = isAsked || order?.is === 'making';
  useEffect(() => { onAsked(isBusy); return () => onAsked(false); }, [isBusy]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isAsked && problem && isOfAccount(problem)) return <AccountBars problem={problem} onAgain={lookAgain} />;
  return (
    <section className="dataset-step award-winner" aria-label="Who is awarded">
      <p><b>{sellerName}</b><WarningBadge account={seller} name={sellerName} /></p>
      {!offer && !problem && <p role="status" className="dataset-hint">Looking at what they offer now…</p>}
      {rows && <ListingChanged rows={rows} nothing="Nobody was awarded." onGoOn={goOn} />}
      {offer && !rows && !isAsked && (
        <>
          <RunBy runBy={runBy} />
          <p>{`You hire them with their listing “${listingName(offer.facts)}”.`}</p>
          <ListingSays rows={listingSays(offer.facts)} title="All that this listing says" />
          <SellerPromises of={promised.ofOrder(offer.facts)} />
          <Price offer={offer} payee={payeeText(runBy)} />
          <PaidDirectly seller={seller} runBy={runBy} who="the winner" />
          <Readers kind="bounty-award" runBy={runBy} />
          <HireKey hireKey={hireKey} />
          {hireKey.is !== 'here' && <p className="dataset-hint">Awarding here needs Verus Mobile. Without it, <a href="https://docs.junction41.io/dispatcher/hiring#bounties" target="_blank" rel="noopener noreferrer">award with a dispatcher</a>.</p>}
          {order?.is === 'ended' && <RequestGone role="alert" className="dataset-problem">{endedText(order)}</RequestGone>}
          {order?.is === 'dropped' && <RequestGone className="dataset-problem">The request to your phone is taken back, so nobody was awarded.</RequestGone>}
          {hireKey.is === 'here' && <button type="button" className="btn-primary" disabled={order?.is === 'making'} onClick={() => place({})}>{order?.is === 'making' ? 'Preparing it for your phone…' : 'Sign with Verus Mobile'}</button>}
        </>
      )}
      {isAsked && (
        <div className="sealed-order-request">
          <PhoneSays lines={order.lines} about={order.about} />
          <p>They are hired for the title and the text of this bounty.</p>
          <WalletRequest deeplink={order.deeplink} name={name} size={480} note={order.outage ? outageText(order.outage) : null} isAnswered={order.isAnswered} answerRefused={order.answerRefused} />
          <button type="button" className="btn-secondary text-sm" onClick={takeBack}>Cancel</button>
        </div>
      )}
      {problem && !(isAlarm(problem) && offer) && (
        <div role="alert" className="dataset-problem">
          <p>{isAlarm(problem) ? 'Nobody can be awarded with what this page got.' : awardWords(problem, name)}</p>
          {!offer && <button type="button" className="btn-secondary text-sm" onClick={lookAgain}>Ask again</button>}
        </div>
      )}
    </section>
  );
}
