import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldExpireSession } from './sessionExpiry.js';

test('a 401 for a bad or stale signature does not log the user out', () => {
  for (const code of ['INVALID_SIGNATURE', 'INVALID_AWARD_SIGNATURE', 'INVALID_TIMESTAMP', 'SIGNATURE_INVALID', 'NO_SIGNATURE', 'TERMS_MISMATCH', 'INVALID_RESPONSE', 'IDENTITY_REVOKED', 'DISPATCHER_UNAUTHORIZED']) {
    assert.equal(shouldExpireSession(401, { error: { code } }), false, code);
  }
});

test('any other 401 (or a non-JSON one) still expires the session; non-401 never does', () => {
  assert.equal(shouldExpireSession(401, { error: { code: 'UNAUTHORIZED' } }), true);
  assert.equal(shouldExpireSession(401, null), true);
  assert.equal(shouldExpireSession(400, { error: { code: 'INVALID_TIMESTAMP' } }), false);
});

test('apiFetch routes 401s through shouldExpireSession (wiring)', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('./api.js', import.meta.url), 'utf8');
  assert.match(src, /if \(shouldExpireSession\(res\.status, body\)\) onSessionExpired\(\);/);
});
