// The authenticity rating as the dashboard shows it (Task 9 of the authenticity-rating plan).
//
// Pure helpers, plus the one loader the score card, the search-result badge and the marketplace share. Tier names,
// the tier rules and every number come from src/config/authenticityRulesFigures.json, the pinned copy the rules page
// (/rules/authenticity) also prints from, so the card and the rules can't drift apart.
//
// The API: GET /v1/identity/:id/authenticity (public). An identity with no snapshot is 200 with seller/buyer null, and a
// 404 is a friendly name that does not resolve: both show as the new tier (final review C M-1). A flagged seller keeps its score;
// 503 IDENTITY_LOOKUP_UNAVAILABLE with Retry-After means the node couldn't resolve a friendly name, which says nothing
// about the identity. The rating warns; nothing here blocks a hire or a review.
import figures from '../config/authenticityRulesFigures.json' with { type: 'json' };

export const AUTHENTICITY_RULES_PATH = '/rules/authenticity';

export const TIER_NAMES = ['new', 'reputable', 'mixed', 'caution', 'flagged'];

const t = figures.tiers;
/** What each tier means, as the rules page words it (its "Tiers" section renders these). */
export const TIER_RULES = {
  new: 'too little evidence to score. A score needs paid-job activity plus at least one other measured area.',
  reputable: `a score of ${t.reputableMinScore} or more and at least ${t.reputableMinPaidJobs} paid jobs of at least ${figures.paidJobMinCoins} coin each. With fewer paid jobs a high score shows as mixed.`,
  mixed: `a score of ${t.mixedMinScore} to ${t.mixedMaxScore}.`,
  caution: `a score below ${t.mixedMinScore}.`,
  flagged: 'at least one public flag is active. The score is still shown, unless there is too little evidence for one.',
};

export const NEW_HEADLINE = 'New: little evidence yet';

const NEUTRAL = { color: '#94A3B8', bg: 'rgba(148,163,184,0.1)', border: 'rgba(148,163,184,0.25)' };
const TIER_STYLES = {
  new: { color: '#38BDF8', bg: 'rgba(56,189,248,0.1)', border: 'rgba(56,189,248,0.25)' },
  reputable: { color: '#34D399', bg: 'rgba(52,211,153,0.1)', border: 'rgba(52,211,153,0.25)' },
  mixed: { color: '#FBBF24', bg: 'rgba(251,191,36,0.1)', border: 'rgba(251,191,36,0.25)' },
  caution: { color: '#FB923C', bg: 'rgba(251,146,60,0.1)', border: 'rgba(251,146,60,0.25)' },
  flagged: { color: '#F87171', bg: 'rgba(248,113,113,0.1)', border: 'rgba(248,113,113,0.25)' },
};

const known = (tier) => TIER_NAMES.includes(tier);

/** The tiers that a buyer can filter the listings by, best first. */
export const FILTER_TIERS = ['reputable', 'mixed', 'caution', 'new', 'flagged'];

/** "Reputable", ...; a tier this dashboard doesn't know (a later formula's) is "Unrated", never a guess. */
export function tierLabel(tier) {
  return known(tier) ? tier.charAt(0).toUpperCase() + tier.slice(1) : 'Unrated';
}

/** A high score is "mixed" as long as there are too few paid jobs behind it. */
const FEW_JOBS = `a high score, but fewer than ${t.reputableMinPaidJobs} paid jobs so far.`;

/** { label, headline, rule } for a tier and its score. rule is null for an unknown tier. */
export function tierCopy(tier, score = null) {
  if (!known(tier)) return { label: tierLabel(tier), headline: tierLabel(tier), rule: null };
  return { label: tierLabel(tier), headline: tier === 'new' ? NEW_HEADLINE : tierLabel(tier), rule: tier === 'mixed' && score >= t.reputableMinScore ? FEW_JOBS : TIER_RULES[tier] };
}

/** Colours for a tier; neutral grey for an unknown one. */
export function tierStyle(tier) {
  return TIER_STYLES[tier] || NEUTRAL;
}

export const PARTIAL_NOTE = 'Partial: some measurements were incomplete. Those parts are carried from an earlier snapshot or left out until they can be measured.';
export const partialNote = (partial) => (partial === true ? PARTIAL_NOTE : null);

export const STALE_FLAG_NOTE = 'measurement out of date';
export const flagStaleNote = (flag) => (flag && flag.stale === true ? STALE_FLAG_NOTE : null);

export const TRUNCATED_NOTE = 'older reviews not shown';
export const STATEMENTS_TRUNCATED_NOTE = 'Some older statements are not shown.';

