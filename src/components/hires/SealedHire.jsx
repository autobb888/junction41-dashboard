import { useEffect, useId } from 'react';
import { useAuth } from '../../context/AuthContext';
import { hireWords, isAlarm } from '../../hires/words';
import { useDialog } from '../../hooks/useDialog';
import useHireKey from '../../hooks/useHireKey';
import useLockedDraft from '../../hooks/useLockedDraft';
import { usePromises } from '../../hooks/usePromises';
import { here } from '../../hooks/useReopenedHire';
import useSealedOrder from '../../hooks/useSealedOrder';
import { addAmounts, NATIVE_CURRENCY } from '../../utils/currency';
import { localDay, localPassed } from '../../utils/date';
import { listingPriceIn } from '../../utils/hirePrice';
import { sovguardSays } from '../../utils/listing';
import { listingName } from '../../utils/newOrder';
import { payeeText } from '../../utils/payee';
import { MOST } from '../../utils/ruleNumbers';
import { forgetKey, outageText, remember } from '../../utils/saleKey';
import { SELLER_PICKS } from '../../utils/salesMode';
import { listingTurnaroundText, sessionLengthLabel } from '../../utils/sessionLength';
import { linesShown, shown } from '../../utils/visibleText';
import AuthenticityCard from '../AuthenticityCard';
import ListingChanged from '../ListingChanged';
import PaidDirectly from '../PaidDirectly';
import Readers from '../Readers';
import RunBy from '../RunBy';
import SellerPromises from '../SellerPromises';
import TimePicker from '../TimePicker';
import { useToast } from '../Toast';
import WalletRequest from '../WalletRequest';
import WarningBadge from '../WarningBadge';
import HireKey from './HireKey';
import PhoneSays from './PhoneSays';

/** The deadline as the order has it, in Unix seconds: a day without a time lasts to its end, by the clock of this browser. */
const secondsOf = ({ day, time }) => (day ? Math.floor(new Date(`${day}T${time || '23:59:59'}`).getTime() / 1000) : null);
const inUtc = (seconds) => `${new Date(seconds * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC`;

/**
 * Hiring a sovagent for its work. What is written here is locked in this browser, and the phone signs the order. There is no other way on this
 * website. While nobody is signed in there is no window; the words stay locked for the person who wrote them.
 */
export default function SealedHire(props) {
  const { user } = useAuth();
  return user ? <HireOf key={user.verusId} user={user} {...props} /> : null;
}

