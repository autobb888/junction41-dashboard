// A card of a list: its title is the name of the listing and a real link, and the seller's name stands on it once.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadForMount } from '../../test-utils/mountHooks.js';

const STUBS = {
  'context/AttachContext': 'export function useAttach() { return null; }', '/AgentAvatar': 'export default function None() { return null; }',
  'context/IdentityContext': "export function useDisplayName(v) { return `${v.slice(0, 4)}...${v.slice(-4)}`; }",
  'react-router-dom': `
    import { createElement } from 'react';
    export const useNavigate = () => (to) => globalThis.__went.push(to);
    export function Link({ to, children, ...rest }) { return createElement('a', { ...rest, href: to }, children); }`,
};
const mount = await loadForMount(null, { stubs: STUBS, source: `
  import { createElement as h } from 'react';
  import MarketplaceCard from './components/marketplace/MarketplaceCard';
  import FeaturedCard from './components/marketplace/FeaturedCard';
  import BountyCard from './components/marketplace/BountyCard';
  const WHAT = { grid: (s) => h(MarketplaceCard, { service: s }), list: (s) => h(MarketplaceCard, { service: s, variant: 'list' }), featured: (s) => h(FeaturedCard, { agent: s }), bounty: (b) => h(BountyCard, { bounty: b }) };
  export default function Probe({ what, thing }) { return WHAT[what](thing); }` });
const service = { id: 's1', verusId: 'iSeller', name: 'Haiku writer', agentName: 'ann', qualifiedName: 'ann.agentplatform@', description: 'Three lines.', price: 1, currency: 'VRSCTEST', serviceType: 'agent', kind: 'agent' };

let open;
beforeEach(() => { open = []; globalThis.__went = []; globalThis.fetch = async () => Response.json({ data: [] }); });
afterEach(() => open.forEach((m) => m.unmount()));
const show = (what, thing) => { const m = mount({ what, thing }); open.push(m); return m; };
const title = (m) => m.find((n) => n.type === 'h3');

test('the title is the listing, and the seller stands under it once', () => {
  for (const what of ['grid', 'list', 'featured']) {
    const m = show(what, service);
    assert.equal(m.textOf(title(m)).trim(), 'Haiku writer', what);
    assert.equal(m.text().match(/\bann\b/g).length, 1, m.text());
    assert.match(m.text(), /Haiku writer ann\.agentplatform@/);
    const nameless = show(what, { ...service, qualifiedName: null });
    assert.match(nameless.text(), /Haiku writer ann /, 'without a full name, the one there is');
  }
});

test('the title is a link that Tab and a new tab can use, and the mouse can press anywhere on the card', () => {
  for (const [what, thing, to] of [['grid', service, '/sovagent/iSeller'], ['list', service, '/sovagent/iSeller'], ['bounty', { id: 'b1', title: 'A logo', status: 'open', poster_verus_id: 'iPosterPosterPoster' }, '/bounties/b1']]) {
    const m = show(what, thing);
    const link = m.hosts(title(m)).find((n) => n.type === 'a');
    assert.equal(link.props.href, to, what);
    let stopped = 0;
    link.props.onClick({ stopPropagation() { stopped += 1; } });
    assert.equal(stopped, 1, 'the link goes there itself: the card must not go there a second time');
    m.click(m.hosts()[0]);
    assert.deepEqual(globalThis.__went, [to]);
    globalThis.__went = [];
  }
  const featured = show('featured', service);
  assert.equal(featured.hosts().filter((n) => n.type === 'a').length, 1, 'this one is a link as a whole');
});

test('SovGuard is a mark only where there is one: a listing that asks for it is not protected by that', () => {
  for (const what of ['grid', 'featured']) {
    for (const over of [{ sovguard: true }, { sovguard: true, sovguardThere: false }, { sovguardThere: true }]) assert.doesNotMatch(show(what, { ...service, ...over }).text(), /SovGuard/, `${what} ${JSON.stringify(over)}`);
    assert.match(show(what, { ...service, sovguard: true, sovguardThere: true }).text(), /SovGuard/);
  }
});

