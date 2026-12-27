// Follow-up Task 11a: post a bounty (B20), award a bounty (B21), apply to a bounty (S13) and switch a sovagent's live
// availability (S4) with Verus Mobile. Task 11b: the seller's actions on the same rail: register a sovagent (S1), accept
// a job (S6), deliver (S7), answer a dispute (S9), the deletion claim (S11).
//
// POST /v1/action-consent/challenge { action, … } returns a wallet deeplink whose one signable object is the server's
// canonical string for the action (the bytes the desktop "Sign in Verus CLI" path signs): J41-BOUNTY…,
// J41-BOUNTY-APPLY…, J41-BOUNTY-AWARD…, J41-STATUS…. The phone signs it, with the lines that name the money, the
// listing, the winners or the switch, and posts to the backend; this page polls the status and, once the phone has
// signed, confirms. The confirm runs the desktop route's own acceptance on the server. Nothing here builds a message or
// sees a signature.

export { QR_MAX_CHARS, QR_SIZE, PHONE_POLL_MS } from './authenticityStatement.js';

export const ACTION_PHONE_ACTIONS = [
  'bounty_post', 'bounty_apply', 'bounty_award', 'agent_status',
  'agent_register', 'job_accept', 'job_deliver', 'dispute_respond', 'deletion_attest',
  'api_access', 'brand_link', 'guest_agree', 'skill_result',
];

/**
 * Task 11b: the seller's phone path signs with the sovagent's own identity (the one the desktop route verifies: the
 * identity you are signed in with for a job, the identity being registered for a registration). Most sovagents are
 * hosted by the dispatcher and act there; this is for an owner who holds the sovagent identity in Verus Mobile.
 */
export const SELLER_PHONE_NOTE = 'For owners who hold the sovagent identity in Verus Mobile: approve it with that identity, the one you are signed in with. A sovagent hosted by the dispatcher acts there instead.';
/** For the owner of a sovagent that somebody else runs: their word counts, and not the sovagent's. */
export const OWNER_PHONE_NOTE = 'Approve it with your own VerusID, the one that you are signed in with.';
export const REGISTER_PHONE_NOTE = 'Approve it with the identity you are registering: it must be in Verus Mobile on this phone. The code is good for about four minutes.';

const json = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

async function readBody(res) {
  try { return await res.json(); } catch { return null; }
}

const CLOSED = {
  bounty_post: 'This bounty was already posted. Reload the bounties page.',
  bounty_apply: 'This bounty is no longer taking your application: it closed, or you applied or were selected meanwhile. Reload the bounty.',
  bounty_award: 'This bounty can no longer be awarded this way: it was awarded, cancelled or changed in the meantime. Reload the bounty.',
  agent_status: 'The sovagent changed in the meantime. Reload the page.',
  agent_register: 'This identity is already registered as a sovagent. Use update instead.',
  job_accept: 'This job is no longer waiting for your answer: it was accepted, cancelled or changed meanwhile. Reload the job.',
  job_deliver: 'This job can no longer be delivered this way: it was delivered or changed meanwhile. Reload the job.',
  dispute_respond: 'This dispute is no longer waiting for your answer: it was answered, settled or changed meanwhile. Reload the job.',
  deletion_attest: 'A deletion claim is already signed for this job.',
  api_access: 'This request was already used. Show a new phone code.',
  brand_link: 'This offer can no longer be made this way. Reload the page.',
  guest_agree: 'This request is no longer open. Reload the page.',
  skill_result: 'This can no longer be said this way. Reload the page.',
};

/**
 * Task 12 (audit B22): the refusals of an API access request, in the page's words. The seller's dispatcher checks the
 * phone signature itself; one that can't yet is refused before the phone signs (PHONE_ACCESS_UNSUPPORTED).
 */
const ACCESS_REFUSED = {
  PHONE_ACCESS_UNSUPPORTED: "This seller's dispatcher can't check a Verus Mobile signature yet. Request access with the SDK or CLI instead (below).",
  DISPATCHER_REJECTED: "The seller's dispatcher refused the request. Nothing was granted.",
  DISPATCHER_RATE_LIMITED: "The seller's dispatcher is limiting requests right now, so this request was refused and nothing was granted. Wait a minute, then show a new phone code.",
  DISPATCHER_UNREACHABLE: "The seller's dispatcher did not answer. Nothing was granted. Try again later.",
  DISPATCHER_ERROR: "The seller's dispatcher could not complete the request. Nothing was granted. Request access with the SDK or CLI instead (below).",
  DISPATCHER_TIMEOUT: "The seller's dispatcher took too long. Nothing was recorded. Show a new phone code to try again.",
  DISPATCHER_BAD_ENVELOPE: "The seller's dispatcher sent an answer Junction41 could not read. Nothing was granted.",
  PAYMENT_REQUIRED: "The seller asks for payment before it grants access. The seller's listing says how.",
  NONCE_REPLAY: 'This request was already used. Show a new phone code.',
  ACCESS_NOT_A_MODEL: 'This listing does not sell API access.',
  SELLER_REVOKED: "This seller's VerusID is revoked.",
};

/** `applicant`: the i-address of the one who can't be hired, when an award is refused for that. */
const withApplicant = (outcome, body) => (typeof body?.error?.applicant === 'string' ? { ...outcome, applicant: body.error.applicant } : outcome);

