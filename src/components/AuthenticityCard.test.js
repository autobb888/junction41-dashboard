// Task 9 (rulings D1, D2, D5): the authenticity score card's states, rendered and read as text, plus the fetch
// wrapper's 503 retry and the search-result badge (score and tier only).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadForRender } from '../test-utils/renderStatic.js';
import { loadForMount } from '../test-utils/mountHooks.js';

const f = JSON.parse(fs.readFileSync('src/config/authenticityRulesFigures.json', 'utf8'));
const strip = (h) => h.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/<!-- -->/g, '')
  .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

const snap = (extra = {}) => ({
  id: 's1', identity: 'iSeller', role: 'seller', formulaVersion: 'v1', score: 72, tier: 'mixed', partial: false,
  evidence: [
    { key: 'activity.paidJobs', label: 'Paid jobs', value: 12, audience: 'public' },
    { key: 'reviewProvenance.truncated', label: 'Only the most recent reviews were read', value: false, audience: 'public' },
  ],
  asOf: '2026-12-09T00:00:00.000Z', ...extra,
});
const flag = (extra = {}) => ({
  id: 'f1', ruleId: 'R1_shared_funder', label: 'reviews from several accounts funded by one wallet',
  raisedAt: '2026-12-01T00:00:00.000Z', lastConfirmedAt: '2026-12-08T00:00:00.000Z', stale: false,
  evidenceAtRaise: [], evidenceDigestAtRaise: 'a'.repeat(64),
  evidence: [{ key: 'r1.fundedReviewers', label: 'Reviewers funded by one wallet', value: 3, audience: 'public' }],
  statements: [], ...extra,
});
const view = (extra = {}) => ({ identity: 'iSeller', seller: snap(), buyer: null, flags: [], rulesUrl: 'x', historyUrl: 'y', statementsTruncated: false, ...extra });

let render;
const card = async (status, props = {}) => {
  render ??= await loadForRender('components/AuthenticityCardView.jsx');
  const html = render({ status, role: 'seller', ...props });
  return { html, text: strip(html) };
};

test('loading: says so, and nothing else', async () => {
  const { text, html } = await card({ state: 'loading' });
  assert.match(text, /Loading the authenticity rating/);
  assert.match(html, /data-state="loading"/);
  assert.doesNotMatch(text, /New|Unavailable|Retry/i);
});

test('none (404 / no snapshot): the new tier with the Task 8 wording', async () => {
  for (const status of [{ state: 'none' }, { state: 'ok', view: view({ seller: null }) }]) {
    const { text } = await card(status);
    assert.match(text, /New: little evidence yet\. Too little evidence to score\. A score needs paid-job activity plus at least one other measured area\./);
    assert.doesNotMatch(text, /\d+ \/ 100/);
  }
});

test('503: a neutral "temporarily unavailable" with a retry, never a rating', async () => {
  const { text, html } = await card({ state: 'unavailable', retryAfterMs: 5000, waiting: false });
  assert.match(text, /Rating temporarily unavailable/);
  assert.match(text, /This is not a rating/);
  assert.match(text, /Retry/);
  assert.doesNotMatch(text, /Flagged|Caution|New: little|\/ 100|No score/);
  assert.doesNotMatch(html, /authenticity-tier/);
  const waiting = await card({ state: 'unavailable', retryAfterMs: 5000, waiting: true });
  assert.match(waiting.text, /Retrying shortly/);
  // M-4: aria-disabled, not disabled, so keyboard focus stays on the button while it waits
  assert.match(waiting.html, /aria-disabled="true"/);
  assert.doesNotMatch(waiting.html, /disabled=""/);
  // M-4: the change to this state is announced
  assert.match(html, /role="status"/);
});

test('M-6: a rate limit and a server error say so, not "check your connection"', async () => {
  const busy = await card({ state: 'unavailable', reason: 'busy', retryAfterMs: 30000, waiting: false });
  assert.match(busy.text, /Too many requests just now/);
  assert.doesNotMatch(busy.text, /connection/);
  const server = await card({ state: 'error', reason: 'server' });
  assert.match(server.text, /The server could not answer/);
  assert.doesNotMatch(server.text, /connection/);
  assert.match(server.html, /role="status"/);
  const net = await card({ state: 'error', reason: 'network' });
  assert.match(net.text, /Check your connection/);
});

