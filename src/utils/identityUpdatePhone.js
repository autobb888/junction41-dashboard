// Follow-up Task 10: update your identity from Verus Mobile (audit B26, S12, S2, B28, B29).
//
// The server builds every update: it reads the identity as it is on chain (as bytes), keeps everything this update
// does not own, and returns a wallet deeplink (an IdentityUpdateRequest) together with the same full update as a
// shell-quoted `verus updateidentity` command for a terminal. The phone sends the transaction itself and posts its id
// back. The server counts it once it is mined and the WHOLE identity is exactly what the request planned (fix round 1,
// I-2); a worker does this even when no page is open (I-4). Nothing here builds content or sees a key.
//
//   POST /v1/me/inbox/:id/update-request              the buyer receipt (job_record) or a review on the sovagent's identity
//   POST /v1/me/identity/update-request               { kind: 'profile' | 'authorities' | 'private_address' | 'brand_link' | …, … }
//   GET  /v1/me/identity/update-request/:id           pending | submitted | approved | refused (code, differences, stale) | expired
//   POST /v1/me/identity/update-request/:id/restore   after a STALE refusal: a request that puts back what it reverted

export { QR_MAX_CHARS, QR_SIZE, PHONE_POLL_MS } from './authenticityStatement.js';

export const IDENTITY_UPDATE_KINDS = ['job_record', 'review', 'profile', 'authorities', 'private_address', 'restore', 'account_page', 'account_sovguard', 'brand_link', 'brand_leave', 'brand_ended', 'brand_checked'];

/** The command is quoted for a shell (bash/zsh); Verus Desktop's console does not read shell quoting. */
export const CLI_LABEL = 'Or run this in a terminal with the Verus command-line tool (verus). It is quoted for a shell, so don\'t paste it into the Verus Desktop console.';

/**
 * For an update that takes the identity off Junction41's old key names (`movesKeys` in the answer). The phone always writes
 * the new names; the command keeps those the identity has.
 */
export const MOVES_KEYS = 'This update also moves your identity from Junction41\'s old key names to the new ones. Nothing else on it changes. If you run a dispatcher for this identity, update it to 2.41.0 or later first: an older one takes no new hires until you do. Any other program with Junction41\'s SDK needs SDK 2.20.0 or later. The command below makes the same update and keeps the old names.';

const json = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

async function readBody(res) {
  try { return await res.json(); } catch { return null; }
}

/**
 * What the panel does with a refusal. kind:
 *   ack     — the server names the authority targets and warnings; the user must confirm (B28). confirmName: one
 *             identity would hold both roles (TAKEOVER) and the user must type its name;
 *   cli     — the phone can't take this update; the CLI command (when given) still can;
 *   retry   — a passing failure (the node, a rate limit): try again;
 *   error   — say the message.
 */
export function identityUpdateOutcome(status, body) {
  const e = (body && body.error) || {};
  const code = e.code;
  const msg = e.message;
  if (status === 409 && (code === 'ACK_REQUIRED' || code === 'CONFIRM_NAME_REQUIRED')) {
    return {
      kind: 'ack', code, message: msg || 'Read the warnings, then confirm.', targets: e.targets || [], warnings: e.warnings || [],
      confirmName: typeof e.confirmName === 'string' ? e.confirmName : null,
    };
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
  return send(fetchFn, url, init);
}

/** After a STALE refusal: ask for a request that puts back what the stale update reverted. Same answer as above. */
export async function requestIdentityRestore(fetchFn, requestId) {
  return send(fetchFn, `/v1/me/identity/update-request/${encodeURIComponent(requestId)}/restore`, { method: 'POST' });
}

async function send(fetchFn, url, init) {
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

/**
 * The words for a request the server refused for good. Never says nothing was lost unless the server's full compare
 * proved it (stale.nothingElseChanged).
 */
export function identityRefusedMessage(code, serverMessage, stale = null) {
  if (code === 'STALE') {
    const base = 'Your identity changed after this code was drawn, and the phone built the update on the newer identity, so it was not counted. The update may have reverted changes made since the code was drawn.';
    if (stale && stale.nothingElseChanged) return `${base} Junction41 compared the whole identity: nothing else changed. Make a new request.`;
    if (stale && Array.isArray(stale.reverted) && stale.reverted.length > 0) return `${base} It put back an older version of the entries listed below.`;
    return `${base} Junction41 could not check what it replaced: look at your identity before making a new request.`;
  }
  if (code === 'WALLET_ALTERED') return 'The wallet wrote something other than this request, so it was not counted. These parts of your identity differ from what was asked:';
  if (code === 'READBACK_MISMATCH') return 'The identity read back from the chain does not show this update, so it was not counted. Make a new request.';
  if (code === 'TX_DROPPED') return 'The update transaction never made it into a block. Make a new request.';
  if (code === 'SETTLE_FAILED') return 'Junction41 could not check this update on the chain after several tries, so it was not counted. Look at your identity before making a new request.';
  return serverMessage || 'The update was not counted. Make a new request.';
}

/** The refusal the panel shows: message, the parts that differ, and (STALE) what was reverted and whether it can be restored. */
export function identityRefusal(s) {
  const stale = s && s.stale && typeof s.stale === 'object' ? s.stale : null;
  return {
    requestId: s?.requestId ?? null,
    code: s?.code ?? null,
    message: identityRefusedMessage(s?.code, s?.message, stale),
    differences: Array.isArray(s?.differences) ? s.differences : [],
    reverted: stale && Array.isArray(stale.reverted) ? stale.reverted : [],
    restoreAvailable: !!(stale && stale.restoreAvailable),
  };
}
