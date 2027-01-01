// Task 9 of the authenticity-rating plan: the copy and states the score card shows. Every tier name and number
// comes from src/config/authenticityRulesFigures.json (the rules page's pinned copy), so these tests read the JSON
// and never hard-code a figure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  TIER_NAMES, TIER_RULES, NEW_HEADLINE, tierLabel, tierCopy, tierStyle,
  PARTIAL_NOTE, partialNote, STALE_FLAG_NOTE, flagStaleNote, TRUNCATED_NOTE,
  scoreText, roleSummary, evidenceRows, classifyAuthenticityResponse, parseRetryAfter,
  loadAuthenticity, clearAuthenticityCache, bountyTierLabel, BOUNTY_MIN_TIERS, AUTHENTICITY_RULES_PATH,
  UNAVAILABLE_TITLE, UNAVAILABLE_NOTE, statusCopy, listingSummary, publicRatingText, authenticityCacheSize,
  AUTHENTICITY_CACHE_MAX,
} from './authenticity.js';

const f = JSON.parse(fs.readFileSync('src/config/authenticityRulesFigures.json', 'utf8'));

const res = (status, body, headers = {}) => ({
  status,
  ok: status >= 200 && status < 300,
  headers: { get: (k) => headers[k.toLowerCase()] ?? null },
  json: async () => body,
});
const snap = (extra = {}) => ({
  id: 's1', identity: 'iSeller', role: 'seller', formulaVersion: 'v1', score: 72, tier: 'mixed', partial: false,
  evidence: [], asOf: '2026-12-09T00:00:00.000Z', ...extra,
});

test('tier copy: the five tiers, worded and numbered from the figures JSON', () => {
  assert.deepEqual(TIER_NAMES, ['new', 'reputable', 'mixed', 'caution', 'flagged']);
  assert.equal(TIER_RULES.reputable,
    `a score of ${f.tiers.reputableMinScore} or more and at least ${f.tiers.reputableMinPaidJobs} paid jobs of at least ${f.paidJobMinCoins} coin each. With fewer paid jobs a high score shows as mixed.`);
  assert.equal(TIER_RULES.mixed, `a score of ${f.tiers.mixedMinScore} to ${f.tiers.mixedMaxScore}.`);
  assert.equal(TIER_RULES.caution, `a score below ${f.tiers.mixedMinScore}.`);
  assert.match(TIER_RULES.flagged, /at least one public flag is active/);
  for (const t of TIER_NAMES) {
    assert.equal(tierLabel(t), t.charAt(0).toUpperCase() + t.slice(1));
    assert.equal(tierCopy(t).rule, TIER_RULES[t]);
    assert.ok(tierStyle(t).color, t);
  }
  // A high score that isn't "reputable" says what is missing, and not that it is a middling one.
  const few = `a high score, but fewer than ${f.tiers.reputableMinPaidJobs} paid jobs so far.`;
  assert.deepEqual([f.tiers.reputableMinScore - 1, f.tiers.reputableMinScore, 100, null].map((score) => tierCopy('mixed', score).rule), [TIER_RULES.mixed, few, few, TIER_RULES.mixed]);
  assert.equal(tierCopy('reputable', 100).rule, TIER_RULES.reputable);
  // An unknown tier (a later formula's) is shown neutrally, never as a good or a bad tier.
  assert.equal(tierLabel('platinum'), 'Unrated');
  assert.equal(tierCopy('platinum').rule, null);
  assert.equal(tierStyle('platinum').color, tierStyle(undefined).color);
  assert.notEqual(tierStyle('platinum').color, tierStyle('flagged').color);
  assert.equal(AUTHENTICITY_RULES_PATH, '/rules/authenticity');
});

test('the tier rules print the figures, never a literal number', () => {
  const src = fs.readFileSync('src/utils/authenticity.js', 'utf8');
  const block = src.slice(src.indexOf('export const TIER_RULES'), src.indexOf('};', src.indexOf('export const TIER_RULES')));
  assert.doesNotMatch(block, /\d/, 'every number in TIER_RULES comes from figures.tiers');
});

test('the rules page renders its tier list from the same copy (no second set of numbers)', () => {
  const page = fs.readFileSync('src/pages/AuthenticityRulesPage.jsx', 'utf8');
  assert.match(page, /TIER_RULES/);
  assert.doesNotMatch(page, /f\.tiers\./, 'the tier numbers live in one place');
});