test('M-1: the no-score note is only for a flagged snapshot (a new one has no flag to point at)', async () => {
  for (const tier of ['new', 'caution', 'mixed']) {
    const { text, html } = await card({ state: 'ok', view: view({ seller: snap({ tier, score: null }) }) });
    assert.doesNotMatch(text, /The flag is shown below/, tier);
    assert.doesNotMatch(html, /authenticity-noscore-note/, tier);
  }
});

test('M-3: the signer is the witness\'s, with a link to verify the snapshot', async () => {
  const witness = { schemaVersion: 1, signedBy: 'iP', signedByName: 'platformsigner@', signature: 'x', signatureHeight: 1, algorithm: 'verusid-signdata-sha256' };
  const { text, html } = await card({ state: 'ok', view: view({ seller: snap({ id: 'snap-9', witness }) }) });
  assert.match(text, /Signed by platformsigner@, as of 2026-12-09/);
  assert.doesNotMatch(text, /agentplatform@/);
  assert.match(html, /href="\/v1\/authenticity\/verify\?snapshot=snap-9"/);
  // No witness: no signer claim at all.
  const bare = await card({ state: 'ok', view: view() });
  assert.doesNotMatch(bare.text, /Signed by/);
  assert.match(bare.text, /As of 2026-12-09/);
  // ...and no verify link either: a link with no signer would invite checking a claim the card doesn't make (T9 N-2)
  assert.doesNotMatch(bare.html, /Verify the signature|\/v1\/authenticity\/verify/);
});

