// The warnings about a seller: printed as Junction41 says them, on cards and beside the money, and they stop nothing.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { FOUR_KINDS } from '../test-utils/datasetKinds.js';
import { answer, SELLER } from '../test-utils/orders.js';
import { testId } from '../test-utils/payCodes.js';

const TWO = [
  { kind: 'not_delivered', times: 2, last: '2027-01-03', text: '2 buyers paid and no work was delivered, the last on 3 January', sellerSays: 'My machine was down. I pay back.' },
  { kind: 'no_answer', times: 1, last: '2027-01-02', text: '1 buyer complained and got no answer, on 2 January', sellerSays: null },
];
const mount = await loadForMount(null, { source: `
  import { createElement as h, Fragment } from 'react';
  import Warnings from './components/Warnings';
  import PaidDirectly from './components/PaidDirectly';
  export default function Probe({ warning, seller }) { return h(Fragment, null, h('i', { id: 'lines' }, h(Warnings, { warning })), h('i', { id: 'pay' }, h(PaidDirectly, { seller })), h('i', { id: 'pay-too' }, h(PaidDirectly, { seller }))); }`,
});
const waitAll = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
let asked, open, reply;
beforeEach(() => {
  asked = []; open = [];
  globalThis.fetch = async (url) => { asked.push(String(url)); return reply(String(url)); };
});
afterEach(() => open.forEach((m) => m.mounted && m.unmount()));
async function show(props) {
  const m = mount(props);
  open.push(m);
  await waitAll();
  m.at = (id) => m.textOf(m.find((n) => n.props.id === id)).replace(/\s+/g, ' ').trim();
  return m;
}

test('the lines are the words of Junction41, with what the seller says beside them', async () => {
  const m = await show({ warning: TWO });
  assert.equal(m.at('lines'), `Warning about this seller ${TWO[0].text}. The seller says: My machine was down. I pay back. ${TWO[1].text}.`);
});

test('no warning, or a Junction41 that has none yet: nothing at all', async () => {
  for (const warning of [null, undefined, [], 'x', [{}]]) {
    const m = await show({ warning });
    assert.equal(m.at('lines'), '', JSON.stringify(warning));
  }
});

test('beside the money the seller is asked about once, however many panels there are', async () => {
  const seller = testId('asked once');
  reply = () => answer({ id: seller, warning: TWO });
  const m = await show({ seller });
  assert.deepEqual(asked, [`/v1/agents/${seller}`]);
  for (const id of ['pay', 'pay-too']) {
    assert.match(m.at(id), /You pay the seller directly\. Junction41 never holds that money/);
    assert.match(m.at(id), /2 buyers paid and no work was delivered, the last on 3 January/);
  }
});

test('when nobody can say it, that is what stands there, and the next one asks again; who is no seller has none', async () => {
  const seller = testId('unread');
  reply = () => answer({ code: 'INTERNAL' }, 500);
  const m = await show({ seller });
  assert.match(m.at('pay'), /This page couldn't look whether there is a warning about this seller\./);
  m.unmount();
  reply = () => answer({ id: seller, warning: null });
  assert.doesNotMatch((await show({ seller })).at('pay'), /[Ww]arning/);
  reply = () => answer({ id: testId('no word of it') });
  assert.match((await show({ seller: testId('no word of it') })).at('pay'), /couldn't look whether/, 'an answer that says nothing of it');
  reply = () => answer({ id: SELLER, warning: TWO });
  assert.doesNotMatch((await show({ seller: testId('of another') })).at('pay'), /buyers paid/, 'an answer about somebody else');
});

test('who isn\'t registered as a seller can have a warning too: Junction41 is asked about the account, and a 404 alone says nothing', async () => {
  const [known, clean, old] = ['not a seller 1', 'not a seller 2', 'no such address'].map((n) => testId(n));
  const list = { [known]: [{ account: known, warning: TWO }], [clean]: [] };
  reply = (url) => (url.startsWith('/v1/agents/') ? answer({ code: 'NOT_FOUND', message: 'Agent not found' }, 404) : list[url.split('=')[1]] ? answer(list[url.split('=')[1]]) : answer({ code: 'NOT_FOUND', message: 'Route not found' }, 404));
  assert.match((await show({ seller: known })).at('pay'), /2 buyers paid and no work was delivered/);
  assert.doesNotMatch((await show({ seller: clean })).at('pay'), /[Ww]arning/);
  assert.match((await show({ seller: old })).at('pay'), /couldn't look whether/);
});

test('every card of a seller with a warning has the badge, and asks nothing for it', async () => {
  const none = 'export default function Stub() { return null; }';
  const cards = (await loadForMount(null, {
    stubs: {
      'context/AuthContext': 'export function useAuth() { return { user: null, requireAuth() {} }; }', 'context/AttachContext': 'export function useAttach() { return null; }',
      'context/IdentityContext': 'export function useDisplayName(v) { return v; }', '/AgentAvatar': none, '/ResolvedId': none,
      'react-router-dom': "import { createElement } from 'react'; export const useNavigate = () => () => {}; export const useLocation = () => ({ pathname: '/' }); export function Link(p) { return createElement('a', { href: p.to }, p.children); }",
    },
    source: `
      import { createElement as h, Fragment } from 'react';
      import MarketplaceCard from './components/marketplace/MarketplaceCard';
      import FeaturedCard from './components/marketplace/FeaturedCard';
      import DatasetCard from './components/datasets/DatasetCard';
      export default function Probe({ service, dataset }) { return h(Fragment, null,
        h('i', { id: 'grid' }, h(MarketplaceCard, { service })), h('i', { id: 'list' }, h(MarketplaceCard, { service, variant: 'list' })),
        h('i', { id: 'featured' }, h(FeaturedCard, { agent: service })), h('i', { id: 'dataset' }, h(DatasetCard, { dataset }))); }`,
  }));
  const service = { id: 's1', name: 'Haiku', price: 5, currency: 'VRSCTEST', verusId: SELLER, status: 'active', hireable: true };
  for (const warning of [TWO, null]) {
    const m = cards({ service: { ...service, warning }, dataset: { ...FOUR_KINDS[0].dataset, warning } });
    open.push(m);
    const marks = m.hosts().filter((n) => n.props['data-warning']).length;
    assert.equal(marks, warning ? 4 : 0);
  }
  assert.deepEqual(asked, []);
});