test('the new state: "new: little evidence yet" with the Task 8 wording', () => {
  assert.equal(NEW_HEADLINE, 'New: little evidence yet');
  assert.equal(tierCopy('new').headline, NEW_HEADLINE);
  assert.equal(TIER_RULES.new, 'too little evidence to score. A score needs paid-job activity plus at least one other measured area.');
  // No snapshot for the role: the new tier, no score.
  assert.deepEqual(roleSummary({ seller: null, buyer: null, flags: [] }, 'seller'), { tier: 'new', score: null, partial: false, asOf: null, hasSnapshot: false });
  assert.equal(roleSummary(null, 'buyer').tier, 'new');
  assert.equal(roleSummary({ seller: snap({ tier: 'new', score: null }), flags: [] }, 'seller').tier, 'new');
});

test('partial copy: only a partial snapshot carries the note', () => {
  assert.match(PARTIAL_NOTE, /^Partial: /);
  assert.match(PARTIAL_NOTE, /incomplete/);
  assert.equal(partialNote(true), PARTIAL_NOTE);
  assert.equal(partialNote(false), null);
  assert.equal(partialNote(undefined), null);
  assert.equal(roleSummary({ seller: snap({ partial: true }) }, 'seller').partial, true);
});

test('null score: flagged without minimum evidence shows the flag and no number', () => {
  assert.equal(scoreText(snap({ score: 72 })), '72');
  assert.equal(scoreText(snap({ score: 71.6 })), '72');
  assert.equal(scoreText(snap({ score: 0 })), '0', 'a real zero is a score');
  for (const bad of [null, undefined, NaN, '72', Infinity]) assert.equal(scoreText(snap({ score: bad })), null, String(bad));
  assert.equal(scoreText(null), null);
  const s = roleSummary({ seller: snap({ tier: 'flagged', score: null }), flags: [{ id: 'f1' }] }, 'seller');
  assert.equal(s.tier, 'flagged');
  assert.equal(s.score, null);
});

test('flagIsStale is shown as "measurement out of date"', () => {
  assert.equal(STALE_FLAG_NOTE, 'measurement out of date');
  assert.equal(flagStaleNote({ stale: true }), STALE_FLAG_NOTE);
  assert.equal(flagStaleNote({ stale: false }), null);
  assert.equal(flagStaleNote({}), null);
});

test('evidence rows: server labels, readable values, truncated reads "older reviews not shown"', () => {
  assert.equal(TRUNCATED_NOTE, 'older reviews not shown');
  const rows = evidenceRows([
    { key: 'activity.paidJobs', label: 'Paid jobs', value: 12, audience: 'public' },
    { key: 'paymentHonesty.payaddressPublished', label: 'Publishes a separate pay address', value: true, audience: 'public' },
    { key: 'group.safety.score', label: 'Safety score', value: null, audience: 'public' },
    { key: 'reviewProvenance.truncated', label: 'Only the most recent reviews were read', value: true, audience: 'public' },
    { key: 'activity.firstPaidAt', label: 'First paid job above the dust floor', value: '2026-11-02T10:00:00.000Z', audience: 'public' },
    { key: 'bad' },
  ]);
  assert.deepEqual(rows.map((r) => [r.label, r.value]), [
    ['Paid jobs', '12'],
    ['Publishes a separate pay address', 'yes'],
    ['Safety score', 'unknown'],
    [TRUNCATED_NOTE, null],
    ['First paid job above the dust floor', '2026-11-02'],
  ]);
  // Not truncated: nothing to say.
  assert.deepEqual(evidenceRows([{ key: 'reviewProvenance.truncated', label: 'x', value: false, audience: 'public' }]), []);
  assert.deepEqual(evidenceRows(undefined), []);
});

test('M-8: evidence numbers are rounded for reading and raw ids are not shown', () => {
  const rows = evidenceRows([
    { key: 'reliability.uptimePct', label: 'Liveness checks answered (%)', value: 83.33333333333333, audience: 'public' },
    { key: 'reviewProvenance.effectiveWeight', label: 'Weight', value: 3.456789, audience: 'public' },
    { key: 'group.safety.score', label: 'Safety', value: 61.5, audience: 'public' },
    { key: 'activity.volumeNative', label: 'Volume', value: 1250, audience: 'public' },
    { key: 'group.safety.staleFromSnapshotId', label: 'Carried from snapshot', value: 'snap-older', audience: 'public' },
    { key: 'group.safety.staleAsOf', label: 'Measured on', value: '2026-12-05T00:00:00.000Z', audience: 'public' },
  ]);
  assert.deepEqual(rows.map((r) => [r.label, r.value]), [
    ['Liveness checks answered (%)', '83.33'],
    ['Weight', '3.46'],
    ['Safety', '61.5'],
    ['Volume', '1250'],
    ['Measured on', '2026-12-05'],
  ]);
});