test('network error: says it could not load, with a retry, never a rating', async () => {
  const { text, html } = await card({ state: 'error' });
  assert.match(text, /Couldn't load the authenticity rating/);
  assert.match(text, /Retry/);
  assert.doesNotMatch(html, /authenticity-tier/);
});

test('a scored snapshot: score, tier, tier copy from the figures, evidence, signer and the rules link', async () => {
  const { text, html } = await card({ state: 'ok', view: view() });
  assert.match(text, /72 \/ 100/);
  assert.match(text, /Mixed/);
  assert.ok(text.includes(`A score of ${f.tiers.mixedMinScore} to ${f.tiers.mixedMaxScore}.`));
  const high = await card({ state: 'ok', view: view({ seller: snap({ score: f.tiers.reputableMinScore, tier: 'mixed' }) }) });
  assert.ok(high.text.includes(`A high score, but fewer than ${f.tiers.reputableMinPaidJobs} paid jobs so far.`), high.text);
  assert.match(text, /Paid jobs 12/);
  assert.doesNotMatch(text, /older reviews not shown/, 'truncated false says nothing');
  assert.doesNotMatch(text, /Partial:/);
  assert.match(text, /s of 2026-12-09/);
  assert.match(text, /never blocks a hire or a review/);
  assert.match(html, /href="\/rules\/authenticity"/);
  assert.match(text, /as a seller/);
});

test('partial and truncated evidence carry their notes', async () => {
  const s = snap({ partial: true, evidence: [{ key: 'reviewProvenance.truncated', label: 'Only the most recent reviews were read', value: true, audience: 'public' }] });
  const { text } = await card({ state: 'ok', view: view({ seller: s }) });
  assert.match(text, /Partial: some measurements were incomplete/);
  assert.match(text, /Older reviews not shown/);
});

test('flagged with no score: no number, the flag and its evidence shown', async () => {
  const { text, html } = await card({ state: 'ok', view: view({ seller: snap({ tier: 'flagged', score: null }), flags: [flag()] }) });
  assert.doesNotMatch(text, /\/ 100/);
  assert.match(text, /No score/);
  assert.match(text, /too little evidence for one\. The flag is shown below/);
  assert.match(text, /Flag: Reviews from several accounts funded by one wallet/);
  assert.match(text, /Reviewers funded by one wallet 3/);
  assert.match(text, /Raised 2026-12-01/);
  assert.doesNotMatch(text, /measurement out of date/);
  assert.match(html, /data-testid="authenticity-noscore-note"/);
});

test('flagged with a score keeps the score; a stale flag reads "measurement out of date"', async () => {
  const { text } = await card({ state: 'ok', view: view({ seller: snap({ tier: 'flagged', score: 64 }), flags: [flag({ stale: true })] }) });
  assert.match(text, /64 \/ 100/);
  assert.doesNotMatch(text, /The flag is shown below/);
  assert.match(text, /measurement out of date/);
});

test('statements show beside their flag, with where they were made, and the cap note', async () => {
  const st = [
    { targetKind: 'warning', targetId: 'w1', madeOn: 'warning', format: 'v1', text: 'These are my real customers.', signedAt: '2026-11-28T00:00:00.000Z', signedBy: 'iSeller', signature: 's', evidenceDigest: null, signedMessage: null, legacyContests: null },
    { targetKind: 'warning', targetId: 'w0', madeOn: 'warning', format: 'legacy-contest-v1', text: 'old', signedAt: '2026-10-01T00:00:00.000Z', signedBy: 'iSeller', signature: 's', evidenceDigest: null, signedMessage: null,
      legacyContests: [{ text: 'An old contest.', systemNote: null }, { text: null, systemNote: '[J41 note: this earlier contest was signed without a statement]' }] },
  ];
  const { text } = await card({ state: 'ok', view: view({ seller: snap({ tier: 'flagged' }), flags: [flag({ statements: st })], statementsTruncated: true }) });
  assert.match(text, /These are my real customers\./);
  assert.match(text, /signed 2026-11-28/);
  assert.match(text, /Made on the private warning that came before this/);
  assert.match(text, /Made under the old flag system/);
  assert.match(text, /An old contest\./);
  assert.match(text, /\[J41 note: this earlier contest was signed without a statement\]/);
  assert.match(text, /Some older statements are not shown/);
});

test('the buyer role reads the buyer snapshot', async () => {
  const { text } = await card({ state: 'ok', view: view({ buyer: snap({ role: 'buyer', score: 91, tier: 'reputable' }) }) }, { role: 'buyer' });
  assert.match(text, /91 \/ 100/);
  assert.match(text, /Reputable/);
  assert.match(text, /as a buyer/);
});

test('the card has no control that could block a hire or a review', async () => {
  for (const status of [{ state: 'ok', view: view({ seller: snap({ tier: 'flagged' }), flags: [flag()] }) }, { state: 'none' }]) {
    const { html } = await card(status);
    assert.doesNotMatch(html, /<button/, 'only the outage states carry a (retry) button');
    assert.doesNotMatch(html, /<form/);
  }
});

// ── The fetch wrapper: 503 → retry honouring Retry-After ─────────────────────────────────────────────────────────
const flush = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
const API_STUB = { 'utils/api': 'export async function apiFetch(url, opts) { return globalThis.__authFetch(url, opts); }' };
const resp = (status, body, headers = {}) => ({ status, ok: status >= 200 && status < 300, headers: { get: (k) => headers[k.toLowerCase()] ?? null }, json: async () => body });

test('AuthenticityCard: a 503 shows unavailable, and Retry waits out Retry-After before asking again', async () => {
  const calls = [];
  let next = () => resp(503, { error: { code: 'IDENTITY_LOOKUP_UNAVAILABLE' } }, { 'retry-after': '1' });
  globalThis.__authFetch = async (url) => { calls.push(url); return next(); };
  const mount = await loadForMount('components/AuthenticityCard.jsx', { stubs: API_STUB });
  const m = mount({ identity: 'seller@', role: 'seller' });
  assert.match(m.text(), /Loading/);
  await flush();
  assert.match(m.text(), /Rating temporarily unavailable/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0], '/v1/identity/seller%40/authenticity');

  next = () => resp(200, { data: view() });
  m.click(m.button('Retry'));
  await flush();
  assert.equal(calls.length, 1, 'no second request before Retry-After has passed');
  assert.match(m.text(), /Retrying shortly/);
  await new Promise((r) => setTimeout(r, 1100));
  await flush();
  assert.equal(calls.length, 2);
  assert.match(m.text(), /72 \/ 100/);
  m.unmount();
});

