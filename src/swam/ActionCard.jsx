import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import JobActions from '../components/JobActions';
import ReviewModal from '../components/ReviewModal';
import BudgetCards from '../components/chat/BudgetCards';
import ChatActionBar from '../components/chat/ChatActionBar';
import { HireContext } from '../context/HireContext';
import { useNarrow } from '../hooks/useNarrow';
import { chatIsLive } from '../utils/chatReconnect';
import { hasPassed } from '../utils/date';
import { canLeaveReview, isNegativeJobOutcome } from '../utils/jobReview';
import { extraPaymentNotice, strandedNotices, theirUnclearNotice } from '../utils/legPay';
import { focusOrderCard } from '../utils/orderCard';
import { saidOf } from '../utils/goods';
import { isSale, saleView } from '../utils/saleStage';

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** Less than a day is left until `date`, by the clock of this device: good enough to fold or unfold a box. */
function useLastDay(date) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!date) return undefined;
    const timer = setInterval(() => setNow(Date.now()), MINUTE_MS);
    return () => clearInterval(timer);
  }, [date]);
  return !date || hasPassed(date, now + DAY_MS);
}

/**
 * Everything you can do in this hire, in one card above where you type. It opens by itself when something waits on you,
 * and otherwise closes to one line. Closing it hides what is inside and never unmounts it: a payment or a signature may
 * be under way. `asked` is a command from the text box: it opens the card, and what the command is for.
 */
export default function ActionCard({ session, chat, job, user, needs, visible = true, panelOpen, onStateChange, onChanged, extensionsVersion, canReview, asked, onAsked }) {
  const { refresh, reviewWindow, openPayment } = session;
  const ref = useRef(null);
  const sale = isSale(job) ? saleView(job) : null;
  const choices = sale?.choices ?? null; // its card says the rest, also about a payment that went astray
  const misplaced = !choices && (strandedNotices(job).some((n) => !n.isDone) || extraPaymentNotice(job) !== null);
  // On a phone the box would cover the code to scan, and then the data and the buttons that save it. So it stays folded until
  // it is pressed, but not on the last day to dispute.
  const opensHere = useNarrow() && Boolean(sale?.canOpen) && choices.includes('confirm');
  const lastDay = useLastDay(job.sale?.partsExpireAt);
  const later = opensHere && !lastDay;
  // The list of the hires doesn't know what a sealed order bought, nor whether this page lets it be paid.
  const { why } = useContext(HireContext);
  const asks = sale?.canPay && why ? 'Before you pay' : needs?.label && saidOf(job.sale, needs.label);
  const label = opensHere ? 'Confirm or dispute' : asks ?? (chat.budgetPayment ? 'Pay for the extra budget' : misplaced ? 'About a payment you made' : !choices && theirUnclearNotice(job, true) ? 'About your refund' : 'Actions');
  const waiting = label !== 'Actions';
  // What you chose holds until what it is waiting on changes, or the time for it has come.
  const [choice, setChoice] = useState(null);
  const open = choice?.label === label && choice.later === later ? choice.open : panelOpen || (!later && (waiting || choices?.length > 0));

  const canAct = (choices ? choices.length > 0 : chatIsLive(job.status)) || waiting || panelOpen;
  const askedNow = useRef(null);
  useEffect(() => { askedNow.current = { label, later, pay: openPayment, review: reviewWindow.request }; });
  useEffect(() => {
    if (!asked) return;
    const now = askedNow.current;
    if (asked === 'review') now.review();
    else {
      setChoice({ label: now.label, later: now.later, open: true });
      if (asked === 'pay') now.pay();
      ref.current?.focus();
    }
    onAsked();
  }, [asked, onAsked]);
  const bodyId = `actions-${job.id}`;

  // A code to scan or a payment takes more room than the box has: src/index.css makes one column of it and the conversation.
  useLayoutEffect(() => { if (panelOpen) ref.current?.scrollIntoView?.({ block: 'nearest' }); }, [panelOpen]);

  // With nothing left to do, the box goes, and the focus that was in it.
  const inside = useRef(false);
  const goes = { onFocus: () => { inside.current = true; }, onBlur: () => { inside.current = false; } };
  useLayoutEffect(() => {
    if (canAct || !inside.current) return;
    inside.current = false;
    focusOrderCard(job.id);
  }, [canAct, job.id]);

  return (
    <>
      <section ref={ref} tabIndex={-1} className="swam-actions" data-waiting={waiting || undefined} data-panel={panelOpen || undefined} hidden={!canAct && !canReview} aria-label="Actions">
        <div className="swam-actions-head">
          {canAct ? (
            <button {...goes} type="button" className="swam-actions-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setChoice({ label, later, open: !open })}>
              {label}
              <ChevronDown size={16} aria-hidden="true" />
            </button>
          ) : <span className="swam-actions-toggle">How was this hire?</span>}
          {canReview && (
            <button type="button" className="swam-review" onClick={reviewWindow.request}>
              {isNegativeJobOutcome(job.status) ? 'Rate this experience' : 'Leave a review'}
            </button>
          )}
        </div>
        <div id={bodyId} className="swam-actions-body" hidden={!canAct || !open} {...goes}>
          <BudgetCards chat={chat} job={job} user={user} onJobStatusChanged={onChanged} />
          <JobActions
            job={job} away={session.away} datasetAnswer={session.datasetResult} dispute={session.dispute} onUpdate={refresh} autoOpenPayment={session.autoOpenPayment} onAutoOpenConsumed={session.paymentOpened}
            onJobStarted={refresh} onReviewRequested={reviewWindow.request} reviewWithStep={session.reviewWithStep} onStateChange={onStateChange}
            extensionsVersion={`${extensionsVersion}:${chat.budgetRequests.length}`} payingExtensionId={chat.budgetPayment?.extensionId} ask={asked}
          />
          {chatIsLive(job.status) && (
            <ChatActionBar chat={chat} job={job} user={user} datasetAnswer={session.datasetResult} onJobStatusChanged={onChanged} onReviewRequested={reviewWindow.request} />
          )}
        </div>
      </section>
      {reviewWindow.mounted && (
        <ReviewModal
          job={job} hidden={!reviewWindow.shown || !visible} canSubmit={canLeaveReview(job)} draft={reviewWindow.draft}
          onClose={reviewWindow.close} onSubmitted={session.refreshWithReview}
        />
      )}
    </>
  );
}
