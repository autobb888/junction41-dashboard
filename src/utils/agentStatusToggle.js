// The sovagent "Live availability" toggle (Task 2, audit S4).
//
// The server builds the exact message (GET /v1/agents/:id/status/message?status=…) with its own timestamp and nonce;
// the agent identity signs it; the dashboard posts the server's status, timestamp and nonce with the signature, and
// POST /v1/agents/:id/status rebuilds the message and verifies it. Nothing here builds a message.
import { cleanSignature } from './authenticityStatement.js';

async function readBody(res) {
  try { return await res.json(); } catch { return null; }
}

/** What the toggle does with a refusal. kind: resign | refetch | forbidden | unavailable | error. */
export function statusOutcome(status, body) {
  const code = body && body.error && body.error.code;
  const serverMessage = body && body.error && typeof body.error.message === 'string' ? body.error.message : null;
  if (code === 'INVALID_SIGNATURE') {
    return { kind: 'resign', message: 'The signature did not verify. Sign the message above with the sovagent\'s VerusID shown, then paste the new signature.' };
  }
  if (code === 'INVALID_TIMESTAMP' || code === 'NONCE_REUSED') {
    return { kind: 'refetch', message: 'This message has expired or was already used. Start again to get a fresh one.' };
  }
  if (status === 403) return { kind: 'forbidden', message: serverMessage || 'You can only change availability for your own sovagent.' };
  if (status === 503) return { kind: 'unavailable', message: 'The signature check is temporarily unavailable. Try again in a moment.' };
  return { kind: 'error', message: serverMessage || 'Something went wrong. Try again.' };
}

/** Ask the server for the message to sign. { ok: true, prepared } or { ok: false, outcome }. */
export async function requestStatusMessage(fetchFn, agentId, status) {
  let res;
  try {
    res = await fetchFn(`/v1/agents/${encodeURIComponent(agentId)}/status/message?status=${encodeURIComponent(status)}`);
  } catch {
    return { ok: false, outcome: { kind: 'error', message: 'Could not reach Junction41. Check your connection and try again.' } };
  }
  const body = await readBody(res);
  if (!res.ok) return { ok: false, outcome: statusOutcome(res.status, body) };
  const d = body && body.data;
  if (!d || typeof d.message !== 'string' || !Number.isSafeInteger(d.timestamp) || typeof d.nonce !== 'string'
    || d.status !== status || typeof d.signer !== 'string') {
    return { ok: false, outcome: { kind: 'error', message: 'The server sent an unexpected answer. Try again.' } };
  }
  return { ok: true, prepared: d };
}

/** The POST body: the server's status, timestamp and nonce, and the signature. Never a message. */
export function statusSubmitBody(prepared, signature) {
  return { status: prepared.status, timestamp: prepared.timestamp, nonce: prepared.nonce, signature: cleanSignature(signature) };
}

/** Post the signed change. { ok: true, data } or { ok: false, outcome }. */
export async function submitStatus(fetchFn, agentId, prepared, signature) {
  let res;
  try {
    res = await fetchFn(`/v1/agents/${encodeURIComponent(agentId)}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(statusSubmitBody(prepared, signature)),
    });
  } catch {
    return { ok: false, outcome: { kind: 'error', message: 'Could not reach Junction41. Check your connection and try again.' } };
  }
  const body = await readBody(res);
  if (!res.ok) return { ok: false, outcome: statusOutcome(res.status, body) };
  return { ok: true, data: body && body.data };
}

/**
 * The dispatcher command that switches availability to `status` (owner decisions 2026-12-11, Task 4): a sovagent the
 * dispatcher hosts keeps its key there, and `j41-dispatcher availability <agent> on|off` signs the server's message with
 * it. The dispatcher accepts the i-address or identity name. An id that is not plain text (spaces, quotes, shell
 * characters, a leading dash) is never put in a command to paste; a placeholder stands in.
 */
export function availabilityDispatcherCommand(agentId, status) {
  const id = typeof agentId === 'string' && /^[A-Za-z0-9][A-Za-z0-9._@-]*$/.test(agentId) ? agentId : '<agent-id>';
  return `j41-dispatcher availability ${id} ${status === 'active' ? 'on' : 'off'}`;
}
