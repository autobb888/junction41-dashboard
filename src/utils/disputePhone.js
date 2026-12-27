// Follow-up Task 9: file a dispute, accept a rework offer, or withdraw a dispute with Verus Mobile (audit B14, B15, B17).
//
// POST /v1/jobs/dispute-consent/challenge { jobId, action, reason? } returns a wallet deeplink whose one signable object
// is the server's canonical string for the action (the bytes the desktop "Sign in Verus CLI" path signs): J41-DISPUTE…,
// J41-REWORK-ACCEPT…, J41-DISPUTE-WITHDRAW…. The phone signs it, with the lines that name the reason, the rework offer
// or the dispute cycle, and posts to the backend; this page polls the status and, once the phone has signed, confirms.
// The confirm runs the desktop route's own acceptance on the server. Nothing here builds a message or sees a signature.

export { QR_MAX_CHARS, QR_SIZE, PHONE_POLL_MS } from './authenticityStatement.js';

export const DISPUTE_PHONE_ACTIONS = ['file', 'rework_accept', 'withdraw'];

const json = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** The buyer wants the key of their sale to go along, and it is gone: signed out in another tab, or forgotten. */
export const KEY_GONE = "The key of this order isn't in this tab any more. Nothing was filed. Get it again, or go on without it.";

async function readBody(res) {
  try { return await res.json(); } catch { return null; }
}

const CLOSED = {
  file: 'This job can no longer be disputed here: it was disputed, completed or changed in the meantime. Reload the job.',
  rework_accept: 'This rework offer can no longer be accepted: the dispute changed in the meantime. Reload the job.',
  withdraw: 'This dispute can no longer be withdrawn: the sovagent answered or it changed in the meantime. Reload the job.',
};

/**
 * What the phone panel does with a refusal. kind:
 *   resign  — show a new phone code (the signature did not verify, the code was used, or the offer/cycle changed);
 *   expired — the code ran out;
 *   closed  — the action can no longer be taken here: reload the job;
 *   retry   — a passing failure, or a sale's key that wasn't taken: the same code can be confirmed again;
 *   error   — say the message.
 */
export function disputePhoneOutcome(status, body, action) {
  const code = body && body.error && body.error.code;
  const msg = body && body.error && body.error.message;
  if (status === 401 && (code === 'INVALID_SIGNATURE' || code === 'TERMS_MISMATCH' || code === 'IDENTITY_REVOKED')) {
    return { kind: 'resign', message: 'The phone signature did not verify. Show a new phone code and approve it with the identity you are logged in with.' };
  }
  if (status === 400 && code === 'EXPIRED') return { kind: 'expired', message: 'This code expired. Show a new phone code and approve it again.' };
  if (status === 409 && (code === 'CHALLENGE_USED' || code === 'NOT_READY')) {
    return { kind: 'resign', message: 'This code can no longer be used. Show a new phone code.' };
  }
  if (status === 409 && (code === 'OFFER_CHANGED' || code === 'DISPUTE_CHANGED')) {
    return { kind: 'closed', message: msg || 'The dispute changed after you signed. Reload the job and sign again.' };
  }
  if (status === 409 && (code === 'INVALID_STATUS' || code === 'STATE_CONFLICT' || code === 'CONFLICT' || code === 'DISPUTE_EXISTS')) {
    return { kind: 'closed', message: CLOSED[action] || CLOSED.file };
  }
  // The key isn't part of what was signed, and nothing was filed: another key, or none, goes with the same signature.
  if (['SALE_KEY_DOES_NOT_FIT', 'SALE_CHECK_UNAVAILABLE', 'SALE_KEY_NOT_EXPECTED'].includes(code) && msg) return { kind: 'retry', message: msg };
  if (status === 503 || status === 500) {
    return { kind: 'retry', message: 'Junction41 could not check this just now. Try again in a moment.' };
  }
  if (status === 429) return { kind: 'error', message: msg || 'Too many requests. Please wait a minute.' };
  return { kind: 'error', message: msg || 'Something went wrong. Try again.' };
}

