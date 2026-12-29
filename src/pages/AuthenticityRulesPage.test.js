import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { loadForRender } from '../test-utils/renderStatic.js';

// Task 8 of the authenticity-rating plan. Render the page and check its own text, not just that it builds.
// The page prints every figure from src/config/authenticityRulesFigures.json, a copy of the backend's
// docs/authenticity-rules-figures.json. FIGURES_SHA256 pins that copy: the backend test pins the same bytes, so a
// formula change fails there first, and whoever re-copies the file must update this value on purpose (steps are in
// the backend test's header comment and docs/deploy/2026-12-authenticity-rating.md).
const FIGURES_SHA256 = '3ea42ac411de3627a2e64bd0a91a7ed355840025b6bc47dd71ef5ecd17f46254';
const raw = fs.readFileSync('src/config/authenticityRulesFigures.json');
const f = JSON.parse(raw);
const strip = (h) => h.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('the figures copy is the pinned one', () => {
  assert.equal(crypto.createHash('sha256').update(raw).digest('hex'), FIGURES_SHA256);
});

// [figure path, the phrase it must appear in]. Every numeric figure in the JSON must be listed here.
const phrases = (f) => [
  ['graceDays', `UTC day ${f.graceDays} after`],
  ['graceWindowMaxDays', `it lasts ${f.graceDays} to ${f.graceWindowMaxDays} days`],
  ['warningLookbackDays', `within ${f.warningLookbackDays} days of a warning lapsing`],
  ['warningMaxIdleDays', `no new hit for ${f.warningMaxIdleDays} days lapses`],
  ['flagStaleDays', `re-confirmed for ${f.flagStaleDays} days`],
  ['r2ClearQuietDays', `${f.r2ClearQuietDays} quiet days`],
  ['r1.windowDays', `in the last ${f.r1.windowDays} days, at least`],
  ['r1.minFundedReviewers', `at least ${f.r1.minFundedReviewers} of a sovagent's reviewers`],
  ['r1.minTotalReviews', `at least ${f.r1.minTotalReviews} reviews`],
  ['r1.minFractionPercent', `at least ${f.r1.minFractionPercent}% of the distinct reviewers`],
  ['r1.minLinkedStars', `reviews of ${f.r1.minLinkedStars} stars or more`],
  ['reviewComplaintMaxStars', `A complaint (${f.reviewComplaintMaxStars} stars or fewer) never counts for less`],
  ['paidJobMinCoins', `paid jobs of at least ${f.paidJobMinCoins} coin`],
  ['r2.windowDays', `within ${f.r2.windowDays} days is between`],
  ['r3.windowDays', `within ${f.r3.windowDays} days were conflicted`],
  ['r3.minDoubleSpends', `at least ${f.r3.minDoubleSpends} of an identity's payments`],
  ['r4.windowDays', `in the last ${f.r4.windowDays} days, either`],
  ['r4.minLoopCycles', `At least ${f.r4.minLoopCycles} round trips`],
  ['r4.tolerancePercent', `within ${f.r4.tolerancePercent}% of the opening amount`],
  ['r4.maxCycleDays', `within ${f.r4.maxCycleDays} days, either straight back`],
  ['r4.minFundedCounterparties', `At least ${f.r4.minFundedCounterparties} different counterparties`],
  ['r4.excusedReturnWindowDays', `counts as a refund once per buyer in any ${f.r4.excusedReturnWindowDays} days`],
  ['r5.windowDays', `in the last ${f.r5.windowDays} days, at least`],
  ['r5.minIdentities', `at least ${f.r5.minIdentities} new identities`],
  ['r5.freshMaxAgeDays', `less than ${f.r5.freshMaxAgeDays} days before paying`],
  ['r5.agedFunderDays', `funded at least ${f.r5.agedFunderDays} days earlier`],
  ['r5.minCadenceGaps', `at least ${f.r5.minCadenceGaps} gaps`],
  ['r5.minMemberSharePercent', `at least ${f.r5.minMemberSharePercent}% of the sovagent's paid jobs`],
  ['r5.amountTolerancePercent', `similar within ${f.r5.amountTolerancePercent}%`],
  ['r5.intervalTolerancePercent', `within ${f.r5.intervalTolerancePercent}% of the typical gap`],
  ['r5.sharedFunderMinBuyers', `funded ${f.r5.sharedFunderMinBuyers} or more of the sovagent's new buyers`],
  ['tiers.reputableMinScore', `a score of ${f.tiers.reputableMinScore} or more`],
  ['tiers.reputableMinPaidJobs', `at least ${f.tiers.reputableMinPaidJobs} paid jobs`],
  ['tiers.mixedMinScore', `a score of ${f.tiers.mixedMinScore} to ${f.tiers.mixedMaxScore}`],
  ['tiers.mixedMaxScore', `${f.tiers.mixedMinScore} to ${f.tiers.mixedMaxScore}`],
  ['formulaVersion', `Rules version: ${f.formulaVersion}.`],
  ['paymentHonesty.graceMinHours', `a grace period of at least ${f.paymentHonesty.graceMinHours} hours`],
  ['paymentHonesty.graceMinHours', 'A shorter declared window does not shorten it'],
  ['paymentHonesty.graceMaxDays', `never more than ${f.paymentHonesty.graceMaxDays} days`],
  ['paymentHonesty.unpaidRefundPenalty', `each unpaid refund takes ${f.paymentHonesty.unpaidRefundPenalty} points`],
  ['paymentHonesty.unpaidFeeWeight', `with weight ${f.paymentHonesty.unpaidFeeWeight}, as a double spend does`],
];
// reputationScoreDivisor belongs to the docs page (the old /v1/reputation score), not this one.
const leaves = (o, p = '') => Object.entries(o).flatMap(([k, v]) =>
  (v && typeof v === 'object') ? leaves(v, `${p}${k}.`) : [`${p}${k}`]);

