import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadForRender } from '../test-utils/renderStatic.js';

// Task 8 of the authenticity-rating plan. Render the page and check its own text, not just that it
// builds: every number printed must be the one in the formula figures copy, and the route and the two
// warning lines must be wired.
const figures = JSON.parse(fs.readFileSync('src/config/authenticityRulesFigures.json', 'utf8'));
const strip = (h) => h.replace(/&#x27;/g, "'").replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('rules page prints the five rules, the lifecycle and every formula number', async () => {
  const render = await loadForRender('pages/AuthenticityRulesPage.jsx');
  const text = strip(render({}));
  for (const id of ['R1', 'R2', 'R3', 'R4', 'R5']) assert.match(text, new RegExp(`${id} `), id);
  assert.match(text, /It warns\. It never blocks/);
  assert.match(text, /sovagent/);
  const f = figures;
  const expects = [
    `last ${f.r1.windowDays} days, at least ${f.r1.minFundedReviewers}`,
    `at least ${f.r1.minTotalReviews} reviews`,
    `at least ${f.r1.minFractionPercent}% of them`,
    `within ${f.r2.windowDays} days`,
    `at least ${f.r3.minDoubleSpends} of an identity's payments within ${f.r3.windowDays} days`,
    `last ${f.r4.windowDays} days`,
    `within ${f.r4.tolerancePercent}% of the opening amount`,
    `within ${f.r4.maxCycleDays} days`,
    `at least ${f.r4.minLoopCycles} such closed loops`,
    `last ${f.r5.windowDays} days, at least ${f.r5.minIdentities} new identities`,
    `${f.r5.minIdentities} or more new, privately funded customers`,
    `${f.graceDays} to ${f.graceDays + 1} days from the day the notice was delivered`,
    `within ${f.warningLookbackDays} days of a warning lapsing`,
    `${f.r2ClearQuietDays} quiet days`,
    `score of ${f.tiers.reputableMinScore} or more and at least ${f.tiers.reputableMinPaidJobs} paid jobs`,
    `score below ${f.tiers.mixedMinScore}`,
  ];
  for (const e of expects) assert.ok(text.includes(e), `page text is missing: ${e}`);
  for (const w of ['without a warning', 'agentplatform@', '/v1/authenticity/verify', 'daily seal', 'positive evidence', 'permanent']) {
    assert.ok(text.includes(w), `page text is missing: ${w}`);
  }
});

test('the route serves the page at /rules/authenticity', () => {
  const app = fs.readFileSync('src/App.jsx', 'utf8');
  assert.match(app, /path="rules\/authenticity" element=\{<AuthenticityRulesPage \/>\}/);
});

test('the review and hire screens carry the one-line link, with no blocking UI', async () => {
  const line = await loadForRender('components/AuthenticityRulesLine.jsx');
  const html = line({});
  assert.match(html, /href="\/rules\/authenticity"/);
  assert.match(strip(html), /never block a hire or a review/);
  for (const file of ['src/components/HireModal.jsx', 'src/components/ReviewModal.jsx']) {
    assert.match(fs.readFileSync(file, 'utf8'), /<AuthenticityRulesLine \/>/, file);
  }
  const hire = await loadForRender('components/HireModal.jsx', {
    stubs: {
      'context/AuthContext': "export function useAuth() { return { user: { identityName: 'b', verusId: 'iB' } }; }",
      './Toast': 'export function useToast() { return () => {}; }',
    },
  });
  assert.match(hire({ service: { id: 's', name: 'S', price: 1, currency: 'VRSCTEST' }, agent: { name: 'a' }, onClose() {}, onSuccess() {} }), /href="\/rules\/authenticity"/);
});
