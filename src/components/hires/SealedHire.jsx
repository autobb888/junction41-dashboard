import { useEffect, useId } from 'react';
import { VERTICALS } from '../../config/verticals';
import { useAuth } from '../../context/AuthContext';
import { endedText, isAlarm, isOfAccount, isToOrderAgain, orderWords } from '../../hires/words';
import { useDialog } from '../../hooks/useDialog';
import { HeldWindow, useHeldWindow, useHold } from '../../hooks/useHeldWindow';
import useLockedDraft from '../../hooks/useLockedDraft';
import { usePromises } from '../../hooks/usePromises';
import { here } from '../../hooks/useReopenedHire';
import useSealedOrder from '../../hooks/useSealedOrder';
import { NATIVE_CURRENCY } from '../../utils/currency';
import { localDay, localPassed } from '../../utils/date';
import { listingPriceIn } from '../../utils/hirePrice';
import { listingName } from '../../utils/newOrder';
import { payeeText } from '../../utils/payee';
import { MOST } from '../../utils/ruleNumbers';
import { forgetKey, outageText, remember } from '../../utils/saleKey';
import { SELLER_PICKS } from '../../utils/salesMode';
import { isSameSums } from '../../utils/sameSums';
import { kindOfService } from '../../utils/sealedHire';
import { listingTurnaroundText, sessionLengthLabel } from '../../utils/sessionLength';
import { linesShown, shown } from '../../utils/visibleText';
import AccountBars from '../AccountBars';
import AuthenticityCard from '../AuthenticityCard';
import ListingChanged from '../ListingChanged';
import PaidDirectly from '../PaidDirectly';
import Readers from '../Readers';
import RunBy from '../RunBy';
import OfferFacts from '../OfferFacts';
import SellerPromises from '../SellerPromises';
import RequestGone from '../RequestGone';
import TimePicker from '../TimePicker';
import { useToast } from '../Toast';
import WalletRequest from '../WalletRequest';
import { useSellerName } from '../../swam/useSellerName';
import WarningBadge from '../WarningBadge';
import { HelpersOrdered, HelpersSwitch } from './Helpers';
import HireKey from './HireKey';
import PhoneSays from './PhoneSays';
import Price from './Price';

const START = { hire: 'the work begins', computer: 'the computer starts' };
/** What the window says, by what is hired (kindOfService). Of a computer the listing says for how long, and the key for it goes along by itself: so nobody has to write anything. */
const SAYS = {
  hire: {
    title: 'Hire a sovagent', what: 'What you hire', payee: 'the sovagent', readers: 'browser-hire', isWritten: true,
    label: 'What do you want done?', hint: 'In your own words: what you send, what you want back, and what it has to look like.',
  },
  computer: {
    title: 'Rent a computer', what: 'What you rent', payee: 'the seller', readers: 'browser-computer', isWritten: false,
    label: 'A note to the seller, if you want to write one', hint: 'For example what you want to use it for.',
  },
};
/** What its owner sees: also said where buyers choose (MarketplaceFrame). */
const OWNER_SEES = VERTICALS.find(({ serviceType }) => serviceType === 'gpu-rental').hostVisibility;

/** The deadline as the order has it, in Unix seconds: a day without a time lasts to its end, by the clock of this browser. */
const secondsOf = ({ day, time }) => (day ? Math.floor(new Date(`${day}T${time || '23:59:59'}`).getTime() / 1000) : null);
const inUtc = (seconds) => `${new Date(seconds * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC`;

/**
 * Hiring a sovagent for its work, or renting a computer. What is written here is locked in this browser, and the phone signs the order. There is no other way on
 * this website. While nobody is signed in there is no window; the words stay locked for the person who wrote them, also when their session ran out.
 */
export default function SealedHire(props) {
  const { user } = useAuth();
  return user ? <HireOf key={user.verusId} user={user} {...props} /> : null;
}

