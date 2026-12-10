// Follow-up Task 7: confirm a job complete with Verus Mobile, and leave the review in the same scan.
//
// POST /v1/jobs/complete-consent/challenge { jobId, review? } returns a wallet deeplink whose signable objects are the
// server's J41-COMPLETE message (the bytes the desktop "Confirm Complete" signs) and, when the buyer chose stars, the
// phone review's own review line. The phone signs both in one approval and posts to the backend; this page polls the
// status and, once the phone has signed, confirms. The confirm runs the desktop completion's acceptance and the phone
// review's acceptance on the server. Nothing here builds a message or sees a signature.

export { QR_MAX_CHARS, QR_SIZE, PHONE_POLL_MS } from './authenticityStatement.js';

const json = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

async function readBody(res) {
  try { return await res.json(); } catch { return null; }
}

/**
 * What the phone panel does with a refusal. kind:
 *   resign  — show a new phone code (the signature did not verify, or the code was used);
 *   expired — the code ran out;
 *   closed  — the job can no longer be confirmed here (completed, disputed, …): reload the job;
 *   rated   — the job already has a rating: confirm without stars;
 *   retry   — a passing failure: the same code can be confirmed again;
 *   error   — say the message.
 */
export function completePhoneOutcome(status, body) {
  const code = body && body.error && body.error.code;
  const msg = body && body.error && body.error.message;
  if (status === 401 && (code === 'INVALID_SIGNATURE' || code === 'TERMS_MISMATCH')) {
    return { kind: 'resign', message: 'The phone signature did not verify. Show a new phone code and approve it with the identity you are logged in with.' };
  }
  if (status === 400 && code === 'EXPIRED') return { kind: 'expired', message: 'This code expired. Show a new phone code and approve it again.' };
  if (status === 409 && (code === 'CHALLENGE_USED' || code === 'NOT_READY')) {
    return { kind: 'resign', message: 'This code can no longer be used. Show a new phone code.' };
  }
  if (status === 409 && (code === 'INVALID_STATUS' || code === 'STATE_CONFLICT')) {
    return { kind: 'closed', message: 'This job can no longer be confirmed: it was completed, disputed or changed in the meantime.' };
  }
  if (status === 409 && code === 'RATING_ALREADY_SET') {
    return { kind: 'rated', message: 'This job already has a rating. Clear the stars to confirm without a review.' };
  }
  if (status === 503 || status === 500) {
    return { kind: 'retry', message: 'The server could not check the signature just now. Try again in a moment.' };
  }
  if (status === 429) return { kind: 'error', message: msg || 'Too many requests. Please wait a minute.' };
  return { kind: 'error', message: msg || 'Something went wrong. Try again.' };
}

async function call(fetchFn, url, init) {
  let res;
  try {
    res = await fetchFn(url, init);
  } catch {
    return { ok: false, outcome: { kind: 'retry', message: 'Could not reach Junction41. Check your connection and try again.' } };
  }
  const body = await readBody(res);
  if (!res.ok) return { ok: false, status: res.status, outcome: completePhoneOutcome(res.status, body) };
  return { ok: true, status: res.status, data: body && body.data };
}

/**
 * The body the challenge takes: stars only when chosen (no rating is ever chosen for the buyer). On a shielded hire the
 * "prose public" choice goes too, as the review window sends it (fix round 1, m-7); elsewhere it means nothing.
 */
export function completeChallengeBody(jobId, { rating, message, prosePublic, shielded } = {}) {
  if (!(Number.isInteger(rating) && rating >= 1 && rating <= 5)) return { jobId };
  const note = typeof message === 'string' ? message.trim() : '';
  const review = note ? { rating, message: note } : { rating };
  if (shielded) review.prosePublic = prosePublic !== false;
  return { jobId, review };
}

/** Ask for a phone code. { ok: true, data: { challengeId, deeplink, completionMessage, reviewMessage, … } } or { ok: false, outcome }. */
export async function requestCompletePhoneCode(fetchFn, jobId, review) {
  const r = await call(fetchFn, '/v1/jobs/complete-consent/challenge', json(completeChallengeBody(jobId, review)));
  if (!r.ok) return r;
  const d = r.data;
  if (!d || typeof d.challengeId !== 'string' || typeof d.deeplink !== 'string') {
    return { ok: false, outcome: { kind: 'error', message: 'The server sent an unexpected answer. Try again.' } };
  }
  return { ok: true, data: d };
}

const SIGNED_OUT = 'You were signed out. Sign in again, then show a new phone code.';

/**
 * pending | awaiting_confirm | confirming | completed | refused | expired, or null when it could not be read. Fix round
 * 1 (m-1): signed_out (401) and gone (404, a code from another sign-in or one long since cleared) end the polling.
 */
export async function completePhoneStatus(fetchFn, challengeId) {
  const r = await call(fetchFn, `/v1/jobs/complete-consent/status/${encodeURIComponent(challengeId)}`, { method: 'GET' });
  if (!r.ok && r.status === 401) return { status: 'signed_out', message: SIGNED_OUT };
  if (!r.ok && r.status === 404) return { status: 'gone', message: 'This phone code is not on this sign-in. Show a new phone code.' };
  return r.ok && r.data && typeof r.data.status === 'string' ? r.data : null;
}

/** The words for a request the server refused for good (status "refused" with its code). */
export function completeRefusedMessage(code) {
  if (code === 'INVALID_STATUS' || code === 'STATE_CONFLICT') {
    return 'This job can no longer be confirmed: it was completed, disputed or changed in the meantime.';
  }
  if (code === 'STALLED') return 'That confirm stopped before it finished, and nothing was completed. Show a new phone code and approve it again.';
  return 'That signed confirmation was not accepted. Show a new phone code and approve it again.';
}

/** Confirm what the phone signed. { ok: true, data: { job, review, updated } } or { ok: false, outcome }. */
export async function confirmCompletePhone(fetchFn, challengeId) {
  return call(fetchFn, `/v1/jobs/complete-consent/confirm/${encodeURIComponent(challengeId)}`, { method: 'POST' });
}

/** The words for the review half of a finished confirm. */
export function reviewOutcomeText(review) {
  if (!review) return null;
  if (review.state === 'recorded') return 'Your review was saved.';
  if (review.state === 'refused') return `The job is complete, but your review was not saved: ${review.message || review.code || 'it was refused'}.`;
  if (review.state === 'expired') return 'The job is complete. The review was not saved in time: leave it from the review window.';
  return 'The job is complete. The review could not be saved just now.';
}
