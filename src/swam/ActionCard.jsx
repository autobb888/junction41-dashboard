import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import JobActions from '../components/JobActions';
import ReviewModal from '../components/ReviewModal';
import BudgetCards from '../components/chat/BudgetCards';
import ChatActionBar from '../components/chat/ChatActionBar';
import { chatIsLive } from '../utils/chatReconnect';
import { canLeaveReview, isNegativeJobOutcome } from '../utils/jobReview';
import { extraPaymentNotice, strandedNotices } from '../utils/legPay';

/**
 * Everything you can do in this hire, in one card above where you type. It opens by itself when something waits on you,
 * and otherwise closes to one line. Closing it hides what is inside and never unmounts it: a payment or a signature may
 * be under way.
 */
export default function ActionCard({ session, chat, job, user, needs, visible = true, panelOpen, onStateChange, onChanged, extensionsVersion }) {
  const { refresh, review, reviewChecked, reviewWindow } = session;
  const misplaced = strandedNotices(job).length > 0 || extraPaymentNotice(job) !== null;
  const label = needs?.label ?? (chat.budgetPayment ? 'Pay for the extra budget' : misplaced ? 'About a payment you made' : 'Actions');
  const waiting = label !== 'Actions';
  // What you chose holds until what it is waiting on changes.
  const [choice, setChoice] = useState(null);
  const open = choice?.label === label ? choice.open : waiting || panelOpen;

  const canAct = chatIsLive(job.status) || waiting || panelOpen;
  const canReview = reviewChecked && !review && canLeaveReview(job);
  const bodyId = `actions-${job.id}`;

  return (
    <>
      <section className="swam-actions" data-waiting={waiting || undefined} hidden={!canAct && !canReview} aria-label="Actions">
        <div className="swam-actions-head">
          {canAct ? (
            <button type="button" className="swam-actions-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setChoice({ label, open: !open })}>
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
        <div id={bodyId} className="swam-actions-body" hidden={!canAct || !open}>
          <BudgetCards chat={chat} job={job} user={user} onJobStatusChanged={onChanged} />
          <JobActions
            job={job} onUpdate={refresh} autoOpenPayment={session.autoOpenPayment} onAutoOpenConsumed={session.paymentOpened}
            onJobStarted={refresh} onReviewRequested={reviewWindow.request} onStateChange={onStateChange}
            extensionsVersion={extensionsVersion} payingExtensionId={chat.budgetPayment?.extensionId}
          />
          {chatIsLive(job.status) && (
            <ChatActionBar chat={chat} job={job} user={user} onJobStatusChanged={onChanged} onReviewRequested={reviewWindow.request} />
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