function HireOf({ user, service, onClose, onSuccess }) {
  const addToast = useToast();
  // A phone's browser may drop the page while the wallet is in front, and the frame around the page can change. Then the page that comes anew
  // opens this window again. One that somebody closed stays closed.
  const openName = `${user.verusId}/work`;
  useEffect(() => { remember(openName, { at: here(), serviceId: service.id }); }, [openName, service.id]);
  const close = () => { forgetKey(openName); onClose(); };
  const { hold, aside, cross } = useHeldWindow(close);
  const window_ = useDialog(aside);
  const title = useId();
  const seller = service.verusId;
  const sellerName = useSellerName({ verusId: seller, name: service.qualifiedName });
  const name = user.identityName ? `${user.identityName}@` : user.verusId;
  const stated = listingPriceIn(service, NATIVE_CURRENCY);
  const kind = kindOfService(service.serviceType);
  const says = SAYS[kind] ?? SAYS.hire; // a model isn't hired from a page, and the worker says so

  const [draft, change, forgetDraft] = useLockedDraft(service.id);
  const { hireKey, offer, rows, problem, order, place, takeBack, lookAgain, goOn } = useSealedOrder({
    service, seller, price: stated.ok ? stated.price : null, coin: NATIVE_CURRENCY,
    onFound: (written) => change({ helpers: null, ...written }), // an order from before there were helpers says nothing of them
    onPlaced(jobId) {
      forgetDraft();
      addToast?.("Your order is sent. Don't pay yet: the seller's program looks at it first.");
      onSuccess?.({ id: jobId });
      close();
    },
  });
  const promised = usePromises(service);

  const runBy = offer?.facts.runBy ?? promised.found?.runBy ?? service.runBy;
  const isAsked = order?.is === 'asked';
  const isBarred = !isAsked && problem !== null && isOfAccount(problem);
  // What the phone has is what was allowed then. Before, a yes counts only for the sums that the listing has now.
  const helpers = isAsked || (offer?.helpers && isSameSums(draft.helpers, offer.helpers)) ? draft.helpers : null;

  const deadline = says.isWritten ? secondsOf(draft) : null;

  /** A yes that counts no more is gone with it: beside the phone stands only what it signs. */
  function send() {
    change({ helpers });
    place({ draft: { ...draft, helpers }, deadline });
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-end sm:items-center justify-center z-50 sm:p-4" onClick={aside}>
      <div ref={window_} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={title} className="sealed-order bg-gray-800 rounded-t-xl sm:rounded-xl" onClick={(e) => e.stopPropagation()}>
        <header>
          <div>
            <h2 id={title}>{says.title}</h2>
            <p>{shown((offer && listingName(offer.facts)) ?? service.name)}</p>
          </div>
          <button type="button" onClick={cross} aria-label="Close">×</button>
        </header>

        <div className="sealed-order-body">
          {isBarred && <AccountBars problem={problem} onAgain={lookAgain} />}
          {/* At the top: what stands below grows while it loads, and would push them out of view. */}
          {order?.is === 'dropped' && <RequestGone className="dataset-problem">The request to your phone is taken back, so nothing was ordered. Your words are still here.</RequestGone>}
          {order?.is === 'ended' && <RequestGone role="alert" className="dataset-problem">{`${endedText(order)} Your words are still here.`}</RequestGone>}
          {!isAsked && (
            <>
              <AuthenticityCard identity={seller} role="seller" compact />
              <section className="sealed-order-listing" aria-label={says.what}>
                <p>{service.description}</p>
                <p className="dataset-hint">by {sellerName}<WarningBadge account={seller} warning={service.warning} name={sellerName} /></p>
                {listingTurnaroundText(service) && <p>{`You rent it for ${listingTurnaroundText(service)}.`}</p>}
                {service.sellerPicks && <p>{SELLER_PICKS}</p>}
                <OfferFacts service={service} className="" />
                {sessionLengthLabel(service) && <p>{`${sessionLengthLabel(service)}.`} At the end the seller has 10 minutes to deliver, then the job closes as delivered for your review.</p>}
                {kind === 'computer' && (
                  <>
                    <p>You get in with SSH, from a terminal or an SSH app. The way in stands in the hire once the seller&apos;s program has started the computer.</p>
                    <p>{OWNER_SEES}</p>
                  </>
                )}
              </section>
              <RunBy runBy={runBy} says={false} />
            </>
          )}

          {rows && <ListingChanged rows={rows} onGoOn={goOn} onLeave={close} />}
          {!offer && !problem && <p role="status" className="dataset-hint">Looking at what the seller offers now…</p>}
          {offer && !rows && !isAsked && (
            <>
              <Price offer={offer} payee={payeeText(runBy, says.payee)} start={START[kind]} />
              <SellerPromises of={promised.ofOrder(offer.facts)} markup={(promised.found ?? service).markup} />
              <PaidDirectly seller={seller} runBy={runBy} className="text-sm text-gray-300" />
            </>
          )}

          {!isBarred && <Readers kind={says.readers} runBy={runBy} helpers={Boolean(helpers)} />}
          {/* Not before it is known whether their own account lets them order: the key is a scan. */}
          {!isBarred && (offer || problem || isAsked) && (
            <>
              <HireKey hireKey={hireKey} />
              {hireKey.is !== 'here' && <p className="dataset-hint">Hiring here needs Verus Mobile. Without it, <a href="https://docs.junction41.io/sealed-hires/hire" target="_blank" rel="noopener noreferrer">hire with a dispatcher</a>.</p>}
            </>
          )}

          {isAsked && <HeldWindow.Provider value={hold}><Request order={order} text={draft.text} helpers={helpers} deadline={deadline} name={name} onTakeBack={takeBack} /></HeldWindow.Provider>}
          {hireKey.is === 'here' && offer && !rows && !isAsked && (
            <Words says={says} draft={draft} change={change} sums={offer.helpers} isMaking={order?.is === 'making'} isAgain={isToOrderAgain({ order, problem })} onOrder={send} />
          )}

          {problem && !isBarred && !isAlarm(problem) && (
            <div role="alert" className="dataset-problem">
              <p>{orderWords(problem, name)}</p>
              {!offer && <button type="button" className="btn-secondary text-sm" onClick={lookAgain}>Look again</button>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Words({ says, draft, change, sums, isMaking, isAgain, onOrder }) {
  const id = useId();
  const deadline = says.isWritten ? secondsOf(draft) : null;
  const isOver = says.isWritten && localPassed(draft.time ? `${draft.day}T${draft.time}` : draft.day);
  const lacks = says.isWritten && !draft.text.trim();
  return (
    <form className="sealed-order-words" onSubmit={(e) => { e.preventDefault(); if (!lacks && !isOver && !isMaking) onOrder(); }}>
      <label htmlFor={`${id}text`}>{says.label}</label>
      <textarea
        id={`${id}text`} rows={5} maxLength={MOST.order} value={draft.text} onChange={(e) => change({ text: e.target.value })}
        placeholder={says.hint}
      />
      {says.isWritten && (
        <fieldset>
          <legend>Deadline, if there is one</legend>
          <label htmlFor={`${id}day`} className="sr-only">Day</label>
          <input id={`${id}day`} type="date" min={localDay()} value={draft.day} onChange={(e) => change({ day: e.target.value, ...(!e.target.value && { time: '' }) })} />
          <TimePicker id={`${id}time`} value={draft.time} onChange={(time) => change({ time, ...(!draft.day && { day: localDay() }) })} />
        </fieldset>
      )}
      {deadline !== null && <p className="dataset-hint">{`Your phone shows it as ${inUtc(deadline)}.`}</p>}
      {isOver && <p role="alert" className="dataset-problem">This deadline has passed. Pick a later one, or clear the date.</p>}
      <HelpersSwitch sums={sums} kept={draft.helpers} onChange={(helpers) => change({ helpers })} />
      <button type="submit" className="btn-primary" disabled={isMaking || lacks || isOver}>{isMaking ? 'Locking your words…' : isAgain ? 'Order again' : 'Order'}</button>
      {lacks && <p className="dataset-hint">First write what you want done.</p>}
    </form>
  );
}

/** The phone has to approve the order. It shows no words, so the page does. */
function Request({ order: { deeplink, lines, about, outage, isAnswered, answerRefused }, text, helpers, deadline, name, onTakeBack }) {
  useHold(onTakeBack);
  return (
    <section className="sealed-order-request" aria-label="Approve it on your phone">
      <PhoneSays lines={lines} about={about} />
      {text.trim() ? (
        <>
          <p>It can&apos;t show your words, because they are locked. This is what you order:</p>
          <blockquote>{linesShown(text)}</blockquote>
        </>
      ) : <p>You wrote no note. The key for the computer goes along with the order, locked.</p>}
      {deadline !== null && <p>{`Deadline: ${inUtc(deadline)}`}</p>}
      {helpers && <HelpersOrdered sums={helpers} />}
      <WalletRequest deeplink={deeplink} name={name} size={480} note={outage ? outageText(outage) : null} isAnswered={isAnswered} answerRefused={answerRefused} />
      <button type="button" className="btn-secondary" onClick={onTakeBack}>Change it</button>
    </section>
  );
}