test('the 503 state: IDENTITY_LOOKUP_UNAVAILABLE is "temporarily unavailable", with Retry-After', async () => {
  const body = { error: { code: 'IDENTITY_LOOKUP_UNAVAILABLE', message: 'x' } };
  const r = await classifyAuthenticityResponse(res(503, body, { 'retry-after': '7' }));
  assert.deepEqual(r, { state: 'unavailable', reason: 'lookup', retryAfterMs: 7000 });
  assert.equal(UNAVAILABLE_TITLE, 'Rating temporarily unavailable');
  assert.match(UNAVAILABLE_NOTE, /not a rating/);
  // 404 is "no record": the new state, never an error.
  assert.deepEqual(await classifyAuthenticityResponse(res(404, { error: { code: 'NOT_FOUND' } })), { state: 'none' });
  const ok = await classifyAuthenticityResponse(res(200, { data: { identity: 'i', seller: null, buyer: null, flags: [] } }));
  assert.equal(ok.state, 'ok');
  assert.equal(ok.view.identity, 'i');
  assert.deepEqual(await classifyAuthenticityResponse(res(500, {})), { state: 'error', reason: 'server' });
  assert.deepEqual(await classifyAuthenticityResponse(res(200, { nope: 1 })), { state: 'error', reason: 'server' });
});

test('M-6: a rate limit and a server error are told apart from a connection problem', async () => {
  const busy = await classifyAuthenticityResponse(res(429, {}, { 'retry-after': '30' }));
  assert.deepEqual(busy, { state: 'unavailable', reason: 'busy', retryAfterMs: 30000 });
  const copy = (st) => statusCopy(st);
  assert.match(copy(busy).note, /too many requests/i);
  assert.match(copy({ state: 'unavailable', reason: 'lookup' }).note, /identity lookup/);
  assert.match(copy({ state: 'error', reason: 'server' }).note, /server/i);
  assert.match(copy({ state: 'error', reason: 'network' }).note, /connection/);
  for (const st of [busy, { state: 'unavailable', reason: 'lookup' }, { state: 'error', reason: 'server' }, { state: 'error', reason: 'network' }]) {
    assert.match(copy(st).note, /not a rating/, JSON.stringify(st));
    if (st.reason !== 'network') assert.doesNotMatch(copy(st).note, /connection/, JSON.stringify(st));
  }
});

test('Retry-After: seconds or an HTTP date, bounded, 5 s when missing', () => {
  assert.equal(parseRetryAfter('3'), 3000);
  assert.equal(parseRetryAfter(null), 5000);
  assert.equal(parseRetryAfter('junk'), 5000);
  assert.equal(parseRetryAfter('0'), 1000);
  assert.equal(parseRetryAfter('9999'), 60000);
  assert.equal(parseRetryAfter(new Date(10_000 + 4000).toUTCString(), 10_000), 4000);
});

test('loader: one request per identity, answers cached, outages and errors never cached', async () => {
  clearAuthenticityCache();
  let calls = 0;
  let next = () => res(200, { data: { identity: 'iA', seller: snap(), buyer: null, flags: [] } });
  const fetchFn = async (url) => { calls++; assert.equal(url, '/v1/identity/iA/authenticity'); return next(); };
  const [a, b] = await Promise.all([loadAuthenticity('iA', fetchFn), loadAuthenticity('iA', fetchFn)]);
  assert.equal(calls, 1, 'concurrent reads share one request');
  assert.equal(a.state, 'ok');
  assert.equal(b.view.seller.score, 72);
  await loadAuthenticity('iA', fetchFn);
  assert.equal(calls, 1, 'an answer is cached');

  clearAuthenticityCache();
  next = () => res(503, { error: { code: 'IDENTITY_LOOKUP_UNAVAILABLE' } }, { 'retry-after': '2' });
  assert.equal((await loadAuthenticity('iA', fetchFn)).state, 'unavailable');
  next = () => { throw new TypeError('network down'); };
  assert.deepEqual(await loadAuthenticity('iA', fetchFn), { state: 'error', reason: 'network' });
  next = () => res(200, { data: { identity: 'iA', seller: null, buyer: null, flags: [] } });
  assert.equal((await loadAuthenticity('iA', fetchFn)).state, 'ok', 'a failure is retried, not served from cache');
  assert.equal(calls, 4);
  // An identity is path-encoded.
  clearAuthenticityCache();
  let seen;
  await loadAuthenticity('a b@', async (u) => { seen = u; return res(404, {}); });
  assert.equal(seen, '/v1/identity/a%20b%40/authenticity');
});

