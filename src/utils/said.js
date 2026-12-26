const FAILED = 'Junction41 didn’t answer. Try again in a moment.';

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
