// Hire duration (J41 2026-12-06 plan, Task 3): the dashboard's copy of the backend's
// src/utils/session-length.ts.
//
// An agent or data hire lasts as long as its listing says, read from the listing's `turnaround`.
// Missing or unreadable → 60 minutes at hire time; a readable length under 60 → 60; over 7 days →
// 10080. The backend refuses an agent or dataset listing create/update whose turnaround cannot be
// read (400 SESSION_LENGTH_REQUIRED). At the end time the backend warns (job.session_ending); ten
// minutes later it closes a hire still open as delivered.
//
// Readable: trimmed (String.prototype.trim), case-insensitive, `N minute(s)`, `N hour(s)`,
// `N day(s)`, `Nm`, `Nh`, `Nd`, with at most one space between N and the unit, N an ASCII integer
// >= 1. Anything else (fractions, ranges, words, other units) is unreadable. The golden vectors in
// sessionLength.test.js are the same list the backend and the dispatcher pin.

export const SESSION_MIN_MINUTES = 60;
export const SESSION_MAX_MINUTES = 10080; // 7 days
/** The length a hire gets when its listing has none (or none that can be read). */
export const SESSION_FALLBACK_MINUTES = 60;
/** Grace after the end time, on J41's clock, before the job is closed as delivered. */
export const SESSION_GRACE_MIN = 10;
/** The delivery message of a hire the session clock closed (backend SESSION_ENDED_MESSAGE). */
export const SESSION_ENDED_MESSAGE = 'Session ended at its listed length.';

/**
 * Final fix wave (lane C I1): the session clock closed this hire at its listed length (formatJob
 * `session.closedByClock`), not a seller's delivery. False with an older backend (no field).
 */
export function clockClosed(job) {
  return job?.status === 'delivered' && job?.session?.closedByClock === true;
}
/** The backend's refusal (400 SESSION_LENGTH_REQUIRED), word for word. */
export const SESSION_LENGTH_REQUIRED_MESSAGE = 'Set how long a hire lasts, for example "1 hour" or "24h".';

const UNIT_MINUTES = {
  m: 1, minute: 1, minutes: 1,
  h: 60, hour: 60, hours: 60,
  d: 1440, day: 1440, days: 1440,
};

const READABLE = /^(\d+) ?(minutes?|hours?|days?|m|h|d)$/;

/** Session minutes from a listing's turnaround, clamped to [60, 10080]; null when unreadable. */
export function sessionMinutesFromTurnaround(value) {
  if (typeof value !== 'string') return null;
  const m = READABLE.exec(value.trim().toLowerCase());
  if (!m) return null;
  const n = Number(m[1]);
  if (!(n >= 1)) return null;
  const minutes = n * UNIT_MINUTES[m[2]];
  return Math.min(SESSION_MAX_MINUTES, Math.max(SESSION_MIN_MINUTES, minutes));
}

/** The listing kinds a hire length applies to (no type: an agent listing). */
const SESSION_SERVICE_TYPES = new Set(['agent', 'dataset']);

/** A listing's type with `??`, as the backend (service_type ?? null): an empty type is a type. */
function listingType(listing) {
  return listing?.service_type ?? listing?.serviceType ?? null;
}

/**
 * An agent or dataset listing (or one with no type) must carry a readable length. A gpu-rental
 * keeps its own period rule and an api-endpoint needs none. Null when the listing is fine.
 */
export function sessionLengthError(listing) {
  const type = listingType(listing);
  if (type !== null && !SESSION_SERVICE_TYPES.has(type)) return null;
  return sessionMinutesFromTurnaround(listing?.turnaround) === null
    ? { code: 'SESSION_LENGTH_REQUIRED', message: SESSION_LENGTH_REQUIRED_MESSAGE }
    : null;
}

/**
 * Session minutes a hire of `service` gets: its readable length, else 60. Null for a gpu-rental
 * (its lease owns its length), an api-endpoint (metered access) and a kind this code does not know.
 */
