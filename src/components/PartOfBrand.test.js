// "Part of a brand": the name a brand gives itself never stands without its VerusID, and it stands wherever a seller is shown.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { FOUR_KINDS } from '../test-utils/datasetKinds.js';
import { skillForSale } from '../test-utils/skills.js';
import { card, HARBOUR, listing, PILOT } from '../test-utils/brands.js';
import { testId } from '../test-utils/payCodes.js';

const none = 'export default function Stub() { return null; }';
const mount = await loadForMount(null, {
  stubs: {
    'context/AuthContext': 'export function useAuth() { return { user: null, requireAuth() {} }; }', 'context/AttachContext': 'export function useAttach() { return null; }',
    'context/IdentityContext': 'export function useDisplayName(v) { return v; }', '/AgentAvatar': none, '/ResolvedId': none,
    'react-router-dom': "import { createElement } from 'react'; export const useNavigate = () => (to) => globalThis.__went.push(to); export const useLocation = () => ({ pathname: '/' }); export function Link(p) { return createElement('a', { href: p.to, onClick: p.onClick }, p.children); }",
  },
  source: `
    import { createElement as h, Fragment } from 'react';
    import PartOfBrand from './components/PartOfBrand';
    import MarketplaceCard from './components/marketplace/MarketplaceCard';
    import FeaturedCard from './components/marketplace/FeaturedCard';
    import DatasetCard from './components/datasets/DatasetCard';
    import SkillCard from './components/skills/SkillCard';
    export default function Probe({ line, service, dataset, skill }) { return h(Fragment, null,
      line && h('i', { id: 'line' }, h(PartOfBrand, line)),
      service && h(Fragment, null, h('i', { id: 'grid' }, h(MarketplaceCard, { service })), h('i', { id: 'list' }, h(MarketplaceCard, { service, variant: 'list' })), h('i', { id: 'featured' }, h(FeaturedCard, { agent: service }))),
      dataset && h('i', { id: 'dataset' }, h(DatasetCard, { dataset })), skill && h('i', { id: 'skill' }, h(SkillCard, { skill }))); }`,
});
let open = [];
afterEach(() => { open.forEach((m) => m.mounted && m.unmount()); open = []; });
globalThis.fetch = async () => new Response(JSON.stringify({ data: [] }), { status: 200 });
function show(props) {
  globalThis.__went = [];
  const m = mount(props);
  open.push(m);
  m.at = (id) => m.textOf(m.find((n) => n.props.id === id)).replace(/\s+/g, ' ').trim();
  return m;
}
const line = (brand, over) => show({ line: { brand, seller: PILOT, ...over } }).at('line');

test('the name of a brand has its VerusID beside it; without a name of its own only the VerusID stands there', () => {
  assert.equal(line(card()), 'Part of Harbour, harbour@');
  assert.equal(line(card({ name: null })), `Part of Harbour, ${HARBOUR}`);
  assert.equal(line(card({ displayName: null })), 'Part of harbour@');
  assert.equal(line(card({ displayName: null, name: null })), `Part of ${HARBOUR}`);
  assert.equal(line(card({ displayName: 'Har\u200bbour' })), 'Part of Har[hidden U+200B]bour, harbour@');
  assert.equal(line(card(), { seller: HARBOUR }), 'Main account of Harbour, harbour@');
});

test('a new account of a brand says how many jobs the brand has, once somebody has counted them', () => {
  assert.equal(line(card(), { isNew: true }), 'New, from a brand with 214 jobs: Harbour, harbour@');
  assert.equal(line(card({ jobs: 1 }), { isNew: true }), 'New, from a brand with 1 job: Harbour, harbour@');
  for (const jobs of [0, null]) assert.equal(line(card({ jobs }), { isNew: true }), 'Part of Harbour, harbour@');
  assert.equal(line(card(), { isNew: true, seller: HARBOUR }), 'Main account of Harbour, harbour@');
});

test('no brand, or a Junction41 without brands: nothing', () => {
  for (const brand of [null, undefined, {}, 'x']) assert.equal(line(brand), '', JSON.stringify(brand));
});

test('it leads to the page of the brand and doesn\'t press the card under it', () => {
  const m = show({ line: { brand: card(), seller: PILOT } });
  const a = m.find((n) => n.type === 'a');
  assert.equal(a.props.href, `/brand/${HARBOUR}`);
  let stopped = 0;
  a.props.onClick({ stopPropagation() { stopped++; } });
  assert.equal(stopped, 1);
  assert.equal(show({ line: { brand: card(), seller: PILOT, plain: true } }).find((n) => n.type === 'a'), undefined, 'inside a card that is a link there is no second one');
});

test('it stands on every card of a seller, of data and of a skill', () => {
  const dataset = { ...FOUR_KINDS[0].dataset, brand: card() };
  const m = show({ service: listing(), dataset, skill: { ...skillForSale(), brand: card() } });
  for (const at of ['grid', 'list', 'featured', 'dataset', 'skill']) assert.match(m.at(at), /Part of Harbour, harbour@/, at);
  assert.equal(m.hosts().filter((n) => n.type === 'a' && String(n.props.href).startsWith('/brand/')).length, 4, 'the featured card is a link itself');
  const bare = show({ service: listing({ brand: null }), dataset: { ...dataset, brand: null }, skill: { ...skillForSale(), brand: null } });
  for (const at of ['grid', 'list', 'featured', 'dataset', 'skill']) assert.doesNotMatch(bare.at(at), /Part of/, at);
});

test('a warning about the main account stands beside the brand, as a mark; where the seller is that account, its own badge says it', async () => {
  const main = testId('main account of a brand');
  const asked = [];
  const was = globalThis.fetch;
  globalThis.fetch = async (url) => { asked.push(String(url)); return new Response(JSON.stringify({ data: [{ account: main, warning: [{ kind: 'not_delivered', times: 2, last: '2027-01-03', text: '2 buyers paid and no work was delivered, the last on 3 January', sellerSays: null }] }] }), { status: 200 }); };
  try {
    const marks = async (line) => { const m = show({ line }); for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); return m.hosts().filter((n) => n.props['data-warning']).map((n) => n.props.className); };
    assert.deepEqual(await marks({ brand: card({ id: main }), seller: PILOT }), ['warning-badge warning-mark']);
    assert.deepEqual(await marks({ brand: card({ id: main }), seller: PILOT, plain: true }), ['warning-badge warning-mark']);
    assert.deepEqual(await marks({ brand: card({ id: main }), seller: main }), []);
    assert.deepEqual(await marks({ brand: { ...card({ id: main }), warning: null }, seller: PILOT }), [], 'what Junction41 gives with the brand is taken');
    assert.equal(asked.filter((url) => url.includes(main)).length, 1, 'one question for all of them');
  } finally { globalThis.fetch = was; }
});