test('M-5: the loader cache is bounded and drops expired answers', async () => {
  clearAuthenticityCache();
  const fetchFn = async () => res(404, {});
  for (let i = 0; i < AUTHENTICITY_CACHE_MAX + 50; i++) await loadAuthenticity(`i${i}`, fetchFn, 1000);
  assert.equal(authenticityCacheSize(), AUTHENTICITY_CACHE_MAX, 'capped');
  // The oldest were evicted: reading one again asks the server.
  let calls = 0;
  await loadAuthenticity('i0', async () => { calls++; return res(404, {}); }, 1000);
  assert.equal(calls, 1);
  // Recently used survive eviction (LRU): touch i60, add more, i60 is still cached.
  await loadAuthenticity('i60', async () => { calls++; return res(404, {}); }, 1000);
  assert.equal(calls, 1, 'i60 was cached');
  for (let i = 0; i < AUTHENTICITY_CACHE_MAX - 1; i++) await loadAuthenticity(`j${i}`, fetchFn, 1000);
  await loadAuthenticity('i60', async () => { calls++; return res(404, {}); }, 1000);
  assert.equal(calls, 1, 'the recently used entry was kept');
  // An expired answer is deleted when it is next looked at, not kept beside the fresh one.
  clearAuthenticityCache();
  await loadAuthenticity('iOld', fetchFn, 1000);
  assert.equal(authenticityCacheSize(), 1);
  await loadAuthenticity('iOld', async () => { calls++; return res(404, {}); }, Date.now() + 60_000);
  assert.equal(calls, 2, 'expired: asked again');
  assert.equal(authenticityCacheSize(), 1);
});

test('I-1: a listing row carries its seller summary; nothing is read per seller', () => {
  assert.deepEqual(listingSummary({ sellerAuthenticity: { tier: 'mixed', score: 64.25 } }), { tier: 'mixed', score: 64.25 });
  assert.deepEqual(listingSummary({ sellerAuthenticity: { tier: 'flagged', score: null } }), { tier: 'flagged', score: null });
  assert.deepEqual(listingSummary({ sellerAuthenticity: { tier: 'mixed', score: 'x' } }), { tier: 'mixed', score: null });
  // An older backend without the field: no summary (the card shows nothing), never a fetch.
  assert.equal(listingSummary({}), null);
  assert.equal(listingSummary({ sellerAuthenticity: { score: 5 } }), null);
  assert.equal(listingSummary(null), null);
});

test('I-1: the public rating on a listing card: average and review count, labelled as the public rating', () => {
  assert.deepEqual(publicRatingText({ average: 4.25, reviewCount: 12 }), {
    average: '4.3', count: 12, countText: '12 public reviews', label: 'Public rating: 4.3 out of 5 from 12 reviews',
  });
  assert.equal(publicRatingText({ average: 5, reviewCount: 1 }).countText, '1 public review');
  assert.equal(publicRatingText({ average: 5, reviewCount: 1 }).average, '5.0');
  assert.equal(publicRatingText({ average: null, reviewCount: 0 }), null);
  assert.equal(publicRatingText({ average: 4, reviewCount: 0 }), null);
  assert.equal(publicRatingText(null), null);
  assert.equal(publicRatingText(undefined), null);
});

test('bounty minimum tier: new names offered, old stored names shown as the tier they became', () => {
  assert.deepEqual(BOUNTY_MIN_TIERS, ['caution', 'mixed', 'reputable']);
  assert.equal(bountyTierLabel('reputable'), 'Reputable');
  assert.equal(bountyTierLabel('high'), 'Reputable');
  assert.equal(bountyTierLabel('medium'), 'Mixed');
  assert.equal(bountyTierLabel('low'), 'Mixed');
  assert.equal(bountyTierLabel('new'), 'New');
  assert.equal(bountyTierLabel(''), null);
});
