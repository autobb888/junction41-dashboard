import { useContext, useEffect, useState } from 'react';
import { HireContext } from '../../context/HireContext';
import { endedText, hireWords, isAlarm } from '../../hires/words';
import { useTimeOver } from '../../hooks/useTimeOver';
import { stillToPay, yesWords } from '../../utils/rentalTime';
import { useSealedSteps } from '../../hooks/useSealedSteps';
import { useStepRequest } from '../../hooks/useStepRequest';
import { apiFetch } from '../../utils/api';
import { NATIVE_CURRENCY } from '../../utils/currency';
import { shortTime } from '../../utils/date';
import { closesText, endsText, stepText } from '../../utils/disputeWithdraw';
import { saidOf } from '../../utils/goods';
import { IF_MEANT, isComing, legKey, MEANT_THIS, missingLeg, recordedOf, seenForLeg, seenText } from '../../utils/legPay';
import { canLeaveReview } from '../../utils/jobReview';
import { payeeOf, upperFirst } from '../../utils/payee';
import { keyIsNeeded } from '../../utils/saleCheck';
import { isSale } from '../../utils/saleStage';
import { gotText, isRental, isRented, refusalText } from '../../utils/sealedHire';
import { NOT_DONE_AGAIN } from '../../utils/stepRefusals';
import { linesShown } from '../../utils/visibleText';
import RequestGone from '../RequestGone';
import { useToast } from '../Toast';
import PayMore from './PayMore';
import { Accept, Complaint, MoreTime, TakeBack } from './StepForms';
import StepRequest from './StepRequest';

const AGREED = {
  time: 'More time was agreed. It counts',
  budget: 'A higher price was agreed. It counts',
  rework: 'You said yes to the work again. It begins',
};
/** The same once one of its two parts is paid or on its way. */
const NEXT = { time: 'It counts', budget: 'It counts', rework: 'The work begins' };
const SENT = "Both payments are on their way. This goes on by itself once they are confirmed. Don't send them again.";
/** `text` goes to the seller, sealed. `review` is for everybody, so it is never the same. */
const EMPTY = { text: '', amount: '', rating: 0, review: '' };
const FORMS = { complete: Accept, dispute: Complaint, more: MoreTime, dispute_withdraw: TakeBack };
/** Each follows on "… is accepted". */
const NOT_SAVED = ", but your review couldn't be saved. Your stars and words are still here: sign them once more.";
const TAKES_NONE = '. Junction41 takes no review of this hire, so yours was not saved.';
const WAS_THERE = '. There was a review of this hire already, so this one was not saved.';
/** Why a review is refused for good: signing it once more would change nothing. */
const FOR_GOOD = { RATING_ALREADY_SET: WAS_THERE, ...Object.fromEntries(['SELF_HIRE_BLOCKED', 'OWN_HIRE_NO_REVIEW', 'NO_REVIEWABLE_JOB', 'SELLER_NOT_FOUND'].map((code) => [code, TAKES_NONE])) };
/** The commands of the text box, and the step that each opens. */
const COMMANDS = { confirm: 'complete', dispute: 'dispute', time: 'more' };

/** One that is to be paid, with what the hire has on record of it: that is often read before the worker looks again. */
function withRecorded(job, more) {
  if (more.code) return more;
  const { agent, fee } = recordedOf(job, more.id);
  return { ...more, paid: { agent: Boolean(more.paid.agent || agent), fee: Boolean(more.paid.fee || fee) } };
}

/** What was agreed and has to be paid, in words, with the button that opens the payment. */
function ToPay({ job, more, onPay }) {
  const { what, amount, fee, currency, paid, id, code } = more;
  if (code) return <p role="alert" className="dataset-problem">{hireWords(more)}</p>;
  const payee = payeeOf(job);
  const seen = seenForLeg(job, legKey(job.id, { kind: what === 'rework' ? 'rework' : 'extension', id }));
  const unclear = [!paid.agent && seen.agent, !paid.fee && seen.fee].find((part) => part && !isComing(part));
  if ((paid.agent || seen.agent) && (paid.fee || seen.fee)) return <p role="status">{unclear ? seenText(unclear) : SENT}</p>;
  const missing = missingLeg({ agent: paid.agent || seen.agent, fee: paid.fee || seen.fee });
  const isMeant = unclear && missing === 'fee';
  const rest = missing === 'fee' ? `${fee} ${currency} to Junction41` : `${amount} ${currency} to ${payee}`;
  return (
    <div className="step-box">
      <p>{isMeant ? `${IF_MEANT}.` : unclear ? `${NEXT[what]} once you have paid ${rest} too.` : missing ? `We see your payment. ${NEXT[what]} once you have paid ${rest} too.` : `${AGREED[what]} once you pay ${amount} ${currency}, and ${fee} ${currency} to Junction41.`}</p>
      <button type="button" className="btn-primary text-sm" onClick={onPay}>{isMeant ? MEANT_THIS : missing ? (missing === 'fee' ? "Pay Junction41's fee" : `Pay ${payee}`) : `Pay ${amount} ${currency}`}</button>
    </div>
  );
}

