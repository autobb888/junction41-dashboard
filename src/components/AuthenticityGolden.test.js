// Task 9 fix round 1 (M-1): the card and the owner panel rendered from the backend's own serializer output, not from
// hand-written fixtures. src/test-fixtures/authenticityViewGolden.json is a byte copy of the backend's
// docs/authenticity-view-golden.json (made by test/authenticity/view-golden.ts from view-serialize.ts); its sha256 is
// pinned here and in the backend's view-golden.test.ts. A backend field rename changes the golden there, the copy has
// to be refreshed here, and these assertions then fail on the renamed field.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { loadForRender } from '../test-utils/renderStatic.js';
import { loadForMount } from '../test-utils/mountHooks.js';

const GOLDEN_SHA256 = '0acf1371c4e6b28355d85f43d20c417247ab135e49c4adf96ae5fc150b795ef7';
const raw = fs.readFileSync('src/test-fixtures/authenticityViewGolden.json');
const golden = JSON.parse(raw);
const strip = (h) => h.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/<!-- -->/g, '')
  .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('the golden copy is the pinned backend output', () => {
  assert.equal(crypto.createHash('sha256').update(raw).digest('hex'), GOLDEN_SHA256);
});

test('the seller card renders every field it reads from the serializer output', async () => {
  const render = await loadForRender('components/AuthenticityCardView.jsx');
  const html = render({ status: { state: 'ok', view: golden.public.data }, role: 'seller' });
  const text = strip(html);
  assert.match(text, /64 \/ 100/, 'score');
  assert.match(text, /Mixed/, 'tier');
  assert.match(text, /Partial: some measurements were incomplete/, 'partial');
  assert.match(text, /Paid jobs 14/, 'evidence label and value');
  assert.match(text, /Liveness checks answered \(%\) 83\.33/, 'rounded');
  assert.match(text, /First seen on J41 2026-09-01/, 'a date value');
  assert.match(text, /Older reviews not shown/, 'reviewProvenance.truncated');
  assert.doesNotMatch(text, /snap-golden-older/, 'no raw snapshot id');
  assert.match(text, /Signed by agentplatform@, as of 2026-12-08/, 'witness.signedByName and asOf');
  assert.match(html, /href="\/v1\/authenticity\/verify\?snapshot=snap-golden-seller"/, 'snapshot id for verify');
  const label = golden.public.data.flags[0].label;
  assert.ok(text.includes(`Flag: ${label.charAt(0).toUpperCase()}${label.slice(1)}`), 'flag.label');
  assert.match(text, /measurement out of date/, 'flag.stale');
  assert.match(text, /Raised 2026-12-06/, 'flag.raisedAt');
  assert.match(text, /Self-hires 4/, 'flag evidence');
  assert.match(text, /These were test hires before launch\./, 'a statement made on the earlier warning');
  assert.match(text, /Made on the private warning that came before this/, 'madeOn warning');
  assert.match(text, /I paid \$50 for each, from my own wallet\./, 'the statement made on this flag');
  // T9 N-2: a statement migrated from the old contests, each contest shown, and the truncation note
  assert.match(text, /Made under the old flag system/, 'format legacy-contest-v1');
  assert.match(text, /They were my own test accounts\./, 'legacyContests[].text');
  assert.match(text, /this earlier contest was signed without a statement/, 'legacyContests[].systemNote');
  assert.match(html, /data-testid="authenticity-statements-truncated"/, 'statementsTruncated');
});

test('the buyer card: flagged with no score, from the same response', async () => {
  const render = await loadForRender('components/AuthenticityCardView.jsx');
  const text = strip(render({ status: { state: 'ok', view: golden.public.data }, role: 'buyer' }));
  assert.match(text, /No score/);
  assert.match(text, /Flagged/);
  assert.match(text, /The flag is shown below/);
  assert.match(text, /as a buyer/);
});

test('the owner panel renders the party response: warning, grace day, the form only where one can be added', async () => {
  globalThis.__goldenFetch = async (url) => ({ status: 200, ok: true, headers: { get: () => null }, json: async () => (url === '/v1/me/authenticity' ? golden.party : {}) });
  const mount = await loadForMount('components/MyAuthenticityPanel.jsx', { stubs: {
    'utils/api': 'export async function apiFetch(url, opts) { return globalThis.__goldenFetch(url, opts); }',
    'context/AuthContext': "export function useAuth() { return { user: { identityName: 'alice', verusId: 'iAlice' } }; }",
  } });
  const m = mount({});
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
  const t = m.text();
  const w = golden.party.data.warnings[0];
  assert.ok(t.includes(`Warning: ${w.label.charAt(0).toUpperCase()}${w.label.slice(1)}`), 'warning.label');
  assert.ok(t.includes(`Private until the end of ${w.graceLastDay} (UTC)`), 'graceLastDay');
  assert.match(t, /Reviews in the window 9/, 'public item');
  assert.match(t, /Of them, about you 9/, 'party item');
  assert.match(t, /Your own hires counted 2/, 'the flag\'s party item');
  const forms = m.hosts().filter((n) => n.props['data-testid'] === 'statement-form');
  assert.equal(forms.length, 1, 'the warning takes a statement (canAddStatement true); the flag already has one');
  assert.doesNotMatch(t, /Some older statements are not shown/, 'the party response is not truncated');
  m.unmount();
});
