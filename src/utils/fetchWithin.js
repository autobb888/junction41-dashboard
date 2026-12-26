// Junction41's answer, or an error that says what went wrong, and never a wait without an end.
import { apiFetch } from './api.js';

/** How long somebody who pressed a button waits for an answer. */
export const PRESS_LIMIT_MS = 30_000;

/** What goes with a body. The method stands at the call, where the system map looks for it. */
export const jsonBody = (body) => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const failure = (code, refused) => Object.assign(new Error(code), { code, ...refused });

/** The body of Junction41's answer. A refusal is an error with its code, its `status`, what it `says`, and how a listing is `now` if it says that. */
async function bodyOf(asked) {
  const res = await asked.catch(() => { throw failure('UNREACHABLE'); });
  const body = await res.json().catch(() => null);
  if (res.ok && !body) throw failure('UNREACHABLE'); // it started an answer and stalled, or this is somebody else's page
  if (!res.ok) throw failure(body?.error?.code ?? `HTTP_${res.status}`, { status: res.status, says: body?.error?.message, now: body?.error?.now });
  return body;
}

/** The whole of Junction41's answer, or UNREACHABLE when there is none after `ms`. */
export async function fetchBody(url, { ms, ...options }) {
  const limit = new AbortController(); // not AbortSignal.timeout: an older browser has none
  const timer = setTimeout(() => limit.abort(), ms);
  try {
    // Each is a request of its own, also for the browser's cache: a GET waits there for the same one under way.
    return await bodyOf(apiFetch(url, { retry429: false, cache: 'no-store', signal: limit.signal, ...options }));
  } finally {
    clearTimeout(timer);
  }
}
/** The same, when only its `data` counts. */
export const fetchWithin = async (url, options) => (await fetchBody(url, options)).data;