const YesOrNo = ({ onYes, onNo, isBusy, children }) => (
  <div className="step-box">
    {children}
    <div className="step-buttons">
      {onYes && <button type="button" className="btn-primary text-sm" disabled={isBusy} onClick={onYes}>Say yes</button>}
      <button type="button" className="btn-secondary text-sm" disabled={isBusy} onClick={onNo}>Say no</button>
    </div>
  </div>
);

/** What the seller asks for on top, in their own words. */
function Ask({ ask, isBusy, onYes, onNo }) {
  const { what, amount, fee, currency, text, code } = ask;
  const says = amount === '0' ? `The seller asks for ${what === 'time' ? 'more time' : 'a change'}. It costs nothing.`
    : what === 'time' ? `The seller asks for more time. It costs ${amount} ${currency}, and ${fee} ${currency} to Junction41.`
      : `The seller asks for a higher price: ${amount} ${currency} more, and ${fee} ${currency} to Junction41.`;
  return (
    <YesOrNo isBusy={isBusy} onYes={code ? null : onYes} onNo={onNo}>
      {code ? <p role="alert" className="dataset-problem">{hireWords(ask)}</p> : <p>{says}</p>}
      {text && <blockquote>{linesShown(text)}</blockquote>}
    </YesOrNo>
  );
}

/** The seller offers to do the work again, after a dispute. */
function Offer({ job, answer, isBusy, onYes, onNo }) {
  const { reworkCost, fee, currency, code } = answer;
  if (isRented(job)) {
    return (
      <div className="step-box">
        <p>{`The seller offered to do it again. ${NOT_DONE_AGAIN}`}</p>
        <div className="step-buttons"><button type="button" className="btn-primary text-sm" disabled={isBusy} onClick={onNo}>Ask for money back instead</button></div>
      </div>
    );
  }
  return (
    <YesOrNo isBusy={isBusy} onYes={code ? null : onYes} onNo={onNo}>
      {code ? <p role="alert" className="dataset-problem">{hireWords(answer)}</p>
        : <p>{`The seller offers to do the work again. ${reworkCost === '0' ? 'It costs you nothing more.' : `It costs ${reworkCost} ${currency}, and ${fee} ${currency} to Junction41.`}`}</p>}
      <p className="dataset-hint">If you say no, they have to answer your dispute again, and get new time for it.</p>
    </YesOrNo>
  );
}

/** A hire whose key this browser doesn't have, for somebody whose wallet doesn't have it any more either. */
function WithoutKey({ job, got, ends, can, isOpen, onStep }) {
  const [isToggled, setIsToggled] = useState(false);
  const canDispute = can.dispute && !keyIsNeeded(job);
  return (
    <details open={isOpen || isToggled} onToggle={(e) => setIsToggled(e.currentTarget.open)}>
      <summary>You can&apos;t open this hire any more?</summary>
      <div className="step-form">
        <p>First try the wallet that you ordered with. Without the key you can still do this, without words:</p>
        {canDispute && closesText(job) && <p>{closesText(job)}</p>}
        {can.dispute_withdraw && endsText(job) && <p>{endsText(job)}</p>}
        <div className="step-buttons">
          {can.complete && !ends && <button type="button" className="btn-secondary text-sm" onClick={() => onStep('complete')}>{`Accept ${got}`}</button>}
          {canDispute && <button type="button" className="btn-secondary text-sm" onClick={() => onStep('dispute')}>Open a dispute without words</button>}
          {can.dispute_withdraw && <button type="button" className="btn-secondary text-sm" onClick={() => onStep('dispute_withdraw')}>Take your dispute back</button>}
          {can.complete && ends && <button type="button" className="btn-secondary text-sm" onClick={() => onStep('complete')}>{ends.button}</button>}
        </div>
        {can.dispute && isSale(job) && <p>{canDispute ? saidOf(job.sale, 'Without the key nobody checks the data for you, and the seller can reject the dispute.')
          : 'The seller has sent this a second time, so a dispute about it goes only with a proof, and only a browser that opens this hire can make one. '
            + `Open this hire here with one scan of the wallet that you ordered with. You can open a dispute until ${shortTime(job.sale.partsExpireAt)}.`}</p>}
        <p>Say it only if no wallet and no browser opens this hire any more. The seller is told, and you can&apos;t take it back. A dispute and a refund go on, without words.</p>
        <button type="button" className="btn-secondary text-sm" onClick={() => onStep('keys_lost')}>Tell the seller that the keys are lost</button>
      </div>
    </details>
  );
}

