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

/**
 * Inside the double-quoted signmessage command a shell still expands $ and `, eats \ and (in bash) ! history, so the
 * signed bytes would differ from the message and the signature would not verify. Fixing the escaping app-wide is
 * out of scope (Task 9 fix round 1, I-2): warn instead.
 */
const SHELL_SPECIALS = /[$`\\!]/;
export function hasShellSpecials(message) {
  return typeof message === 'string' && SHELL_SPECIALS.test(message);
}
export const SHELL_WARNING = 'This statement contains $, `, \\ or !, which a shell can change inside the command below, and then the signature will not verify. Use "Copy message" and sign it in your wallet\'s sign-message dialog instead.';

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

/** The signmessage command for the server's message, escaped like every other signmessage builder in the app. */
export function signCommand(idName, message) {
  return `signmessage "${idName}" "${String(message).replace(/"/g, '\\"')}"`;
}

/** What the form does with a refusal. kind: resign | refetch | closed | exists | invalid | unavailable | error. */
export function statementOutcome(status, body) {
  const code = body && body.error && body.error.code;
  const serverMessage = body && body.error && typeof body.error.message === 'string' ? body.error.message : null;
  if (status === 401 && code === 'INVALID_SIGNATURE') {
    return { kind: 'resign', message: 'The signature did not verify. Sign the message above with the same VerusID you are logged in with, then paste the new signature. If you signed with the command and the statement contains $, `, \\ or !, the shell changed it: use "Copy message" and your wallet\'s sign-message dialog instead.' };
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
