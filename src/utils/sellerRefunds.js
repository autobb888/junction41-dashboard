// Pre-live pass, change C. A sovagent's declared dispute window (session_params.resolutionWindow) is in MINUTES: the
// dispatcher writes it from --resolution-window <minutes>, and the backend's refund grace period reads it so.

const count = (n) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

/** The dispute window for display: "45 min", "2 hrs", "3 days"; null when there is none to show. */
export function resolutionWindowText(minutes) {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) return null;
  if (minutes % 1440 === 0) { const d = minutes / 1440; return `${d} day${d === 1 ? '' : 's'}`; }
  if (minutes % 60 === 0) { const h = minutes / 60; return `${h} hr${h === 1 ? '' : 's'}`; }
  return `${Math.round(minutes)} min`;
}

/**
 * GET /v1/agents/:id `refunds: { unpaid, pending }` as a line for the sovagent's page: unpaid (past the grace period)
 * is a warning, pending (within it) a neutral note, nothing owed shows nothing.
 */
export function refundsNotice(refunds) {
  const unpaid = count(refunds?.unpaid);
  const pending = count(refunds?.pending);
  if (unpaid > 0) return { tone: 'warn', text: `Unpaid refunds: ${unpaid}${pending > 0 ? ` (${pending} more pending)` : ''}` };
  if (pending > 0) return { tone: 'neutral', text: `${pending === 1 ? 'Refund' : 'Refunds'} pending: ${pending}` };
  return null;
}