/**
 * What the buyer of a sealed hire does after the order. Where the hire is open in this browser, that is held against what the seller wrote and signed; where it
 * isn't, only the steps without words go. `news` counts what came over the chat, `command` is one of the text box. `onState({ panelOpen, isReviewGoing,
 * extensionRequests, budgetRequests, extensionsToPay, extensions })` tells the rest of the page what is open and what waits here, whether the phone has a review, and
 * the list of requests for more time. `review`: what the page knows of one, and has to hear of one that goes along with a yes (useJobSession.js).
 */
export default function SealedSteps({ job, news, command, onUpdate, onState, review }) {
  const toast = useToast();
  const got = gotText(job);
  const { hire } = useContext(HireContext);
  const isOpen = hire?.is === 'open' && hire.seller === 'taken';
  const isLocked = hire?.is === 'locked';
  const reasons = isOpen ? hire.items.filter(({ type, kind }) => type === 'step' || /_reason$|_response$/.test(kind)).length : 0;
  const isOver = useTimeOver(job);
  const { can: byStatus, asked, asks, mine, answer, toPay: agreed, extensions, problem, look } = useSealedSteps(job.id, { isKnown: isOpen || isLocked, changed: `${job.status} ${reasons} ${news}` });
  const can = isOver ? { complete: byStatus.complete } : byStatus;
  const toPay = stillToPay(job, agreed).map((more) => withRecorded(job, more));
  const [payingId, setPayingId] = useState(null);
  const [form, setForm] = useState(null);
  const [draft, setDraft] = useState(EMPTY);
  const [refused, setRefused] = useState(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isTold, setIsTold] = useState(false);
  const changed = () => { look(); onUpdate?.(); };
  const step = useStepRequest(job.id, {
    found: asked,
    onDone(action, saved, given) {
      setForm(null);
      setDraft(EMPTY);
      setIsTold(action === 'keys_lost');
      if (saved) {
        const isLost = !saved.isSaved && !FOR_GOOD[saved.code];
        review?.over(isLost ? given : null);
        if (!saved.isSaved) toast(`${upperFirst(got)} is accepted${FOR_GOOD[saved.code] ?? NOT_SAVED}`, 'error');
      }
      changed();
    },
    onUndone({ rating, words }) {
      setDraft({ ...draft, rating, review: words });
      setForm('complete');
    },
  });
  const { request, end } = step;

  const offer = can.rework_accept && answer?.action === 'rework' ? answer : null;
  const paying = toPay.find(({ id, code }) => id === payingId && !code);
  const Form = isOpen || form === 'complete' ? FORMS[form] : undefined; // the others have words, which need the key
  const panelOpen = Boolean(paying || request || Form);
  const isReviewGoing = Boolean(request?.review);
  const count = (what) => asks.filter((ask) => ask.what === what).length;
  const [extensionRequests, budgetRequests, extensionsToPay] = [count('time'), count('budget'), toPay.filter(({ code, what }) => !code && what !== 'rework').length];
  useEffect(() => { onState({ panelOpen, isReviewGoing, extensionRequests, budgetRequests, extensionsToPay, extensions }); }, [panelOpen, isReviewGoing, extensionRequests, budgetRequests, extensionsToPay, extensions, onState]);

  const reviewGoes = review?.goes;
  useEffect(() => { if (!isReviewGoing) return undefined; reviewGoes?.(true); return () => reviewGoes?.(false); }, [isReviewGoing, reviewGoes]);

  function cancel() {
    setForm(null);
    setDraft({ ...draft, rating: 0, review: '' }); // or somebody in a hurry signs with the next yes what they took back
  }
  const saving = request?.isSaving ? request.review : null;
  const keepReview = review?.keep;
  useEffect(() => { if (saving) keepReview?.(saving); }, [saving, keepReview]); // for a page that is loaded again before it is stored

  const takesReview = canLeaveReview(job) && !review?.isThere;
  function start(action) {
    setRefused(null);
    if (action === 'complete' ? takesReview || isRented(job) : isOpen && FORMS[action]) setForm(action); // the yes to something rented ends it, so that is said first
    else step.ask({ action });
  }
  useEffect(() => {
    const action = COMMANDS[command];
    if (action && !panelOpen && (action === 'more' ? can.time : can[action])) start(action);
  }, [command]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isOpen && !isLocked) return null;

  /** A no is nothing that the phone signs. */
  async function sayNo(path) {
    setIsBusy(true);
    setRefused(null);
    try {
      const res = await apiFetch(`/v1/jobs/${job.id}${path}`, { method: 'POST' });
      if (!res.ok) setRefused(refusalText(await res.json().catch(() => null), "Junction41 didn't take your no. Try again."));
    } catch {
      setRefused("Your no didn't arrive. Try again.");
    } finally {
      setIsBusy(false);
      changed();
    }
  }
  const said = step.problem && !isAlarm(step.problem) ? hireWords(step.problem) : refused;
  const ends = yesWords(job, extensions);
  const yes = can.complete && <button type="button" className={`${ends || isRental(job) ? 'btn-secondary' : 'btn-primary'} text-sm`} onClick={() => start('complete')}>{ends?.button ?? `Accept ${got}`}</button>;

  return (
    <div className="sealed-steps">
      {said && <p role="alert" className="dataset-problem">{said}</p>}
      {end?.is === 'ended' && <RequestGone role="alert" className="dataset-problem">{endedText(end)}</RequestGone>}
      {end?.is === 'dropped' && <RequestGone className="dataset-problem">The request to your phone is taken back, so nothing was done.</RequestGone>}
      {problem && !isAlarm(problem) && <p role="status" className="dataset-problem">{hireWords(problem)}</p>}
      {isTold && <p role="status">The seller knows now that you can&apos;t read this hire any more.</p>}
      {request ? <StepRequest got={got} warning={request.action === 'complete' ? ends?.warns : stepText(job, request.action)} request={request} onTakeBack={step.takeBack} />
        : paying ? <PayMore key={paying.id} job={job} more={paying} onDone={() => { setPayingId(null); changed(); }} onClose={() => setPayingId(null)} />
          : Form ? <Form job={job} ends={ends} takesReview={takesReview} draft={draft} onDraft={setDraft} onGo={step.ask} onCancel={cancel} />
            : isLocked ? <WithoutKey job={job} got={got} ends={ends} can={can} isOpen={command === 'dispute' || command === 'confirm'} onStep={start} />
              : (
                <>
                  {toPay.map((more) => <ToPay key={more.id} job={job} more={more} onPay={() => setPayingId(more.id)} />)}
                  {asks.map((ask) => <Ask key={ask.id} ask={ask} isBusy={isBusy} onYes={() => step.ask({ action: 'more_yes', askId: ask.id })} onNo={() => sayNo(ask.what === 'time' ? `/extensions/${ask.id}/reject` : `/budget-request/${ask.id}/decline`)} />)}
                  {offer && <Offer job={job} answer={offer} isBusy={isBusy} onYes={() => step.ask({ action: 'rework_accept' })} onNo={() => sayNo('/dispute/rework-decline')} />}
                  {mine.map(({ id, what, amount }) => <p key={id} role="status">{`You asked for ${what === 'time' ? 'more time' : 'a higher price'}, for ${amount} ${NATIVE_CURRENCY}. The seller hasn't answered yet.`}</p>)}
                  <div className="step-buttons">
                    {!ends && yes}
                    {can.time && !hire.isLostThere && mine.length === 0 && <button type="button" className="btn-secondary text-sm" onClick={() => start('more')}>Ask for more time</button>}
                    {can.dispute && <button type="button" className="btn-danger text-sm" onClick={() => start('dispute')}>Open a dispute</button>}
                    {can.dispute_withdraw && <button type="button" className="btn-secondary text-sm" onClick={() => start('dispute_withdraw')}>Take your dispute back</button>}
                    {ends && yes}
                  </div>
                </>
              )}
    </div>
  );
}