export function hireSessionMinutes(service) {
  const type = listingType(service);
  if (type !== null && !SESSION_SERVICE_TYPES.has(type)) return null;
  return sessionMinutesFromTurnaround(service?.turnaround) ?? SESSION_FALLBACK_MINUTES;
}

/** Whole hours as `N hour` / `N hours`; anything else as `N minutes` (`1 minute` for 1). */
export function formatSessionMinutes(minutes) {
  const n = Number(minutes);
  if (n > 0 && n % 60 === 0) {
    const h = n / 60;
    return `${h} ${h === 1 ? 'hour' : 'hours'}`;
  }
  return `${n} ${n === 1 ? 'minute' : 'minutes'}`;
}

/**
 * The listing line HireModal and AgentDetailPage show: `Session length: 4 hours`, or the 60-minute
 * fallback for an unreadable length. Null for a listing whose hire has no session (rental, API), and for
 * one dataset (datasetListing): GET /v1/datasets does not say its listing's length, so none is claimed.
 */
export function sessionLengthLabel(service) {
  if (service?.dataset) return null;
  const minutes = hireSessionMinutes(service);
  return minutes === null ? null : `Session length: ${formatSessionMinutes(minutes)}`;
}

// ── The listing forms' number + unit picker ─────────────────────────────────────────────────────
// It writes canonical `N minutes` / `N hours` / `N days` (singular for 1) and refuses below 1 hour
// and above 7 days: stricter than the backend's clamp on purpose, so a seller never saves a value
// the hire would silently raise or cut.

export const PICKER_UNITS = ['minutes', 'hours', 'days'];
const PICKER_UNIT_MINUTES = { minutes: 1, hours: 60, days: 1440 };
const PICKER_SINGULAR = { minutes: 'minute', hours: 'hour', days: 'day' };

export const PICKER_HINTS = {
  tooShort: 'A hire lasts at least 1 hour.',
  tooLong: 'A hire lasts at most 7 days.',
  whole: 'Enter a whole number.',
};

/** { n, minutes } for a whole-number entry in a known unit; null otherwise. */
function pickerValue(amount, unit) {
  if (!Object.prototype.hasOwnProperty.call(PICKER_UNIT_MINUTES, unit)) return null;
  const s = amount == null ? '' : String(amount).trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return { n, minutes: n * PICKER_UNIT_MINUTES[unit] };
}

/** The canonical turnaround the picker writes, or null (empty, not whole, or out of bounds). */
export function pickerTurnaround(amount, unit) {
  const v = pickerValue(amount, unit);
  if (!v || v.n < 1) return null;
  if (v.minutes < SESSION_MIN_MINUTES || v.minutes > SESSION_MAX_MINUTES) return null;
  return `${v.n} ${v.n === 1 ? PICKER_SINGULAR[unit] : unit}`;
}

/**
 * The inline hint for an entry the picker refuses; null for a good entry or an empty one. An empty
 * entry on a listing whose stored turnaround can't be read (`legacyValue`, see legacyTurnaround)
 * names that value, so the seller sees why the save is refused.
 */
export function pickerHint(amount, unit, legacyValue = '') {
  const s = amount == null ? '' : String(amount).trim();
  if (s === '') return legacyValue ? `"${legacyValue}" can't be read as a length. Set one to save.` : null;
  const v = pickerValue(s, unit);
  if (!v) return PICKER_HINTS.whole;
  if (v.minutes < SESSION_MIN_MINUTES) return PICKER_HINTS.tooShort;
  if (v.minutes > SESSION_MAX_MINUTES) return PICKER_HINTS.tooLong;
  return null;
}

/**
 * The picker's state for a stored turnaround, read through the parser: the length the hire really
 * gets (clamped), in the seller's own unit when it divides evenly. Unreadable → empty, so save is
 * refused until a length is set.
 */
export function pickerFromTurnaround(value) {
  const minutes = sessionMinutesFromTurnaround(value);
  if (minutes === null) return { amount: '', unit: 'hours' };
  const raw = READABLE.exec(String(value).trim().toLowerCase())[2];
  const own = raw.startsWith('d') ? 'days' : raw.startsWith('h') ? 'hours' : 'minutes';
  const unit = [own, 'days', 'hours', 'minutes'].find((u) => minutes % PICKER_UNIT_MINUTES[u] === 0);
  return { amount: String(minutes / PICKER_UNIT_MINUTES[unit]), unit };
}

