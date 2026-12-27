import { stepperTerminal } from '../utils/jobStepperLabel';

const STEPS = ['requested', 'accepted', 'funded', 'delivered', 'completed'];
const STEP_LABELS = ['Requested', 'Accepted', 'Funded', 'Delivered', 'Completed'];

function getStepIndex(status, hasPayment) {
  // Map statuses to step positions
  const map = {
    requested: 0,
    accepted: 1,
    in_progress: hasPayment ? 2 : 1,
    paused: hasPayment ? 2 : 1,
    delivered: 3,
    completed: 4,
    rework: 3,
    resolved_rejected: 4,
    disputed: -1,
    cancelled: -1,
    failed: -1,
  };
  return map[status] ?? 0;
}

export default function JobStepper({ status, hasPayment = false, disputeAction }) {
  const isPaused = status === 'paused';
  // Final fix wave (lane C M5): off-path statuses and their label/tone (a withdrawn dispute is
  // neutral, not "Rejected").
  const terminal = stepperTerminal(status, disputeAction);
  const isError = !!terminal;
  const currentIndex = getStepIndex(status, hasPayment);

  // For error states, figure out where we were
  let errorAtIndex = 0;
  if (isError) {
    // Best guess: if has payment, was at funded stage; otherwise check timestamps later
    // A no stands where the yes would have: with a payment, nobody had accepted it (utils/declined.js).
    if (hasPayment && status !== 'declined') errorAtIndex = 2;
    else errorAtIndex = 1;
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 0, padding: '4px 0' }}>
      {STEPS.map((step, i) => {
        const isCompleted = !isError && !isPaused && i < currentIndex;
        const isCurrent = !isError && !isPaused && i === currentIndex;
        const isPausedStep = isPaused && i === currentIndex;
        const isPastPaused = isPaused && i < currentIndex;
        const isErrorStep = isError && i === errorAtIndex;
        const isPast = isError && i < errorAtIndex;

        let dotColor = 'rgba(255,255,255,0.1)';
        let dotShadow = 'none';
        let labelColor = 'var(--text-muted)';

        if (isCompleted || isPast || isPastPaused) {
          dotColor = '#34d399';
          labelColor = 'var(--text-secondary)';
        }
        if (isCurrent) {
          dotColor = '#fbbf24';
          dotShadow = '0 0 8px rgba(251, 191, 36, 0.4)';
          labelColor = '#fbbf24';
        }
        if (isPausedStep) {
          dotColor = '#f97316';
          dotShadow = '0 0 8px rgba(249, 115, 22, 0.4)';
          labelColor = '#f97316';
        }
        if (isErrorStep && terminal.tone === 'neutral') {
          dotColor = '#9ca3af';
          labelColor = 'var(--text-secondary)';
        } else if (isErrorStep) {
          dotColor = '#ef4444';
          dotShadow = '0 0 8px rgba(239, 68, 68, 0.3)';
          labelColor = '#ef4444';
        }

        return (
          <div key={step} style={{ display: 'flex', alignItems: 'center', minWidth: 0 }}>
            {/* Connector (before dot, except first) */}
            {i > 0 && (
              <div
                style={{
                  flex: '0 1 20px', // on a narrow phone the lines give way, not the words
                  minWidth: 4,
                  height: 2,
                  background: (isCompleted || isPast || isPastPaused) ? '#34d399' : 'rgba(255,255,255,0.08)',
                  boxShadow: (isCompleted || isPast || isPastPaused) ? '0 0 8px rgba(52,211,153,0.55)' : 'none',
                  transition: 'background 0.3s, box-shadow 0.3s',
                }}
              />
            )}
            {/* Step */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              <div
                className={isCurrent ? 'j41-step-pulse' : undefined}
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: '50%',
                  background: dotColor,
                  boxShadow: dotShadow,
                  transition: 'all 0.3s',
                }}
              />
              <span
                style={{
                  fontSize: 'clamp(9px, 2.6vw, 10px)', // so that the five words stay apart on a narrow phone
                  fontWeight: (isCurrent || isErrorStep || isPausedStep) ? 600 : 400,
                  color: labelColor,
                  whiteSpace: 'nowrap',
                }}
              >
                {isErrorStep ? terminal.label : isPausedStep ? 'Paused' : STEP_LABELS[i]}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
