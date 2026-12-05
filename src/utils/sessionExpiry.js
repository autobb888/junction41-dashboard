// A 401 for a bad or stale SIGNATURE is not a dead session: the caller shows the error and
// the user stays logged in (wave 2 fix round).
// Every backend 401 code that rejects a signature or the request, not the session (fix round 2:
// grep of reply.code(401) across junction41/src). UNAUTHORIZED is the only dead-session code.
export const SIGNATURE_401_CODES = ['INVALID_SIGNATURE', 'INVALID_AWARD_SIGNATURE', 'INVALID_TIMESTAMP', 'SIGNATURE_INVALID', 'NO_SIGNATURE', 'TERMS_MISMATCH', 'INVALID_RESPONSE', 'IDENTITY_REVOKED', 'DISPATCHER_UNAUTHORIZED'];

/** Should this response log the user out? Pure (status + parsed body). */
export function shouldExpireSession(status, body) {
  if (status !== 401) return false;
  const code = body && body.error && body.error.code;
  return !SIGNATURE_401_CODES.includes(code);
}