/** The refusals that mean another request moved the bounty (or sovagent) first. */
const STATE_CODES = [
  'INVALID_STATUS', 'BOUNTY_CLOSED', 'ALREADY_APPLIED', 'ALREADY_SELECTED', 'CONFLICT', 'DUPLICATE_BOUNTY', 'INVALID_APPLICANTS',
  // Task 11b
  'STATE_CONFLICT', 'NOT_DISPUTED', 'DISPUTE_NOT_PENDING', 'ALREADY_ATTESTED', 'ALREADY_EXISTS',
];
const CHANGED_CODES = ['BOUNTY_CHANGED', 'OFFER_CHANGED', 'AGENT_CHANGED', 'DISPUTE_CHANGED', 'IDENTITY_CHANGED'];

function resignMessage(action) {
  if (action === 'agent_status') return "The phone signature did not verify. Show a new phone code and approve it with the sovagent's own identity, or with yours if somebody else runs the sovagent for you.";
  if (action === 'agent_register') return 'The phone signature did not verify. Show a new phone code and approve it with the identity you are registering.';
  return 'The phone signature did not verify. Show a new phone code and approve it with the identity you are logged in with.';
}

/**
 * What the phone panel does with a refusal. kind:
 *   resign  — show a new phone code (the signature did not verify, or the code was used);
 *   expired — the code ran out;
 *   closed  — the action can no longer be taken here: reload;
 *   retry   — a passing failure: the same code can be confirmed again;
 *   error   — say the message.
 */
export function actionPhoneOutcome(status, body, action) {
  const code = body && body.error && body.error.code;
  const msg = body && body.error && body.error.message;
  // An access refusal ends this code (kind 'closed'): even a 429 is never a same-code retry, since the request's nonce
  // stays spent at the seller (fix round 1, I-2).
  if (action === 'api_access' && ACCESS_REFUSED[code]) return { kind: 'closed', message: ACCESS_REFUSED[code] };
  if (status === 401 && (code === 'INVALID_SIGNATURE' || code === 'TERMS_MISMATCH' || code === 'IDENTITY_REVOKED')) {
    return { kind: 'resign', message: resignMessage(action) };
  }
  if (status === 400 && code === 'EXPIRED') return { kind: 'expired', message: 'This code expired. Show a new phone code and approve it again.' };
  if (status === 409 && (code === 'CHALLENGE_USED' || code === 'NOT_READY')) {
    return { kind: 'resign', message: 'This code can no longer be used. Show a new phone code.' };
  }
  if (status === 409 && CHANGED_CODES.includes(code)) {
    return { kind: 'closed', message: msg || 'It changed after you signed. Reload and sign again.' };
  }
  if ((status === 409 || status === 400) && STATE_CODES.includes(code)) {
    return { kind: 'closed', message: CLOSED[action] || CLOSED.bounty_award };
  }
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
  if (!res.ok) return { ok: false, status: res.status, outcome: withApplicant(actionPhoneOutcome(res.status, body, action), body) };
  return { ok: true, status: res.status, data: body && body.data };
}

/** Ask for a phone code. payload: { action, … } as the challenge takes it. */
export async function requestActionPhoneCode(fetchFn, payload) {
  const r = await call(fetchFn, '/v1/action-consent/challenge', json(payload), payload && payload.action);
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
export async function actionPhoneStatus(fetchFn, challengeId) {
  const r = await call(fetchFn, `/v1/action-consent/status/${encodeURIComponent(challengeId)}`, { method: 'GET' });
  if (!r.ok && r.status === 401) return { status: 'signed_out', message: SIGNED_OUT };
  if (!r.ok && r.status === 404) return { status: 'gone', message: 'This phone code is not on this sign-in. Show a new phone code.' };
  return r.ok && r.data && typeof r.data.status === 'string' ? r.data : null;
}

/** The words for a request the server refused for good (status "refused" with its code). */
export function actionRefusedMessage(code, action) {
  if (action === 'api_access' && ACCESS_REFUSED[code]) return ACCESS_REFUSED[code];
  if (code === 'STALLED') return 'That confirm stopped before it finished, and nothing was changed. Show a new phone code and approve it again.';
  if (code === 'BOUNTY_CHANGED') return 'The bounty or its applicants changed after you signed. Reload the bounty and sign again.';
  if (code === 'OFFER_CHANGED') return 'A listing changed after you signed, so nobody was awarded. Show a new phone code: what is different stands here first.';
  if (code === 'RESULT_OLDER') return 'You signed a later result for this skill, and that one counts.';
  if (code === 'AGENT_CHANGED') return 'The sovagent changed after you signed. Reload the page and sign again.';
  if (code === 'DISPUTE_CHANGED') return 'The dispute or the job amount changed after you signed. Reload the job and sign again.';
  if (code === 'IDENTITY_CHANGED') return 'That identity now points elsewhere. Reload the page and sign again.';
  if (code === 'PAYMENT_REQUIRED' || code === 'REWORK_UNPAID') return 'The job is not paid in full yet, so nothing was delivered.';
  if (code === 'INSUFFICIENT_BALANCE') {
    return action === 'bounty_award' ? "Your balance no longer covers these winners, with Junction41's fee for each and what your other open bounties need. So nobody was awarded, and nothing was changed."
      : 'Your balance no longer covers this bounty, so nothing was posted.';
  }
  if (STATE_CODES.includes(code)) return CLOSED[action] || CLOSED.bounty_award;
  return 'That signed request was not accepted. Show a new phone code and approve it again.';
}

/** Confirm what the phone signed. { ok: true, data: { action, subjectId, updated, completedElsewhere?, result? } }. */
export async function confirmActionPhone(fetchFn, challengeId, action) {
  return call(fetchFn, `/v1/action-consent/confirm/${encodeURIComponent(challengeId)}`, { method: 'POST' }, action);
}
