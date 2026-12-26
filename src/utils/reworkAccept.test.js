import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { submitReworkAccept, reworkAcceptErrorMessage, HIRE_PAYMENT_UNSETTLED_MESSAGE } from './reworkAccept.js';

// J41 Task 5b item 4: rework-accept refused with 409 HIRE_PAYMENT_UNSETTLED (backend
// src/payments/watch-view.ts HIRE_PAYMENT_UNSETTLED_ERROR) shows the server's message.
const SERVER_MESSAGE = "The original payment for this job hasn't settled, so rework can't start.";
const res = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

test('a 409 HIRE_PAYMENT_UNSETTLED shows the server message, not a generic error', async () => {
  const calls = [];
  const fetchFn = async (url, init) => { calls.push({ url, init }); return res(409, { error: { code: 'HIRE_PAYMENT_UNSETTLED', message: SERVER_MESSAGE } }); };
  await assert.rejects(
    () => submitReworkAccept(fetchFn, { apiBase: 'https://api.test', jobId: 'job-1', timestamp: 1765000000, signature: ' AWsig ' }),
    (err) => err instanceof Error && err.message === SERVER_MESSAGE,
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.test/v1/jobs/job-1/dispute/rework-accept');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.credentials, 'include');
  assert.deepEqual(JSON.parse(calls[0].init.body), { timestamp: 1765000000, signature: 'AWsig' });
});

test('the code alone still gives the server wording; other failures keep their message or a clear fallback', async () => {
  assert.equal(HIRE_PAYMENT_UNSETTLED_MESSAGE, SERVER_MESSAGE);
  assert.equal(reworkAcceptErrorMessage({ error: { code: 'HIRE_PAYMENT_UNSETTLED' } }), SERVER_MESSAGE);
  assert.equal(reworkAcceptErrorMessage({ error: { code: 'CONFLICT', message: 'Job status changed concurrently' } }), 'Job status changed concurrently');
  assert.equal(reworkAcceptErrorMessage({ error: { code: 'CONFLICT' } }), 'Failed to accept the rework');
  assert.equal(reworkAcceptErrorMessage(null), 'Failed to accept the rework');
  // A non-JSON error body (a proxy page) is not a JSON parse error message.
  const notJson = async () => ({ ok: false, status: 502, json: async () => { throw new SyntaxError('Unexpected token <'); } });
  await assert.rejects(() => submitReworkAccept(notJson, { apiBase: '', jobId: 'j', timestamp: 1, signature: 's' }), { message: 'Failed to accept the rework' });
});

test('an accepted rework resolves', async () => {
  await submitReworkAccept(async () => res(200, { status: 'rework' }), { apiBase: '', jobId: 'j', timestamp: 1, signature: 's' });
});

// Kept as a source check: the modal's click handler needs a DOM this repo has no harness for.
test('DisputeModal accepts a rework through submitReworkAccept and shows its error', () => {
  const src = readFileSync(new URL('../components/DisputeModal.jsx', import.meta.url), 'utf8');
  const handler = src.slice(src.indexOf('async function handleReworkAccept'), src.indexOf('async function handleWithdraw'));
  assert.match(handler, /await submitReworkAccept\(fetch, \{ apiBase: API_BASE, jobId: job\.id, timestamp: ts, signature: sig, text: yesSigned\?\.text \}\)/);
  assert.match(handler, /setError\(e\.message\)/);
});