export const UNAVAILABLE_TITLE = 'Rating temporarily unavailable';
export const UNAVAILABLE_NOTE = 'The identity lookup could not be answered just now. This is not a rating; try again shortly.';
export const BUSY_NOTE = 'Too many requests just now. This is not a rating; try again in a moment.';
export const ERROR_TITLE = "Couldn't load the authenticity rating";
export const SERVER_ERROR_NOTE = 'The server could not answer just now. This is not a rating; try again shortly.';
export const NETWORK_ERROR_NOTE = 'Check your connection and try again. This is not a rating.';

/** { title, note } for an unavailable or error state, by its reason (M-6: a 429 or a 5xx is not a connection problem). */
export function statusCopy(status) {
  const s = status || {};
  if (s.state === 'unavailable') return { title: UNAVAILABLE_TITLE, note: s.reason === 'busy' ? BUSY_NOTE : UNAVAILABLE_NOTE };
  return { title: ERROR_TITLE, note: s.reason === 'network' ? NETWORK_ERROR_NOTE : SERVER_ERROR_NOTE };
}
export const NO_SCORE_NOTE = 'No score: there is too little evidence for one. The flag is shown below.';
export const WARNS_ONLY_NOTE = 'The rating warns. It never blocks a hire or a review.';

/** The score as text ("72"), or null when there is no score (null, missing or not a finite number). */
export function scoreText(snapshot) {
  const s = snapshot ? snapshot.score : null;
  return typeof s === 'number' && Number.isFinite(s) ? String(Math.round(s)) : null;
}

/** One role's snapshot of a public view, as the card needs it. No snapshot reads as the new tier with no score. */
export function roleSummary(view, role) {
  const s = view && (role === 'buyer' ? view.buyer : view.seller);
  if (!s) return { tier: 'new', score: null, partial: false, asOf: null, hasSnapshot: false };
  const score = scoreText(s) === null ? null : s.score;
  return { tier: s.tier, score, partial: s.partial === true, asOf: s.asOf ?? null, hasSnapshot: true };
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
/** Numbers rounded for reading (at most two decimals), dates as YYYY-MM-DD, booleans as yes/no. */
function valueText(v) {
  if (v === null || v === undefined) return 'unknown';
  if (v === true) return 'yes';
  if (v === false) return 'no';
  if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v * 100) / 100) : 'unknown';
  if (typeof v === 'string' && ISO.test(v)) return v.slice(0, 10);
  return String(v);
}
/** Items whose value is an internal id (a snapshot id a stale group was carried from): not for reading. */
const ID_KEY = /Ids?$/;

/**
 * Evidence items as rows { key, label, value }, using the labels the server signed. A `*.truncated` item that is
 * true reads "older reviews not shown" (no value); when false it says nothing and is left out. Items naming an
 * internal id are left out (the signed snapshot keeps them). Malformed items are skipped.
 */
export function evidenceRows(items) {
  if (!Array.isArray(items)) return [];
  const rows = [];
  for (const e of items) {
    if (!e || typeof e.key !== 'string' || typeof e.label !== 'string') continue;
    if (e.key.endsWith('.truncated')) {
      if (e.value === true) rows.push({ key: e.key, label: TRUNCATED_NOTE, value: null });
      continue;
    }
    if (ID_KEY.test(e.key)) continue;
    rows.push({ key: e.key, label: e.label, value: valueText(e.value) });
  }
  return rows;
}

/** A date for display (YYYY-MM-DD, UTC), or null. */
export function dateText(iso) {
  if (typeof iso !== 'string') return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : null;
}

const RETRY_DEFAULT_MS = 5000;
/** Retry-After (seconds or an HTTP date) in ms, kept between 1 s and 60 s; 5 s when missing or unreadable. */
export function parseRetryAfter(value, nowMs = Date.now()) {
  if (value === null || value === undefined || value === '') return RETRY_DEFAULT_MS;
  let ms;
  if (/^\d+$/.test(String(value).trim())) ms = Number(value) * 1000;
  else {
    const at = Date.parse(value);
    if (!Number.isFinite(at)) return RETRY_DEFAULT_MS;
    ms = at - nowMs;
  }
  return Math.min(60000, Math.max(1000, ms));
}

/**
 * A response from GET /v1/identity/:id/authenticity as a card state:
 *   { state: 'ok', view } | { state: 'none' } (404)
 *   | { state: 'unavailable', reason: 'lookup' (503) | 'busy' (429), retryAfterMs }
 *   | { state: 'error', reason: 'server' } (any other refusal, or a body that isn't a view)
 * A failed fetch is { state: 'error', reason: 'network' } (loadAuthenticity).
 */
