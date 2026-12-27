// Final fix wave (lane C M5): the stepper's label and tone for a job off the happy path.
// resolved_rejected is the neutral terminal for three outcomes: the seller rejected the dispute,
// the buyer withdrew it, or the resolver closed it with no penalty. Only a rejection is shown as
// "Rejected" in the error tone; a withdrawal reads "Dispute withdrawn", and when the outcome is
// not known (the job list has no dispute row) it reads "Dispute closed", both neutral.

const LABELS = {
  disputed: 'Disputed',
  cancelled: 'Cancelled',
  failed: 'Payment failed',
  defaulted: 'Refund owed',
  attach_failed: 'Never started',
};

/**
 * { label, tone: 'error' | 'neutral' } for a terminal or off-path status, or null for a status
 * on the normal steps. `disputeAction` is the dispute row's action when the page has it.
 */
export function stepperTerminal(status, disputeAction) {
  if (status === 'resolved_rejected') {
    if (disputeAction === 'withdrawn') return { label: 'Dispute withdrawn', tone: 'neutral' };
    if (disputeAction === 'rejected') return { label: 'Rejected', tone: 'error' };
    return { label: 'Dispute closed', tone: 'neutral' };
  }
  if (status === 'declined') return { label: 'Declined', tone: 'neutral' }; // utils/declined.js: it counts against nobody
  if (status === 'resolved') return { label: 'Refunded', tone: 'neutral' }; // only a refund on record makes a job this
  if (LABELS[status]) return { label: LABELS[status], tone: 'error' };
  return null;
}
