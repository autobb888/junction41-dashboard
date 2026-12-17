import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import JobActions from '../components/JobActions';
import ReviewModal from '../components/ReviewModal';
import BudgetCards from '../components/chat/BudgetCards';
import ChatActionBar from '../components/chat/ChatActionBar';
import { chatIsLive } from '../utils/chatReconnect';
import { canLeaveReview, isNegativeJobOutcome } from '../utils/jobReview';
import { extraPaymentNotice, strandedNotices } from '../utils/legPay';
import { focusOrderCard } from '../utils/orderCard';
import { isSale, saleView } from '../utils/saleStage';

/**
 * Everything you can do in this hire, in one card above where you type. It opens by itself when something waits on you,
 * and otherwise closes to one line. Closing it hides what is inside and never unmounts it: a payment or a signature may
 * be under way. `asked` is a command from the text box: it opens the card, and what the command is for.
 */
export default function ActionCard({ session, chat, job, user, needs, visible = true, panelOpen, onStateChange, onChanged, extensionsVersion, canReview, asked, onAsked }) {
  const { refresh, reviewWindow, openPayment } = session;
  const ref = useRef(null);
  const choices = isSale(job) ? saleView(job).choices : null; // its card says the rest, also about a payment that went astray
  const misplaced = !choices && (strandedNotices(job).length > 0 || extraPaymentNotice(job) !== null);
  const label = needs?.label ?? (chat.budgetPayment ? 'Pay for the extra budget' : misplaced ? 'About a payment you made' : 'Actions');
  const waiting = label !== 'Actions';
  // What you chose holds until what it is waiting on changes.
  const [choice, setChoice] = useState(null);
  const open = choice?.label === label ? choice.open : waiting || panelOpen || choices?.length > 0;

  const canAct = (choices ? choices.length > 0 : chatIsLive(job.status)) || waiting || panelOpen;
  const askedNow = useRef(null);
  useEffect(() => { askedNow.current = { label, pay: openPayment, review: reviewWindow.request }; });
  useEffect(() => {
    if (!asked) return;
    const now = askedNow.current;
    if (asked === 'review') now.review();
    else {
      setChoice({ label: now.label, open: true });
      if (asked === 'pay') now.pay();
      ref.current?.focus();
    }
    onAsked();
  }, [asked, onAsked]);
  const bodyId = `actions-${job.id}`;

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
      <section ref={ref} tabIndex={-1} className="swam-actions" data-waiting={waiting || undefined} hidden={!canAct && !canReview} aria-label="Actions">
        <div className="swam-actions-head">
          {canAct ? (
            <button {...goes} type="button" className="swam-actions-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setChoice({ label, open: !open })}>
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
            job={job} away={session.away} datasetAnswer={session.datasetResult} onUpdate={refresh} autoOpenPayment={session.autoOpenPayment} onAutoOpenConsumed={session.paymentOpened}
            onJobStarted={refresh} onReviewRequested={reviewWindow.request} onStateChange={onStateChange}
            extensionsVersion={extensionsVersion} payingExtensionId={chat.budgetPayment?.extensionId} ask={asked}
          />
          {chatIsLive(job.status) && (
            <ChatActionBar chat={chat} job={job} user={user} datasetAnswer={session.datasetResult} onJobStatusChanged={onChanged} onReviewRequested={reviewWindow.request} />
          )}
        </div>
      </section>
      {reviewWindow.mounted && (
        <ReviewModal
          job={job} hidden={!reviewWindow.shown || !visible} canSubmit={canLeaveReview(job)}
          onClose={reviewWindow.close} onSubmitted={session.refreshWithReview}
        />
      )}
    </>
  );
}