test('AuthenticityCard: a network failure is an error state with a retry that asks at once', async () => {
  const calls = [];
  let fail = true;
  globalThis.__authFetch = async (url) => { calls.push(url); if (fail) throw new TypeError('offline'); return resp(404, {}); };
  const mount = await loadForMount('components/AuthenticityCard.jsx', { stubs: API_STUB });
  const m = mount({ identity: 'iX', role: 'buyer' });
  await flush();
  assert.match(m.text(), /Couldn't load the authenticity rating/);
  fail = false;
  m.click(m.button('Retry'));
  await flush();
  assert.equal(calls.length, 2);
  assert.match(m.text(), /New: little evidence yet/);
  m.unmount();
});

test('AuthenticityBadge: score and tier only; nothing while loading or when the rating cannot be read', async () => {
  globalThis.__authFetch = async () => resp(200, { data: view({ seller: snap({ score: 88.4, tier: 'reputable' }) }) });
  const mount = await loadForMount('components/AuthenticityBadge.jsx', { stubs: API_STUB });
  const m = mount({ identity: 'iS' });
  assert.equal(m.text(), '');
  await flush();
  assert.equal(m.text(), '88 · Reputable');
  m.unmount();

  globalThis.__authFetch = async () => resp(503, {}, { 'retry-after': '5' });
  const mount2 = await loadForMount('components/AuthenticityBadge.jsx', { stubs: API_STUB });
  const m2 = mount2({ identity: 'iS' });
  await flush();
  assert.equal(m2.text(), '', 'an outage shows nothing, never a tier');
  m2.unmount();

  globalThis.__authFetch = async () => resp(404, {});
  const mount3 = await loadForMount('components/AuthenticityBadge.jsx', { stubs: API_STUB });
  const m3 = mount3({ identity: 'iS' });
  await flush();
  assert.equal(m3.text(), 'New');
  m3.unmount();
});

test('M-2: no identity renders nothing and asks nothing (never a "New" claim)', async () => {
  const calls = [];
  globalThis.__authFetch = async (url) => { calls.push(url); return resp(404, {}); };
  for (const comp of ['components/AuthenticityCard.jsx', 'components/AuthenticityBadge.jsx']) {
    const mount = await loadForMount(comp, { stubs: API_STUB });
    const m = mount({ identity: undefined, role: 'seller' });
    await flush();
    assert.equal(m.text(), '', comp);
    m.unmount();
  }
  assert.equal(calls.length, 0);
});

test('I-1: the per-identity read never sleeps on a 429: it asks without retries and shows "too many requests" at once', async () => {
  const seen = [];
  globalThis.__authFetch = async (url, opts) => { seen.push(opts); return resp(429, {}, { 'retry-after': '60' }); };
  const mount = await loadForMount('components/AuthenticityCard.jsx', { stubs: API_STUB });
  const m = mount({ identity: 'iBusy', role: 'seller' });
  await flush();
  assert.equal(seen.length, 1);
  assert.equal(seen[0] && seen[0].retry429, false);
  assert.match(m.text(), /Too many requests just now/);
  m.unmount();
});

test('I-1: a listing badge renders from the row\'s summary and reads nothing', async () => {
  const calls = [];
  globalThis.__authFetch = async (url) => { calls.push(url); return resp(404, {}); };
  const mount = await loadForMount('components/AuthenticityBadge.jsx', { stubs: API_STUB });
  const m = mount({ identity: 'iS', summary: { tier: 'mixed', score: 64.25 } });
  await flush();
  assert.equal(m.text(), '64 · Mixed');
  m.unmount();
  const m2 = mount({ identity: 'iS', summary: null });
  await flush();
  assert.equal(m2.text(), '', 'no summary on the row: nothing, and no fetch to make up for it');
  m2.unmount();
  assert.equal(calls.length, 0);
});
