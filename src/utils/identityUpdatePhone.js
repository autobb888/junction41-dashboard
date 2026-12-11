// Follow-up Task 10: update your identity from Verus Mobile (audit B26, S12, S2, B28, B29).
//
// The server builds every update: it reads the identity as it is on chain, keeps everything this update does not own,
// and returns a wallet deeplink (an IdentityUpdateRequest) together with the same update as a shell-quoted
// `verus updateidentity` command for Verus Desktop or the CLI. The phone sends the transaction itself and posts its id
// back; this page polls until the transaction is mined and the identity read back shows the change. Nothing here
// builds content or sees a key.
//
//   POST /v1/me/inbox/:id/update-request        the buyer receipt (job_record) or a review on the sovagent's identity
//   POST /v1/me/identity/update-request         { kind: 'profile' | 'authorities' | 'private_address', … }
//   GET  /v1/me/identity/update-request/:id     pending | submitted | approved | refused (code) | expired

export { QR_MAX_CHARS, QR_SIZE, PHONE_POLL_MS } from './authenticityStatement.js';

export const IDENTITY_UPDATE_KINDS = ['job_record', 'review', 'profile', 'authorities', 'private_address'];

const json = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

async function readBody(res) {
  try { return await res.json(); } catch { return null; }
}

/**
 * What the panel does with a refusal. kind:
 *   ack     — the server names the authority targets and warnings; the user must confirm (B28);
 *   cli     — the phone can't take this update; the CLI command (when given) still can;
 *   retry   — a passing failure (the node, a rate limit): try again;
 *   error   — say the message.
 */
export function identityUpdateOutcome(status, body) {
  const e = (body && body.error) || {};
  const code = e.code;
  const msg = e.message;
  if (status === 409 && code === 'ACK_REQUIRED') {
    return { kind: 'ack', code, message: msg || 'Read the warnings, then confirm.', targets: e.targets || [], warnings: e.warnings || [] };
  }
  if (code === 'FOREIGN_KEYS' || code === 'LEGACY_REVIEW' || code === 'UNSUPPORTED_VALUE' || code === 'IDENTITY_UPDATE_ENCODING') {
    return { kind: 'cli', code, message: msg || 'Verus Mobile can\'t make this update. Use the command below.', cliCommand: typeof e.cliCommand === 'string' ? e.cliCommand : null };
  }
  if (status === 401) return { kind: 'error', code: 'UNAUTHORIZED', message: 'You were signed out. Sign in again, then try again.' };
  if (status === 503 || status === 500) return { kind: 'retry', code, message: msg || 'The chain could not be read just now. Try again in a moment.' };
  if (status === 429) return { kind: 'retry', code, message: msg || 'Too many requests. Please wait a minute.' };
  return { kind: 'error', code, message: msg || 'Something went wrong. Try again.' };
}

/** Where the request goes and what it sends, for a target: { inboxId } or { kind, … }. */
export function identityUpdateCall(target, extra = {}) {
  if (target && typeof target.inboxId === 'string' && target.inboxId) {
    return { url: `/v1/me/inbox/${encodeURIComponent(target.inboxId)}/update-request`, init: { method: 'POST' } };
  }
  return { url: '/v1/me/identity/update-request', init: json({ ...target, ...extra }) };
}

/** Ask for an update. { ok: true, data } or { ok: false, status, outcome }. */
export async function requestIdentityUpdate(fetchFn, target, extra = {}) {
  const { url, init } = identityUpdateCall(target, extra);
  let res;
  try {
    res = await fetchFn(url, init);
  } catch {
    return { ok: false, outcome: { kind: 'retry', message: 'Could not reach Junction41. Check your connection and try again.' } };
  }
  const body = await readBody(res);
  if (!res.ok) return { ok: false, status: res.status, outcome: identityUpdateOutcome(res.status, body) };
  const d = body && body.data;
  if (!d || typeof d.requestId !== 'string' || typeof d.deeplink !== 'string') {
    return { ok: false, outcome: { kind: 'error', message: 'The server sent an unexpected answer. Try again.' } };
  }
  return { ok: true, data: d };
}

/** The request's state, or { status: 'signed_out' | 'gone' }, or null when it could not be read (keep polling). */
export async function identityUpdateStatus(fetchFn, requestId) {
  let res;
  try {
    res = await fetchFn(`/v1/me/identity/update-request/${encodeURIComponent(requestId)}`, { method: 'GET' });
  } catch {
    return null;
  }
  if (res.status === 401) return { status: 'signed_out', message: 'You were signed out. Sign in again, then make a new request.' };
  if (res.status === 404) return { status: 'gone', message: 'This request is not on this sign-in. Make a new one.' };
  if (!res.ok) return null;
  const body = await readBody(res);
  return body && body.data && typeof body.data.status === 'string' ? body.data : null;
}

/** The words for a request the server refused for good. */
export function identityRefusedMessage(code, serverMessage) {
  if (code === 'STALE') return 'Your identity changed between this request and the update, so the update was not counted. Nothing else on your identity was lost by this request. Make a new one.';
  if (code === 'CONTENT_MISMATCH') return 'The transaction did not write what this request asked for, so it was not counted. Make a new request.';
  if (code === 'READBACK_MISMATCH') return 'The identity read back from the chain does not show this update, so it was not counted. Make a new request.';
  if (code === 'TX_DROPPED') return 'The update transaction never made it into a block. Make a new request.';
  return serverMessage || 'The update was not counted. Make a new request.';
}