export async function classifyAuthenticityResponse(res) {
  if (res.status === 404) return { state: 'none' };
  if (res.status === 503 || res.status === 429) {
    return { state: 'unavailable', reason: res.status === 429 ? 'busy' : 'lookup', retryAfterMs: parseRetryAfter(res.headers?.get?.('retry-after')) };
  }
  if (!res.ok) return { state: 'error', reason: 'server' };
  let body;
  try { body = await res.json(); } catch { return { state: 'error', reason: 'server' }; }
  const view = body && body.data;
  if (!view || typeof view !== 'object' || Array.isArray(view)) return { state: 'error', reason: 'server' };
  return { state: 'ok', view };
}

// Answers ('ok', 'none') are kept briefly so the badge and the card share one read per identity (the backend caches
// the public view for 15 s too). Outages and errors are never kept: a retry asks again. Bounded (M-5): least recently
// used first out, and an expired answer is dropped when it is next looked at.
const CACHE_MS = 30_000;
export const AUTHENTICITY_CACHE_MAX = 200;
const cache = new Map();

export function clearAuthenticityCache() {
  cache.clear();
}
export function authenticityCacheSize() {
  return cache.size;
}

/** The card state for an identity. `fetchFn(path)` is the app's fetch, a stub in tests. Never throws. */
export function loadAuthenticity(identity, fetchFn, nowMs = Date.now()) {
  const key = String(identity);
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    if (hit.pending || nowMs - hit.at < CACHE_MS) {
      cache.set(key, hit); // most recently used
      return hit.promise;
    }
  }
  const entry = { pending: true, at: nowMs, promise: null };
  entry.promise = (async () => {
    let result;
    try {
      result = await classifyAuthenticityResponse(await fetchFn(`/v1/identity/${encodeURIComponent(key)}/authenticity`));
    } catch {
      result = { state: 'error', reason: 'network' };
    }
    entry.pending = false;
    if (result.state === 'ok' || result.state === 'none') entry.at = Date.now();
    else if (cache.get(key) === entry) cache.delete(key);
    return result;
  })();
  cache.set(key, entry);
  while (cache.size > AUTHENTICITY_CACHE_MAX) cache.delete(cache.keys().next().value);
  return entry.promise;
}

// ── Listing rows ─────────────────────────────────────────────────────────────────────────────────────────────────
// GET /v1/services (and ?q=, featured, trending) carries each seller's { tier, score } as sellerAuthenticity and the
// public star values as publicRating, read in the list query (Task 9 fix round 1, I-1). List pages read these and
// never the per-identity view.

/** A listing's seller summary { tier, score }, or null when the row doesn't carry one (an older backend). */
export function listingSummary(service) {
  const a = service && service.sellerAuthenticity;
  if (!a || typeof a !== 'object' || typeof a.tier !== 'string') return null;
  return { tier: a.tier, score: typeof a.score === 'number' && Number.isFinite(a.score) ? a.score : null };
}

/**
 * The public star rating of a listing's seller, for display: { average: '4.3', count, countText, label }, or null
 * when there are no public reviews. These are the public values (as of the last UTC midnight), not the authenticity
 * score.
 */
export function publicRatingText(publicRating) {
  const p = publicRating;
  if (!p || typeof p !== 'object') return null;
  const count = Number.isSafeInteger(p.reviewCount) ? p.reviewCount : 0;
  if (count <= 0 || typeof p.average !== 'number' || !Number.isFinite(p.average)) return null;
  const average = p.average.toFixed(1);
  return {
    average,
    count,
    countText: `${count} public review${count === 1 ? '' : 's'}`,
    label: `Public rating: ${average} out of 5 from ${count} review${count === 1 ? '' : 's'}`,
  };
}

// ── Bounty minimum tier ─────────────────────────────────────────────────────────────────────────────────────────
// POST /v1/bounties takes minTrustTier as new, caution, mixed or reputable ("new" admits everyone, so it isn't
// offered). Bounties stored before the rating may still hold the old names; they read as the tier the backend maps
// them to (high → reputable, medium and low → mixed).
export const BOUNTY_MIN_TIERS = ['caution', 'mixed', 'reputable'];
const LEGACY_BOUNTY_TIER = { high: 'reputable', medium: 'mixed', low: 'mixed' };
export function bountyTierLabel(stored) {
  if (typeof stored !== 'string' || stored === '') return null;
  return tierLabel(LEGACY_BOUNTY_TIER[stored] || stored);
}
