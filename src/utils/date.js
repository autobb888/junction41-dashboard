/**
 * Safe date helpers — guard against missing/invalid/malformed values so the UI
 * never renders "Invalid Date" or "NaN day ago".
 */

/**
 * Does the ISO-ish string already carry a timezone designator?
 * Matches a trailing "Z" or a "+hh:mm" / "-hh:mm" offset.
 */
function hasTimezone(s) {
  return /(?:Z|[+-]\d{2}:?\d{2})$/.test(s);
}

/** Postgres writes a whole-hour offset as two digits ("10:00:00+00"), which Date cannot read. Only after a time. */
const SHORT_OFFSET = /(:\d{2}(?:\.\d+)?[+-]\d{2})$/;

/**
 * Parse a value into a valid Date, or return null.
 * For naive timestamp strings (no timezone) we assume UTC by appending 'Z',
 * since backend timestamps are UTC. Strings that already carry a tz are left
 * untouched (appending 'Z' would corrupt them).
 */
export function parseDate(value) {
  if (value == null || value === '') return null;
  let d;
  if (typeof value === 'string') {
    const full = value.replace(SHORT_OFFSET, '$1:00');
    d = new Date(hasTimezone(full) ? full : `${full}Z`);
  } else {
    d = new Date(value);
  }
  return isNaN(d.getTime()) ? null : d;
}

// Dates are written as Junction41's own words have them, in every browser: with the month as a word, because 1/2/2027 is
// January to some and February to others. The day and the time are those of the reader's clock.
const dayOf = (d, month = 'long') => d.toLocaleDateString('en-GB', { day: 'numeric', month, ...(month === 'long' && { year: 'numeric' }) });
const clockOf = (d) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** "2 January 2027, 02:30", or the fallback when it can't be read. */
export function formatDateTime(value, fallback = 'Unknown') {
  const d = parseDate(value);
  return d ? `${dayOf(d)}, ${clockOf(d)}` : fallback;
}

/** "2 January 2027", or the fallback when it can't be read. */
export function formatDate(value, fallback = 'Unknown') {
  const d = parseDate(value);
  return d ? dayOf(d) : fallback;
}

/**
 * Seconds elapsed since the given value (UTC-aware), or null if invalid.
 */
export function secondsAgo(value) {
  const d = parseDate(value);
  if (!d) return null;
  return Math.floor((Date.now() - d.getTime()) / 1000);
}

/**
 * Format a date-only string ("YYYY-MM-DD") for display without UTC off-by-one.
 * Plain Date("YYYY-MM-DD") parses as UTC midnight; rendering in local time can
 * shift the displayed day. We parse the components as LOCAL instead.
 */
export function parseLocalDate(value) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    const out = new Date(y, m - 1, d);
    return isNaN(out.getTime()) ? null : out;
  }
  return parseDate(value);
}

/** The day a clock on the wall shows here, as a date field has it: "2026-12-25". toISOString() gives the day in UTC. */
export function localDay(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

/** Short enough to sit at the end of a line on a phone: "1 Dec, 14:05". Empty when it cannot be read. */
export function shortTime(value) {
  const d = parseDate(value);
  return d ? `${dayOf(d, 'short')}, ${clockOf(d)}` : '';
}

/** Whether that time has come. One that can't be read has not. */
export const hasPassed = (value, now = Date.now()) => parseDate(value)?.getTime() <= now;

/** Whether a day ("2026-12-25") or a day and time ("2026-12-25T14:30") of this clock is over. '' is no time, so it isn't. */
export function localPassed(value, now = new Date()) {
  if (!value) return false;
  return value.includes('T') ? new Date(value) <= now : value < localDay(now);
}
