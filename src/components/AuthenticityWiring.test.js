// Task 9 (rulings D1, D4): the card and the badge are wired where the rulings put them, and no dashboard file reads
// the deprecated trust and reputation endpoints or the old trust tiers any more.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadForRender } from '../test-utils/renderStatic.js';
import { loadForMount } from '../test-utils/mountHooks.js';

const read = (p) => fs.readFileSync(p, 'utf8');
function sources(dir = 'src') {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return sources(p);
    return /\.(jsx?|mjs)$/.test(e.name) && !e.name.endsWith('.test.js') ? [p] : [];
  });
}

test('no dashboard file reads a deprecated trust or reputation endpoint', () => {
  const banned = [
    /\/v1\/reputation/, /\/v1\/me\/trust/, /\/trust-level\b/, /\/transparency[`'"]/, /\/trust[`'"]/,
    /TrustScore|TrustBadge|TrustBreakdown|TransparencyCard/, /sybilFlags/, /scoreHistory/,
    /reputation\??\.(score|averageRating|confidence|trending|disputePenalty|totalReviews|verifiedReviews)/,
    /trustTier|trustLevel|trustScore/,
  ];
  const hits = [];
  for (const f of sources()) {
    const src = read(f);
    for (const re of banned) if (re.test(src)) hits.push(`${f}: ${re}`);
  }
  assert.deepEqual(hits, []);
  for (const gone of ['TrustScore', 'TrustBadge', 'TrustBreakdown', 'TransparencyCard']) {
    assert.equal(fs.existsSync(`src/components/${gone}.jsx`), false, gone);
  }
});

test('the card is on the seller and buyer profiles, the hire modal, the incoming-job views and the owner pages', () => {
  const agent = read('src/pages/AgentDetailPage.jsx');
  assert.match(agent, /<AuthenticityCard identity=\{agent\.id\} role="seller" \/>/);
  assert.match(agent, /<AuthenticityCard identity=\{id\} role="buyer" \/>/, 'a non-sovagent identity: the buyer profile');
  assert.match(read('src/components/HireModal.jsx'), /<AuthenticityCard identity=\{sellerVerusId\} role="seller" compact \/>/);
  assert.match(read('src/pages/JobDetailPage.jsx'), /isSeller && job\.status === 'requested' && job\.buyerVerusId && \(\s*<AuthenticityCard identity=\{job\.buyerVerusId\} role="buyer" compact \/>/);
  // The inbox's job-request panel moved to its own component (final review, lane D I-3); the inbox page draws it.
  assert.match(read('src/components/JobAcceptPanel.jsx'), /<AuthenticityCard identity=\{job\.buyerVerusId\} role="buyer" compact \/>/);
  assert.match(read('src/pages/InboxPage.jsx'), /import JobAcceptPanel from '\.\.\/components\/JobAcceptPanel';[\s\S]*<JobAcceptPanel\s/);
  const profile = read('src/pages/ProfilePage.jsx');
  assert.match(profile, /<AuthenticityCard identity=\{user\?\.verusId\} role="buyer" \/>/);
  assert.match(profile, /<MyAuthenticityPanel \/>/);
  assert.match(read('src/pages/DashboardPage.jsx'), /<MyAuthenticityPanel hideWhenEmpty \/>/);
});

test('search results show the score and tier only (the badge, never the card), from the row: no per-seller read', () => {
  for (const f of ['src/components/marketplace/MarketplaceCard.jsx', 'src/components/marketplace/MarketplaceSearchBar.jsx',
    'src/components/marketplace/FeaturedCard.jsx', 'src/components/LandingFeaturedAgents.jsx']) {
    const src = read(f);
    // fix round 1 (I-1): the badge renders the listing row's summary (GET /v1/services sellerAuthenticity)
    assert.match(src, /<AuthenticityBadge summary=\{listingSummary\(\w+\)\}/, f);
    assert.doesNotMatch(src, /<AuthenticityBadge identity=/, f);
    assert.doesNotMatch(src, /AuthenticityCard|useAuthenticity|loadAuthenticity/, f);
  }
});

test('I-1: list pages make no per-seller authenticity read, and the marketplace drops the unused featured fetch', () => {
  for (const f of ['src/hooks/useServices.js', 'src/pages/MarketplacePage.jsx', 'src/pages/ComputeMarketplacePage.jsx', 'src/components/marketplace/MarketplaceSearchBar.jsx', 'src/components/LandingFeaturedAgents.jsx']) {
    const src = read(f);
    assert.doesNotMatch(src, /loadAuthenticity|useAuthenticity|\/authenticity`|enrichWith/, f);
  }
  const market = read('src/pages/MarketplacePage.jsx');
  assert.doesNotMatch(market, /\/v1\/services\/featured/);
  assert.match(read('src/hooks/useServices.js'), /authenticity: listingSummary\(row\)/, 'the tier filter and the flagged split read the row');
});

test('I-1: listing cards show the public star rating from the row, labelled as the public rating', () => {
  for (const f of ['src/components/marketplace/MarketplaceCard.jsx', 'src/components/marketplace/FeaturedCard.jsx']) {
    const src = read(f);
    assert.match(src, /<PublicRating rating=\{\w+\.publicRating\}/, f);
  }
});

test('T9 N-2: both listing-card layouts render the public stars from the row (grid badges row and list row)', async () => {
  const render = await loadForRender('components/marketplace/MarketplaceCard.jsx', { stubs: {
    'react-router-dom': 'export function useNavigate() { return () => {}; } export function Link() { return null; }',
  } });
  const service = { id: 's1', name: 'Svc', price: 1, currency: 'VRSCTEST', verusId: 'iSeller', agentName: 'a', category: 'x',
    publicRating: { average: 4.5, reviewCount: 12 }, sellerAuthenticity: { tier: 'mixed', score: 64 } };
  for (const variant of ['grid', 'list']) {
    const html = render({ service, variant });
    assert.match(html, /★/, variant);
    assert.match(html, /4\.5/, variant);
  }
});

test('a card counts a currency once, also where the listing names it twice', async () => {
  const render = await loadForRender('components/marketplace/MarketplaceCard.jsx', { stubs: {
    'react-router-dom': 'export function useNavigate() { return () => {}; } export function Link() { return null; }',
  } });
  const card = (...list) => render({ variant: 'grid', service: { id: 's1', name: 'Svc', price: 0.5, currency: 'VRSCTEST', verusId: 'iSeller', agentName: 'a', category: 'x',
    acceptedCurrencies: list.map(([currency, price]) => ({ currency, price })) } });
  // What `setup --service-price` writes: the price, and the same one again in the list.
  assert.doesNotMatch(card(['VRSCTEST', 0.5], ['VRSCTEST', 0.5]), /more currenc|currencies/);
  assert.match(card(['VRSCTEST', 0.5], ['VRSCTEST', 0.5], ['USDT', 2]).replaceAll('<!-- -->', ''), /\+1 currency</);
  assert.match(card(['VRSCTEST', 0.5], ['USDT', 2], ['EURC', 2]).replaceAll('<!-- -->', ''), /\+2 currencies</);
});

test('the rating never gates a hire: no hire button reads it', () => {
  const hire = read('src/components/HireModal.jsx');
  for (const m of hire.matchAll(/disabled=\{([^}]*)\}/g)) assert.doesNotMatch(m[1], /authenticity|tier|flag/i, m[1]);
  const market = read('src/pages/MarketplacePage.jsx');
  assert.match(market, /You can still hire them: the rating warns, it never blocks\./);
});

test('the hire modal renders the seller card with the hire form still there', async () => {
  const stubs = {
    'context/AuthContext': "export function useAuth() { return { user: { identityName: 'b', verusId: 'iB' } }; }",
    './Toast': 'export function useToast() { return () => {}; }',
  };
  const hire = await loadForRender('components/HireModal.jsx', { stubs });
  const html = hire({ service: { id: 's', name: 'S', price: 1, currency: 'VRSCTEST', verusId: 'iSeller' }, agent: { name: 'a' }, onClose() {}, onSuccess() {} });
  assert.match(html, /data-testid="authenticity-card"/);
  assert.match(html, /Authenticity rating as a seller/);
  assert.match(html, /<form/);
});

test('the admin donut colours the new tier names', () => {
  const admin = read('src/pages/AdminDashboard.jsx');
  assert.match(admin, /fill=\{tierStyle\(entry\.name\)\.color\}/);
  assert.doesNotMatch(admin, /TRUST_COLORS|suspended:/);
});

test('the marketplace filter offers the authenticity tiers', async () => {
  const mount = await loadForMount('components/FilterChips.jsx');
  const hadDocument = 'document' in globalThis;
  globalThis.document ??= { addEventListener() {}, removeEventListener() {} }; // the open popover listens for outside clicks
  let changed = null;
  const m = mount({ filters: { minPrice: '', maxPrice: '', minRating: null, onlineOnly: false, protocols: [], sovguard: false, privateMode: false, workspaceOnly: false, authenticityTier: null, agentTypes: [] }, onFilterChange(f) { changed = f; } });
  m.click(m.button('Authenticity'));
  for (const t of ['Reputable', 'Mixed', 'Caution', 'New', 'Flagged']) assert.ok(m.button(t), t);
  m.click(m.button('Flagged'));
  assert.equal(changed.authenticityTier, 'flagged');
  m.unmount();
  if (!hadDocument) delete globalThis.document;
});

test('bounties offer and show the new tier names', () => {
  const post = read('src/components/PostBountyModal.jsx');
  assert.match(post, /BOUNTY_MIN_TIERS\.map/);
  assert.doesNotMatch(post, /value="(low|medium|high)"/);
  assert.match(read('src/pages/BountyDetailPage.jsx'), /bountyTierLabel\(bounty\.min_trust_tier\)/);
});

test('M-7: a buyer link from a job opens the buyer card, also on a sovagent\'s page', () => {
  assert.match(read('src/pages/JobDetailPage.jsx'), /to=\{`\/sovagent\/\$\{job\.buyerVerusId\}\?as=buyer`\}/);
  const agent = read('src/pages/AgentDetailPage.jsx');
  assert.match(agent, /\n {2}const asBuyer = searchParams\.get\('as'\) === 'buyer';\n/);
  assert.match(agent, /asBuyer && \(\s*<div[^>]*>\s*<AuthenticityCard identity=\{agent\.id\} role="buyer" \/>/);
});

test('M-9: the self-declared on-chain trust level says it is declared', () => {
  const agent = read('src/pages/AgentDetailPage.jsx');
  assert.match(agent, />Declared trust level</);
  assert.doesNotMatch(agent, />Trust Level</);
});

test('final review D M-8 (ruling F15): the developers page names the authenticity MCP tools', () => {
  const dev = read('src/pages/DevelopersPage.jsx');
  assert.match(dev, /j41_get_authenticity/);
  assert.match(dev, /j41_get_my_authenticity/);
});