/** A stored turnaround the parser can't read, to name in the picker hint; '' when there is none. */
export function legacyTurnaround(value) {
  if (typeof value !== 'string' || value.trim() === '') return '';
  return sessionMinutesFromTurnaround(value) === null ? value : '';
}

// ── The listing cards ───────────────────────────────────────────────────────────────────────────

/** The seller's card note for an agent or dataset listing without a readable length. */
export const UNSET_LENGTH_NOTE = 'Hires last 1 hour until you set a length.';

/** UNSET_LENGTH_NOTE for an agent or dataset listing (or no type) without a readable length, else null. */
export function unsetLengthNote(service) {
  return sessionLengthError(service) ? UNSET_LENGTH_NOTE : null;
}

/**
 * The raw turnaround a buyer-facing card shows, or null. A listing with a session line (agent,
 * dataset, no type) shows only that line; a rental or an API listing keeps its turnaround text.
 */
export function listingTurnaroundText(service) {
  if (sessionLengthLabel(service)) return null;
  return service?.turnaround || null;
}

/**
 * Final fix wave (lane C M3): the length line on the seller's own listing card. An agent or data
 * listing shows what a hire gets (sessionLengthLabel, as buyers see it), so a `45m` or `8 days`
 * saved through the CLI, SDK or MCP is not shown as if the hire honoured it. A rental or an API
 * listing keeps its turnaround text. Null when there is nothing to show.
 */
export function sellerCardLength(service) {
  return sessionLengthLabel(service) || service?.turnaround || null;
}

/**
 * Show the on-chain Session Limits duration row? Not where the session clock governs (a listing
 * with a session line): there the on-chain duration only drives chat expiry with no clock.
 */
export function showSessionDuration(service) {
  return service?.sessionParams?.duration != null && !sessionLengthLabel(service);
}

// ── The job page's session line ─────────────────────────────────────────────────────────────────

/** A backend timestamp in the viewer's local date and time. */
export function formatLocalTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

/**
 * Is the job page's session line showing? For an in_progress hire with a session (formatJob
 * `session`; null for a rental, metered access or a bounty job), and for an accepted one whose clock
 * started (a free hire stays accepted and is clocked; a paid one still accepted is waiting for its
 * payment). The page polls the job while this is true.
 */
export function sessionLineShowing(job) {
  if (!job || !job.session) return false;
  if (job.status === 'in_progress') return true;
  return job.status === 'accepted' && Boolean(job.session.startedAt);
}

/**
 * The job page's session line at `nowMs`, or null (see sessionLineShowing). Before the backend
 * stamps the end (its next 30 s tick) only the length shows. After the end the seller has the
 * grace to deliver; from the grace end the close is due, so no past time is shown.
 */
export function sessionLineText(job, nowMs, { seller = false } = {}) {
  if (!sessionLineShowing(job)) return null;
  const s = job.session;
  const endsMs = s.endsAt ? new Date(s.endsAt).getTime() : NaN;
  if (Number.isNaN(endsMs)) return `Session length: ${formatSessionMinutes(s.minutes)}`;
  if (nowMs < endsMs) return `Session ends at ${formatLocalTime(s.endsAt)}`;
  const grace = s.graceEndsAt || new Date(endsMs + SESSION_GRACE_MIN * 60_000).toISOString();
  // Final fix wave (lane C M10): past the grace the close is due (it can wait up to 60 more
  // minutes on an unpaid approved extension): the same line for both parties.
  if (nowMs >= new Date(grace).getTime()) return 'Closing shortly.';
  // In the grace the seller is the one wrapping up, so the seller is told to deliver.
  if (seller) return `Deliver now. Closes at ${formatLocalTime(grace)}`;
  return `The seller is wrapping up. Closes at ${formatLocalTime(grace)}`;
}
