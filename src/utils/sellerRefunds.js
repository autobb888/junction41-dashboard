const count = (n) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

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