function HireOf({ user, service, agent, onClose, onSuccess }) {
  const addToast = useToast();
  // A phone's browser may drop the page while the wallet is in front, and the frame around the page can change. Then the page that comes anew
  // opens this window again. One that somebody closed stays closed.
  const openName = `${user.verusId}/work`;
  useEffect(() => { remember(openName, { at: here(), serviceId: service.id }); }, [openName, service.id]);
  const close = () => { forgetKey(openName); onClose(); };
  const window_ = useDialog(close);
  const title = useId();
  const seller = service.verusId;
  const sellerName = `${agent?.name || service.agentName}@`;
  const name = user.identityName ? `${user.identityName}@` : user.verusId;
  const stated = listingPriceIn(service, NATIVE_CURRENCY);

  const hireKey = useHireKey();
  const [draft, change, forgetDraft] = useLockedDraft(service.id);
  const { offer, rows, problem, order, place, takeBack, lookAgain, goOn } = useSealedOrder({
    service, seller, price: stated.ok ? stated.price : null, coin: NATIVE_CURRENCY,
    onFound: change,
    onPlaced(jobId) {
      forgetDraft();
      addToast?.("Your order is sent. Don't pay yet: the seller's program looks at it first.");
      onSuccess?.({ id: jobId });
      close();
    },
  });
  const promised = usePromises(service);

  // The last moment of a month: the key that was here is that of the month before.
  const lacksKey = ['NO_KEY', 'KEY_NUMBER_OTHER'].includes(problem?.code);
  useEffect(() => { if (lacksKey) hireKey.look(); }, [lacksKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const runBy = offer?.facts.runBy ?? promised.found?.runBy ?? service.runBy;
  const isAsked = order?.is === 'asked';

  return (
    <div className="fixed inset-0 bg-black/60 flex items-end sm:items-center justify-center z-50 sm:p-4" onClick={close}>
      <div ref={window_} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={title} className="sealed-order bg-gray-800 rounded-t-xl sm:rounded-xl" onClick={(e) => e.stopPropagation()}>
        <header>
          <div>
            <h2 id={title}>Hire a sovagent</h2>
            <p>{shown((offer && listingName(offer.facts)) ?? service.name)}</p>
          </div>
          <button type="button" onClick={close} aria-label="Close">×</button>
        </header>

        <div className="sealed-order-body">
          {!isAsked && (
            <>
              <AuthenticityCard identity={seller} role="seller" compact />
              <section className="sealed-order-listing" aria-label="What you hire">
                <p>{service.description}</p>
                <p className="dataset-hint">by {sellerName}<WarningBadge account={seller} warning={service.warning} name={sellerName} />{listingTurnaroundText(service) && ` · ${listingTurnaroundText(service)}`}</p>
                {service.sellerPicks && <p>{SELLER_PICKS}</p>}
                {sovguardSays(service) && <p>{sovguardSays(service)}</p>}
                {sessionLengthLabel(service) && <p>{`${sessionLengthLabel(service)}.`} At the end the seller has 10 minutes to deliver, then the job closes as delivered for your review.</p>}
              </section>
              <RunBy runBy={runBy} says={false} />
            </>
          )}

          {rows && <ListingChanged rows={rows} onGoOn={goOn} onLeave={close} />}
          {!offer && !problem && <p role="status" className="dataset-hint">Looking at what the seller offers now…</p>}
          {offer && !rows && !isAsked && (
            <>
              <Price offer={offer} payee={payeeText(runBy)} />
              <SellerPromises of={promised.ofOrder(offer.facts)} />
              <PaidDirectly seller={seller} runBy={runBy} className="text-sm text-gray-300" />
            </>
          )}

          <Readers kind="browser-hire" runBy={runBy} />
          <HireKey hireKey={hireKey} />
          {hireKey.is !== 'here' && <p className="dataset-hint">Hiring here needs Verus Mobile. Without it, <a href="https://docs.junction41.io/sealed-hires/hire" target="_blank" rel="noopener noreferrer">hire with a dispatcher</a>.</p>}

          {isAsked && <Request order={order} text={draft.text} deadline={secondsOf(draft)} name={name} onTakeBack={takeBack} />}
          {hireKey.is === 'here' && offer && !rows && !isAsked && (
            <Words draft={draft} change={change} isMaking={order?.is === 'making'} hasEnded={order?.is === 'ended'} onOrder={() => place({ draft, deadline: secondsOf(draft) })} />
          )}

          {problem && !isAlarm(problem) && (
            <div role="alert" className="dataset-problem">
              <p>{hireWords(problem, name)}</p>
              {!offer && <button type="button" className="btn-secondary text-sm" onClick={lookAgain}>Look again</button>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Price({ offer: { amount, fee, currency, owner }, payee }) {
  return (
    <dl className="sealed-order-price">
      <div><dt>{`To ${payee}`}</dt><dd>{amount} {currency}</dd></div>
      <div><dt>Junction41&apos;s fee</dt><dd>{fee} {currency}</dd></div>
      <div data-total="true"><dt>Together</dt><dd>{addAmounts(amount, fee)} {currency}</dd></div>
      {owner && <p>{"The owner's VerusID: "}<code>{owner}</code><WarningBadge account={owner} name={owner} /></p>}
      <p>You pay once the seller has taken your order, before the work begins. Junction41&apos;s fee isn&apos;t returned if a dispute ends in a refund.</p>
    </dl>
  );
}

function Words({ draft, change, isMaking, hasEnded, onOrder }) {
  const id = useId();
  const deadline = secondsOf(draft);
  const isOver = localPassed(draft.time ? `${draft.day}T${draft.time}` : draft.day);
  const lacks = !draft.text.trim();
  return (
    <form className="sealed-order-words" onSubmit={(e) => { e.preventDefault(); if (!lacks && !isOver && !isMaking) onOrder(); }}>
      {hasEnded && <p role="alert" className="dataset-problem">Your phone didn&apos;t answer in time, so nothing was ordered. Your words are still here.</p>}
      <label htmlFor={`${id}text`}>What do you want done?</label>
      <textarea
        id={`${id}text`} rows={5} maxLength={MOST.order} value={draft.text} onChange={(e) => change({ text: e.target.value })}
        placeholder="In your own words: what you send, what you want back, and what it has to look like."
      />
      <fieldset>
        <legend>Deadline, if there is one</legend>
        <label htmlFor={`${id}day`} className="sr-only">Day</label>
        <input id={`${id}day`} type="date" min={localDay()} value={draft.day} onChange={(e) => change({ day: e.target.value, ...(!e.target.value && { time: '' }) })} />
        <TimePicker id={`${id}time`} value={draft.time} onChange={(time) => change({ time, ...(!draft.day && { day: localDay() }) })} />
      </fieldset>
      {deadline !== null && <p className="dataset-hint">{`Your phone shows it as ${inUtc(deadline)}.`}</p>}
      {isOver && <p role="alert" className="dataset-problem">This deadline has passed. Pick a later one, or clear the date.</p>}
      <button type="submit" className="btn-primary" disabled={isMaking || lacks || isOver}>{isMaking ? 'Locking your words…' : hasEnded ? 'Order again' : 'Order'}</button>
      {lacks && <p className="dataset-hint">First write what you want done.</p>}
    </form>
  );
}

/** The phone has to approve the order. It shows no words, so the page does. */
function Request({ order: { deeplink, lines, about, outage }, text, deadline, name, onTakeBack }) {
  return (
    <section className="sealed-order-request" aria-label="Approve it on your phone">
      <PhoneSays lines={lines} about={about} />
      <p>It can&apos;t show your words, because they are locked. This is what you order:</p>
      <blockquote>{linesShown(text)}</blockquote>
      {deadline !== null && <p>{`Deadline: ${inUtc(deadline)}`}</p>}
      <WalletRequest deeplink={deeplink} name={name} size={480} note={outage ? outageText(outage) : null} />
      <button type="button" className="btn-secondary" onClick={onTakeBack}>Change it</button>
    </section>
  );
}
