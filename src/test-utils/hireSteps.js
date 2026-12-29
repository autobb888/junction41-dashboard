// Test-only: the later steps of a hire at the server of hireServer.js: more time or a higher price, a complaint and its answer, and what a phone signs for them.
import { sellerKit } from './hireSeller.js';

const LISTS = { time: 'extensions', budget: 'budgets' };
const OPEN = ['in_progress', 'paused', 'rework', 'delivered'];

/** What a hire has besides its log. `wants` stores a request, as Junction41 does. */
export function stepsOf(hire, now) {
  Object.assign(hire, {
    extensions: [], budgets: [], dispute: null,
    wants(what, by, { amount, tokens = null, ...more }) {
      const rows = hire[LISTS[what]];
      const row = {
        id: `${what}-${hire.extensions.length + hire.budgets.length + 1}`, amount: Number(amount), reason: null, status: 'pending', createdAt: new Date(now()).toISOString(),
        ...(what === 'time' ? { jobId: hire.id, requester: by, agentTxid: null, feeTxid: null, estimatedTokens: tokens, grantedTokens: null, kind: 'extension' } : { requester: by === hire.buyer ? 'buyer' : 'agent', currency: 'VRSCTEST', breakdown: null }), ...more,
      };
      rows.push(row);
      return row;
    },
  });
}

/** A yes to a request. A higher price that was agreed to goes on as an extension of its own. */
export function agree(hire, what, id) {
  const row = hire[LISTS[what]].find((r) => r.id === id);
  if (row?.status !== 'pending') return false;
  row.status = 'approved';
  if (what === 'budget') Object.assign(hire.wants('time', row.requester === 'buyer' ? hire.buyer : hire.seller.id, { amount: row.amount, ...(row.signed && { signed: row.signed, minutes: row.minutes }) }), { status: 'approved' });
  return true;
}

const has = (hire, kind, commit) => hire.log.some(({ frame }) => frame && JSON.parse(frame).h.kind === kind && JSON.parse(frame).h.commit === commit);
const named = (text, field) => text.match(new RegExp(`\\|${field}:([^|]*)`))?.[1];

const FIELDS = { complete: ['review'], more: ['estimatedTokens'], more_yes: ['requestId', 'what'] };

/** Why Junction41 doesn't ask the phone for this step, as a code, or null. */
export function stepRefused(hire, { action, text, ...more }) {
  if (Object.keys(more).some((name) => !(FIELDS[action] ?? []).includes(name))) return 'VALIDATION_ERROR';
  if (!text.includes(hire.ref)) return 'STEP_TEXT_WRONG';
  if (more.review?.message && !more.review.prosePublic) return 'SEALED_HIRE_REQUIRED';
  if (more.review && hire.review) return 'RATING_ALREADY_SET';
  if (action === 'dispute' && named(text, 'Reason') !== '-' && !has(hire, 'dispute_reason', named(text, 'Reason'))) return 'REASON_FRAME_MISSING';
  if (action === 'more' && !has(hire, named(text, 'What') === 'time' ? 'extension_reason' : 'budget_reason', named(text, 'Words'))) return 'WORDS_FRAME_MISSING';
  if (action === 'more_yes' && !OPEN.includes(hire.status)) return 'INVALID_STATUS';
  if (action === 'more' && named(text, 'What') === 'time' && Number(named(text, 'Minutes')) !== minutesFor(Number(named(text, 'Amt').split(' ')[0]))) return 'MINUTES_DIFFER';
  return null;
}
const minutesFor = (amount) => amount * 40;
/** This very step was done before: nobody is asked for it again. */
export const isDone = (hire, { action }) => action === 'keys_lost' && hire.log.some(({ event, by }) => event === action && by === hire.buyer);

/** Does it, with the signature of the phone. */
export async function doStep(hire, { action, body: { text, requestId, what, estimatedTokens, review }, signature }) {
  const event = (name) => hire.add(hire.buyer, { event: name, text, signature: `dp1:${signature}` });
  if (action === 'complete') hire.status = 'completed';
  if (review) hire.review = { rating: review.rating, message: review.message ?? '', buyerVerusId: hire.buyer };
  if (action === 'more_yes') agree(hire, what, requestId);
  if (action === 'more') {
    const { what: which, amount, minutes } = (await sellerKit()).readMoreV1(text);
    hire.wants(which, hire.buyer, { amount, tokens: estimatedTokens ?? null, minutes, signed: { text, signature: `dp1:${signature}` }, signedYes: null });
  }
  if (action === 'dispute') {
    event('dispute_opened');
    hire.dispute = { id: 'd1', raised_by: hire.buyer, reason: null, action: 'pending', refund_percent: null, rework_cost: null, rework_accepted: null, resolved_at: null, deadline_owner: 'seller' };
    hire.status = 'disputed';
  }
  if (action === 'dispute_withdraw') {
    event('dispute_withdrawn');
    hire.status = 'resolved_rejected'; // and with that the hire is over
    hire.dispute = { ...hire.dispute, outcome: 'withdrawn' };
  }
  if (action === 'rework_accept') {
    event('rework_accepted');
    hire.dispute.rework_accepted = true;
    if (Number(hire.dispute.rework_cost) > 0) Object.assign(hire.wants('time', hire.seller.id, { amount: hire.dispute.rework_cost, kind: 'rework' }), { status: 'approved' });
    hire.status = 'rework';
  }
  if (action === 'keys_lost') event('keys_lost');
}

/** What is read and done with the session alone. `invoice`: Junction41's own word on what more time costs, which nobody has to believe. */
export function stepRoutes(hire, method, rest, query, { body, refusal, invoice = {} }) {
  const answer = (data) => ({ body: { data: structuredClone(data) } });
  if (method === 'GET' && rest === '/extensions') return answer(hire.extensions);
  if (method === 'GET' && rest === '/budget-requests') return answer(OPEN.includes(hire.status) ? hire.budgets.filter((r) => r.status === 'pending') : []);
  if (method === 'GET' && rest === '/extension-invoice') return answer({ minutes: minutesFor(Number(query.get('amount'))), ...invoice });
  if (method === 'GET' && rest === '/dispute') {
    if (!hire.dispute) return refusal(404, 'NO_DISPUTE');
    const { dispute } = hire;
    return { body: { dispute: structuredClone(dispute), deadline_at: dispute.deadline_at ?? null, deadline_owner: dispute.deadline_owner } };
  }
  if (method === 'POST' && rest === '/extensions') return answer({ id: hire.wants('time', hire.buyer, body).id });
  if (method === 'POST' && rest === '/dispute/rework-decline') {
    Object.assign(hire.dispute, { action: 'pending', refund_percent: null, rework_cost: null, deadline_owner: 'seller' });
    return { body: { status: 'ok' } };
  }
  const [, list, id, how] = rest.match(/^\/(extensions|budget-request)\/([\w-]+)\/(approve|reject|decline)$/) ?? [];
  if (method !== 'POST' || !list) return null;
  const what = list === 'extensions' ? 'time' : 'budget';
  const row = hire[LISTS[what]].find((r) => r.id === id);
  if (row?.status !== 'pending') return refusal(400, 'INVALID_STATE');
  if (how !== 'approve') row.status = how === 'reject' ? 'rejected' : 'declined';
  else if (row.signed) return refusal(409, 'STEP_NOT_SIGNED');
  else agree(hire, what, id);
  return answer({ id, status: row.status });
}
