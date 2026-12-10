// Adding a signed statement to your own authenticity warning or flag (Task 9, ruling D3).
//
// The server builds the exact message to sign (POST /v1/me/authenticity/statements/message), from your session
// identity, the target, its evidence digest, your text as the server normalizes it, and the server's timestamp. The
// dashboard shows that message, the person signs it with their VerusID (the same signmessage path the other signed
// actions use), and the dashboard posts { target, text, timestamp, signature } with the server's text and timestamp.
// The POST rebuilds the message on the server and verifies the signature there. Nothing here builds a message.
//
// A 401 INVALID_SIGNATURE rejects the signature, not the session: apiFetch keeps the person logged in for it
// (sessionExpiry.js), and the form asks them to sign again.

import { signMessageCommand } from './shellQuote.js';

/** The server accepts a statement timestamp up to 10 minutes old (statement-message.ts isStatementTimestampFresh). */
export const SIGNING_WINDOW_SECONDS = 600;
/** Fetch a fresh message a minute before the window closes, so a slow paste doesn't fail at the server. */
const REFRESH_MARGIN_SECONDS = 60;

const json = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** A monotonic clock in ms (performance.now where there is one). */
const monoNow = () => (typeof globalThis.performance?.now === 'function' ? globalThis.performance.now() : Date.now());

/**
 * True when the prepared message is too old to submit (or missing): fetch it again. Timed from when the message
 * arrived here (prepared.receivedAt, the same clock as nowMono), never this browser's clock against the server's
 * timestamp: a clock running fast would make every fresh message look expired. A real expiry still comes back from
 * the server as 400 INVALID_TIMESTAMP, which fetches a fresh message.
 */
export function isPreparedExpired(prepared, nowMono = monoNow()) {
  if (!prepared || !Number.isFinite(prepared.receivedAt)) return true;
  return nowMono - prepared.receivedAt >= (SIGNING_WINDOW_SECONDS - REFRESH_MARGIN_SECONDS) * 1000;
}

/** A pasted signature, or the signature field of pasted signmessage JSON output. */
export function cleanSignature(raw) {
  const v = String(raw ?? '').trim();
  if (v.startsWith('{')) {
    try {
      const p = JSON.parse(v);
      if (p && typeof p.signature === 'string') return p.signature.trim();
    } catch { /* not JSON */ }
  }
  return v;
}

/** The signmessage command for the server's message, quoted like every signmessage command in the app (utils/shellQuote). */
export function signCommand(idName, message) {
  return signMessageCommand(idName, message);
}

/** What the form does with a refusal. kind: resign | refetch | closed | exists | invalid | unavailable | error. */
export function statementOutcome(status, body) {
  const code = body && body.error && body.error.code;
  const serverMessage = body && body.error && typeof body.error.message === 'string' ? body.error.message : null;
  if (status === 401 && code === 'INVALID_SIGNATURE') {
    return { kind: 'resign', message: 'The signature did not verify. Sign the message above with the same VerusID you are logged in with, then paste the new signature. If you used the Verus Desktop GUI console, or a shell other than bash or zsh (for example on Windows), use "Copy message" and your wallet\'s sign-message dialog instead.' };
  }
  if (status === 409 && code === 'TARGET_CLOSED') return { kind: 'closed', message: 'This warning or flag has closed, so a statement can no longer be added.' };
  if (status === 404) return { kind: 'closed', message: 'This warning or flag is no longer open on your account.' };
  if (status === 409 && code === 'STATEMENT_EXISTS') return { kind: 'exists', message: 'A statement has already been added here. Statements cannot be edited.' };
  if ((status === 409 && code === 'EVIDENCE_CHANGED') || (status === 400 && code === 'INVALID_TIMESTAMP')) {
    return { kind: 'refetch', message: 'The message to sign has changed or expired. Get a fresh message and sign it again.' };
  }
  if (status === 400) return { kind: 'invalid', message: serverMessage || 'The statement was refused. Check the text and try again.' };
  if (status === 503) return { kind: 'unavailable', message: 'The signature check is temporarily unavailable. Try again in a moment.' };
  return { kind: 'error', message: serverMessage || 'Something went wrong. Try again.' };
}

async function readBody(res) {
  try { return await res.json(); } catch { return null; }
}

/** Ask the server for the exact message to sign. { ok: true, prepared } or { ok: false, outcome }. */
export async function requestStatementMessage(fetchFn, { target, text }, clock = monoNow) {
  let res;
  try {
    res = await fetchFn('/v1/me/authenticity/statements/message', json({ target, text }));
  } catch {
    return { ok: false, outcome: { kind: 'error', message: 'Could not reach Junction41. Check your connection and try again.' } };
  }
  const body = await readBody(res);
  if (!res.ok) return { ok: false, outcome: statementOutcome(res.status, body) };
  const d = body && body.data;
  if (!d || typeof d.message !== 'string' || !Number.isSafeInteger(d.timestamp) || typeof d.text !== 'string') {
    return { ok: false, outcome: { kind: 'error', message: 'The server sent an unexpected answer. Try again.' } };
  }
  return { ok: true, prepared: { ...d, receivedAt: clock() } };
}

