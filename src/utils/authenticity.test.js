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
  UNAVAILABLE_TITLE, UNAVAILABLE_NOTE,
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
    `a score of ${f.tiers.reputableMinScore} or more and at least ${f.tiers.reputableMinPaidJobs} paid jobs. With fewer paid jobs a high score shows as mixed.`);
  assert.equal(TIER_RULES.mixed, `a score of ${f.tiers.mixedMinScore} to ${f.tiers.mixedMaxScore}.`);
  assert.equal(TIER_RULES.caution, `a score below ${f.tiers.mixedMinScore}.`);
  assert.match(TIER_RULES.flagged, /at least one public flag is active/);
  for (const t of TIER_NAMES) {
    assert.equal(tierLabel(t), t.charAt(0).toUpperCase() + t.slice(1));
    assert.equal(tierCopy(t).rule, TIER_RULES[t]);
    assert.ok(tierStyle(t).color, t);
  }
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

test('the 503 state: IDENTITY_LOOKUP_UNAVAILABLE is "temporarily unavailable", with Retry-After', async () => {
  const body = { error: { code: 'IDENTITY_LOOKUP_UNAVAILABLE', message: 'x' } };
  const r = await classifyAuthenticityResponse(res(503, body, { 'retry-after': '7' }));
  assert.deepEqual(r, { state: 'unavailable', retryAfterMs: 7000 });
  assert.equal(UNAVAILABLE_TITLE, 'Rating temporarily unavailable');
  assert.match(UNAVAILABLE_NOTE, /not a rating/);
  // 404 is "no record": the new state, never an error.
  assert.deepEqual(await classifyAuthenticityResponse(res(404, { error: { code: 'NOT_FOUND' } })), { state: 'none' });
  const ok = await classifyAuthenticityResponse(res(200, { data: { identity: 'i', seller: null, buyer: null, flags: [] } }));
  assert.equal(ok.state, 'ok');
  assert.equal(ok.view.identity, 'i');
  assert.equal((await classifyAuthenticityResponse(res(500, {}))).state, 'error');
  assert.equal((await classifyAuthenticityResponse(res(200, { nope: 1 }))).state, 'error');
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
  assert.equal((await loadAuthenticity('iA', fetchFn)).state, 'error');
  next = () => res(200, { data: { identity: 'iA', seller: null, buyer: null, flags: [] } });
  assert.equal((await loadAuthenticity('iA', fetchFn)).state, 'ok', 'a failure is retried, not served from cache');
  assert.equal(calls, 4);
  // An identity is path-encoded.
  clearAuthenticityCache();
  let seen;
  await loadAuthenticity('a b@', async (u) => { seen = u; return res(404, {}); });
  assert.equal(seen, '/v1/identity/a%20b%40/authenticity');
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