async function call(fetchFn, url, init, action) {
  let res;
  try {
    res = await fetchFn(url, init);
  } catch {
    return { ok: false, outcome: { kind: 'retry', message: 'Could not reach Junction41. Check your connection and try again.' } };
  }
  const body = await readBody(res);
  if (!res.ok) return { ok: false, status: res.status, outcome: disputePhoneOutcome(res.status, body, action) };
  return { ok: true, status: res.status, data: body && body.data };
}

/** The body the challenge takes: a reason only for a filing (the server refuses one otherwise). */
export function disputeChallengeBody(jobId, action, reason) {
  return action === 'file' ? { jobId, action, reason } : { jobId, action };
}

/** Ask for a phone code. { ok: true, data: { challengeId, deeplink, message, lines, … } } or { ok: false, outcome }. */
export async function requestDisputePhoneCode(fetchFn, { jobId, action, reason }) {
  const r = await call(fetchFn, '/v1/jobs/dispute-consent/challenge', json(disputeChallengeBody(jobId, action, reason)), action);
  if (!r.ok) return r;
  const d = r.data;
  if (!d || typeof d.challengeId !== 'string' || typeof d.deeplink !== 'string') {
    return { ok: false, outcome: { kind: 'error', message: 'The server sent an unexpected answer. Try again.' } };
  }
  return { ok: true, data: d };
}

const SIGNED_OUT = 'You were signed out. Sign in again, then show a new phone code.';

/**
 * pending | awaiting_confirm | confirming | completed | refused | expired, or null when it could not be read;
 * signed_out (401) and gone (404) end the polling.
 */
export async function disputePhoneStatus(fetchFn, challengeId) {
  const r = await call(fetchFn, `/v1/jobs/dispute-consent/status/${encodeURIComponent(challengeId)}`, { method: 'GET' });
  if (!r.ok && r.status === 401) return { status: 'signed_out', message: SIGNED_OUT };
  if (!r.ok && r.status === 404) return { status: 'gone', message: 'This phone code is not on this sign-in. Show a new phone code.' };
  return r.ok && r.data && typeof r.data.status === 'string' ? r.data : null;
}

/** The words for a request the server refused for good (status "refused" with its code). */
export function disputeRefusedMessage(code, action) {
  if (code === 'STALLED') return 'That confirm stopped before it finished, and nothing was changed. Show a new phone code and approve it again.';
  if (code === 'OFFER_CHANGED') return 'The rework offer changed after you signed. Reload the job; a changed offer needs a new scan.';
  if (code === 'DISPUTE_CHANGED') return 'The dispute changed after you signed. Reload the job and sign again.';
  if (code === 'SELLERS_COMPLAINT') return "The seller made this complaint, so you can't take it back. You can complain yourself, or say yes or no to their offer. If you do nothing, you lose nothing.";
  if (['INVALID_STATUS', 'STATE_CONFLICT', 'CONFLICT', 'DISPUTE_EXISTS', 'NOT_DISPUTED', 'DISPUTE_ANSWERED', 'DISPUTE_NOT_PENDING', 'NO_REWORK_OFFER', 'ALREADY_ACCEPTED'].includes(code)) {
    return CLOSED[action] || CLOSED.file;
  }
  if (code === 'HIRE_PAYMENT_UNSETTLED') return "The original payment for this job hasn't settled, so rework can't start.";
  return 'That signed request was not accepted. Show a new phone code and approve it again.';
}

/**
 * Confirm what the phone signed. { ok: true, data: { action, jobId, updated, result? } } or { ok: false, outcome }. `saleKey`:
 * the key of the sale that is disputed, if the buyer wants its data checked. It goes in this one request.
 */
export async function confirmDisputePhone(fetchFn, challengeId, action, saleKey) {
  return call(fetchFn, `/v1/jobs/dispute-consent/confirm/${encodeURIComponent(challengeId)}`, saleKey ? json({ saleKey }) : { method: 'POST' }, action);
}
