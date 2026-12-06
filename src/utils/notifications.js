// GET /v1/me/notifications: meta.unreadCount is the count itself, a number or (Postgres count(*)
// is a bigint, returned as text) a digit string. It was never an object: the old `.c` read made
// the bell badge always 0. Anything that is not a non-negative integer reads as 0.
export function unreadCountFrom(body) {
  const v = body?.meta?.unreadCount;
  if (typeof v === 'number') return Number.isInteger(v) && v > 0 ? v : 0;
  if (typeof v === 'string' && /^\d+$/.test(v)) return Number(v);
  return 0;
}