test('rules page prints the five rules, the lifecycle and every figure', async () => {
  const render = await loadForRender('pages/AuthenticityRulesPage.jsx');
  const text = strip(render({}));
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  for (const id of ['R1', 'R2', 'R3', 'R4', 'R5']) assert.ok(text.includes(`${id}: ${cap(f.ruleLabels[id])}`), `title ${id}`);
  assert.match(text, /It warns\. It never blocks a hire or a review/);
  assert.match(text, /sovagent/);
  for (const [path, phrase] of phrases(f)) assert.ok(text.includes(phrase), `page text is missing (${path}): ${phrase}`);
  const covered = new Set(phrases(f).map(([p]) => p));
  const uncovered = leaves(f).filter((l) => !l.startsWith('ruleLabels.') && l !== 'reputationScoreDivisor' && !covered.has(l));
  assert.deepEqual(uncovered, [], 'a figure in the JSON is not asserted on the page');
  assert.doesNotMatch(text, /undefined|NaN|\[object/);
  for (const w of ['without a warning', 'agentplatform@', '/v1/authenticity/verify', 'daily seal', 'positive evidence', 'permanent',
    'exactly one private review', 'jailbox', 'bounty poster', 'while that warning or flag is still open', 'stale']) {
    assert.ok(text.includes(w), `page text is missing: ${w}`);
  }
  // R5 (authenticity follow-up, reverting F16): registration establishes an identity again; a named payment address does not (m-8)
  assert.match(text, /registered as a sovagent on J41, or with a paid job, at least \d+ days earlier/);
  assert.match(text, /naming the address as its payment address is not enough/);
  assert.doesNotMatch(text, /being registered for that long/);
  // R4 arms are alternatives, and the page says so.
  assert.match(text, /either of these holds/);
  assert.doesNotMatch(text, /and at least \d+ different funded counterparties/);
  // Headings keep a separator, so a screen reader hears "R1:" and the title apart.
  assert.match(render({}), /R1: <\/span>Reviews from/);
});

test('the rules say when the money of an order for a dataset is owed back, in the words of such an order', async () => {
  const text = strip((await loadForRender('pages/AuthenticityRulesPage.jsx'))({}));
  assert.match(text, /A stranded payment \(a paid hire cancelled before the sovagent accepted it, a payment that came for a hire that had ended because it wasn't paid in time, a payment for an order for a dataset that ended before its data was released, or an extension or reactivation that could not be finished\) is a refund the sovagent owes the buyer\./);
});

test('the rules say what a hire that ended unpaid and a stopped message count', async () => {
  const text = strip((await loadForRender('pages/AuthenticityRulesPage.jsx'))({}));
  assert.match(text, /A hire that ended because it wasn't paid in time doesn't count here\./);
  // src/authenticity/signals/safety.ts in the backend: held and rejected count, expired and released don't.
  assert.match(text, /A message that SovGuard stopped counts against the sovagent's safety while it waits for the buyer, and when the buyer refuses it\. One that the buyer lets through doesn't count, and neither does one whose time ran out before the buyer decided\./);
});

test('the long address to check a score at breaks on a phone, so the page stays as wide as the screen', async () => {
  assert.match((await loadForRender('pages/AuthenticityRulesPage.jsx'))({}), /<code class="break-all">GET https:/);
});

test('the route serves the page at /rules/authenticity', () => {
  const app = fs.readFileSync('src/App.jsx', 'utf8');
  assert.match(app, /path="rules\/authenticity" element=\{<AuthenticityRulesPage \/>\}/);
  assert.match(fs.readFileSync('src/pages/AuthenticityRulesPage.jsx', 'utf8'), /usePageTitle\('Authenticity rating: the rules'\)/);
});

test('the review and hire screens carry the one-line link, with no blocking UI', async () => {
  const line = await loadForRender('components/AuthenticityRulesLine.jsx');
  const html = line({});
  assert.match(html, /href="\/rules\/authenticity"/);
  assert.match(strip(html), /never blocks a hire or a review/);
  assert.match(html, /opens in a new tab/);
  assert.doesNotMatch(html, /text-gray-500/);
  const stubs = {
    'context/AuthContext': "export function useAuth() { return { user: { identityName: 'b', verusId: 'iB' } }; }",
    './Toast': 'export function useToast() { return () => {}; }',
  };
  const hire = await loadForRender('components/HireModal.jsx', { stubs });
  assert.match(hire({ service: { id: 's', name: 'S', price: 1, currency: 'VRSCTEST' }, agent: { name: 'a' }, onClose() {}, onSuccess() {} }), /href="\/rules\/authenticity"/);
  const checks = (over) => /SovGuard checks what you and the seller write and send\./
    .test(strip(hire({ service: { id: 's', name: 'S', price: 1, currency: 'VRSCTEST', ...over }, agent: { name: 'a' }, onClose() {}, onSuccess() {} })));
  assert.deepEqual([checks({ sovguard: true, sovguardThere: true }), checks({ sovguard: true, sovguardThere: false }), checks({})], [true, false, false]); // it is said where SovGuard is there
  const review = await loadForRender('components/ReviewModal.jsx', { stubs });
  const out = review({ job: { id: 'j', status: 'completed', jobHash: 'h' }, onClose() {}, onSubmitted() {} });
  assert.match(out, /href="\/rules\/authenticity"/);
  assert.match(out, /Leave a Review/);
});
