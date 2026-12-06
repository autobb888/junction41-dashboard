// The buyer accepts a rework offer (POST /v1/jobs/:id/dispute/rework-accept).
//
// J41 Task 5b item 4: the platform refuses a rework on a hire whose payment has not settled with
// 409 HIRE_PAYMENT_UNSETTLED; the buyer sees the server's message, not a generic error.

/** The server's wording (backend HIRE_PAYMENT_UNSETTLED_ERROR), for a body that carries only the code. */
export const HIRE_PAYMENT_UNSETTLED_MESSAGE = "The original payment for this job hasn't settled, so rework can't start.";

const FALLBACK = 'Failed to accept the rework';

/** The message for a failed rework-accept response body ({ error: { code, message } }). */
export function reworkAcceptErrorMessage(data) {
  const e = data && data.error;
  if (e && e.message) return e.message;
  if (e && e.code === 'HIRE_PAYMENT_UNSETTLED') return HIRE_PAYMENT_UNSETTLED_MESSAGE;
  return FALLBACK;
}

/** Send the signed acceptance. Resolves when accepted; throws an Error with the message to show. */
export async function submitReworkAccept(fetchFn, { apiBase, jobId, timestamp, signature }) {
  const res = await fetchFn(`${apiBase}/v1/jobs/${jobId}/dispute/rework-accept`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ timestamp, signature: String(signature ?? '').trim() }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(reworkAcceptErrorMessage(data));
  }
}