/** The statement POST body: the server's text and timestamp, and the signature. Never a message. */
export function statementSubmitBody(target, prepared, signature) {
  return { target, text: prepared.text, timestamp: prepared.timestamp, signature: cleanSignature(signature) };
}

/** Post the signed statement. { ok: true, data } or { ok: false, outcome }. */
export async function submitStatement(fetchFn, target, prepared, signature) {
  let res;
  try {
    res = await fetchFn('/v1/me/authenticity/statements', json(statementSubmitBody(target, prepared, signature)));
  } catch {
    return { ok: false, outcome: { kind: 'error', message: 'Could not reach Junction41. Check your connection and try again.' } };
  }
  const body = await readBody(res);
  if (!res.ok) return { ok: false, outcome: statementOutcome(res.status, body) };
  return { ok: true, data: body && body.data };
}

// ── Follow-up Task 5: the same statement, signed with Verus Mobile ─────────────────────────────────────────────────
//
// POST /v1/me/authenticity/statements/consent/challenge { target, text } returns a wallet deeplink whose one signable
// object is the server's statement message (the bytes the desktop path signs). The phone signs it and posts to the
// backend; this page polls the status and, once the phone has signed, confirms. The confirm runs the desktop POST's
// acceptance on the server. Nothing here builds a message or sees a signature.

/** react-qr-code (level L, byte mode) holds about 2,950 characters; past this the page shows only the deeplink button. */
export const QR_MAX_CHARS = 2900;
/** How often the page asks whether the phone has signed (coming back to the tab asks at once). */
export const PHONE_POLL_MS = 2500;

/** What the phone form does with a refusal: the desktop mapping, with the phone's own words where they differ. */
export function phoneOutcome(status, body) {
  const code = body && body.error && body.error.code;
  if (status === 401 && (code === 'INVALID_SIGNATURE' || code === 'TERMS_MISMATCH')) {
    return { kind: 'resign', message: 'The phone signature did not verify. Show a new phone code and approve it with the identity you are logged in with.' };
  }
  if (status === 400 && code === 'EXPIRED') return { kind: 'expired', message: 'This code expired. Show a new phone code and approve it again.' };
  if (status === 409 && (code === 'CHALLENGE_USED' || code === 'NOT_READY')) {
    return { kind: 'resign', message: 'This code can no longer be used. Show a new phone code.' };
  }
  if (status === 429) return { kind: 'error', message: (body && body.error && body.error.message) || 'Too many requests. Please wait a minute.' };
  return statementOutcome(status, body);
}

async function call(fetchFn, url, init) {
  let res;
  try {
    res = await fetchFn(url, init);
  } catch {
    return { ok: false, outcome: { kind: 'error', message: 'Could not reach Junction41. Check your connection and try again.' } };
  }
  const body = await readBody(res);
  if (!res.ok) return { ok: false, status: res.status, outcome: phoneOutcome(res.status, body) };
  return { ok: true, status: res.status, data: body && body.data };
}

/** Ask for a phone code for this statement. { ok: true, data: { challengeId, deeplink, message, … } } or { ok: false, outcome }. */
export async function requestStatementPhoneCode(fetchFn, { target, text }) {
  const r = await call(fetchFn, '/v1/me/authenticity/statements/consent/challenge', json({ target, text }));
  if (!r.ok) return r;
  const d = r.data;
  if (!d || typeof d.challengeId !== 'string' || typeof d.deeplink !== 'string') {
    return { ok: false, outcome: { kind: 'error', message: 'The server sent an unexpected answer. Try again.' } };
  }
  return { ok: true, data: d };
}

/** pending | awaiting_confirm | confirming | completed | refused | expired, or null when it could not be read. */
export async function statementPhoneStatus(fetchFn, challengeId) {
  const r = await call(fetchFn, `/v1/me/authenticity/statements/consent/status/${encodeURIComponent(challengeId)}`, { method: 'GET' });
  return r.ok && r.data && typeof r.data.status === 'string' ? r.data : null;
}

/** Save the statement the phone signed. { ok: true, data } or { ok: false, outcome }. */
export async function confirmStatementPhone(fetchFn, challengeId) {
  return call(fetchFn, `/v1/me/authenticity/statements/consent/confirm/${encodeURIComponent(challengeId)}`, { method: 'POST' });
}