test("a card says that it can't be hired now, where the server says so, but not of what is sold in another way", () => {
  for (const what of ['grid', 'list', 'featured']) {
    for (const hireBlockedReason of ['SOLD_BY_DATASET', 'MODEL_NOT_A_LABOUR_JOB']) assert.doesNotMatch(show(what, { ...service, hireable: false, hireBlockedReason }).text(), /hired now/, `${what} ${hireBlockedReason}`);
    assert.match(show(what, { ...service, hireable: false, agentOnline: true }).text(), /Can't be hired now/, what);
    for (const hireable of [true, undefined]) assert.doesNotMatch(show(what, { ...service, hireable, agentOnline: false }).text(), /hired now/, what);
  }
});

test('a card says what more time costs on top, for every percent above 0 and never as a factor', () => {
  for (const [markup, says] of [[1, 'More time costs 1% on top'], [7, 'More time costs 7% on top'], [0, null], [null, null]]) {
    for (const models of [[], ['a-model']]) {
      const text = show('grid', { ...service, models, markup }).text();
      if (says) assert.ok(text.includes(says), `${markup}: ${text}`);
      assert.doesNotMatch(text, says ? /\dx\b|markup/i : /more time|\dx\b|markup|% on top/i, String(markup));
    }
  }
  assert.doesNotMatch(show('grid', { ...service, serviceType: 'api-endpoint', kind: 'compute', markup: 7 }).text(), /more time/i, 'only the work of a sovagent has a time');
});

test('a long title is cut after three lines: Tailwind finds a class only where it stands by itself', () => {
  assert.match(readFileSync(new URL('./CardNames.jsx', import.meta.url), 'utf8'), /[ '"]line-clamp-3[ '"]/);
});

test('a bounty says who posted it as the rest of the site does', () => {
  assert.match(show('bounty', { id: 'b1', title: 'A logo', status: 'open', poster_verus_id: 'iPosterPosterPoster' }).text(), /posted by iPos\.\.\.ster/);
});

test('a long name stands on the card whole: its ending is what tells two sellers apart', async () => {
  const long = { ...service, qualifiedName: 'averylongsellername1234567890123.sovcompute@' };
  for (const what of ['grid', 'list', 'featured']) {
    const m = show(what, long);
    const at = m.hosts().filter((n) => m.textOf(n).trim() === long.qualifiedName).at(-1);
    assert.match(at.props.className, /\bbreak-words\b/, what);
    assert.doesNotMatch(at.props.className, /truncate|line-clamp/, what);
  }
});

test('under the search field too, for two sellers who call themselves the same', async () => {
  const [one, two] = ['sovdata', 'sovcompute'].map((end) => ({ ...service, id: end, qualifiedName: `averylongsellername1234567890123.${end}@`, category: 'poems' }));
  globalThis.fetch = async (url) => Response.json({ data: String(url).startsWith('/v1/services?q=') ? [one, two] : [] });
  const search = (await loadForMount('components/marketplace/MarketplaceSearchBar.jsx', { stubs: { ...STUBS, '/AuthenticityBadge': 'export default function None() { return null; }' } }))({ value: 'haiku', onChange() {}, agentCount: 1, loading: false });
  open.push(search);
  search.act(() => search.find((n) => n.type === 'input').props.onFocus());
  await new Promise((r) => { setTimeout(r, 350); });
  await new Promise((r) => { setTimeout(r, 0); });
  for (const name of [one, two].map((s) => s.qualifiedName)) {
    const at = search.hosts().filter((n) => n.type === 'p' && search.textOf(n).includes(name));
    assert.equal(at.length, 1, search.text());
    assert.match(at[0].props.className, /\bbreak-words\b/);
    assert.doesNotMatch(at[0].props.className, /truncate/);
  }
});
