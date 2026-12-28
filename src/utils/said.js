const FAILED = 'Junction41 didn’t answer. Try again in a moment.';

/** What a page waits for an answer at most, before it says that it couldn't load and offers "Try again". */
export const READ_LIMIT_MS = 10_000;

/** An answer of Junction41 as { data, nextCursor? }, or { error: { status, code, message, field? } }. Never throws. */
export async function said(asked) {
  try {
    const res = await asked;
    const body = await res.json().catch(() => null);
    if (res.ok && body?.data) return body;
    return { error: { status: res.status, code: body?.error?.code, message: body?.error?.message || FAILED, ...(body?.error?.field ? { field: body.error.field } : {}) } };
  } catch {
    return { error: { message: FAILED } };
  }
}

/**
 * The same for what a page reads to show it: `ask(within)` makes the call with those options, and it is given up after
 * READ_LIMIT_MS. Too many requests is told at once, not waited for.
 */
export async function readSoon(ask) {
  const limit = new AbortController(); // not AbortSignal.timeout: an older browser has none
  const timer = setTimeout(() => limit.abort(), READ_LIMIT_MS);
  try {
    return await said(ask({ retry429: false, signal: limit.signal }));
  } finally {
    clearTimeout(timer);
  }
}
