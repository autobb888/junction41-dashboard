// The warning badge: on every account that is known for something bad, wherever its name stands. A tap opens the lines, and one request does for a whole page.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { answer } from '../test-utils/orders.js';
import { testId } from '../test-utils/payCodes.js';

const TWO = [
  { kind: 'not_delivered', times: 2, last: '2027-01-03', text: "2 buyers paid and didn't get the work, the last on 3 January" },
  { kind: 'a_kind_from_later', times: 1, last: '2027-01-02', text: 'It did something that this page has never heard of, on 2 January', sellerSays: 'My machine was down.' },
];
const mount = await loadForMount(null, { source: `
  import { createElement as h, Fragment } from 'react';
  import WarningBadge from './components/WarningBadge';
  export default function Probe({ badges, onCard }) { return h(Fragment, null, badges.map((b, i) => h('a', { key: i, id: 'at' + i, onClick: onCard }, h(WarningBadge, b)))); }`,
});
const waitAll = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };
let asked, open, reply, listeners, before;
beforeEach(() => {
  asked = []; open = []; listeners = [];
  before = { fetch: globalThis.fetch, document: globalThis.document, window: globalThis.window };
  reply = () => answer([]);
  globalThis.document = { addEventListener: (t, f) => listeners.push([t, f]), removeEventListener: (t, f) => { listeners = listeners.filter(([a, b]) => a !== t || b !== f); } };
  globalThis.window = { ...globalThis.window, addEventListener() {}, removeEventListener() {} };
  globalThis.fetch = async (url) => { asked.push(String(url)); return reply(String(url)); };
});
afterEach(() => { open.forEach((m) => m.mounted && m.unmount()); Object.assign(globalThis, before); });
async function show(badges, more = {}) {
  const m = mount({ badges, ...more });
  open.push(m);
  await waitAll();
  m.at = (i) => m.textOf(m.find((n) => n.props.id === `at${i}`)).replace(/\s+/g, ' ').trim();
  m.taps = () => m.hosts().filter((n) => n.props.role === 'button');
  return m;
}
const event = (more = {}) => { const e = { stopped: 0, kept: 0, stopPropagation() { e.stopped += 1; }, preventDefault() { e.kept += 1; }, ...more }; return e; };
const accountsOf = (url) => new URL(url, 'http://x').searchParams.get('accounts').split(',');

test('all accounts of a page are asked for in one request, each once, and only those with a warning get a badge', async () => {
  const [a, b, c] = ['first', 'second', 'third'].map((n) => testId(`badge ${n}`));
  reply = () => answer([{ account: b, warning: TWO }]);
  const m = await show([{ account: a }, { account: b }, { account: b }, { account: c }]);
  assert.equal(asked.length, 1);
  assert.match(asked[0], /^\/v1\/warnings\?accounts=/);
  assert.deepEqual(accountsOf(asked[0]), [a, b, c]);
  assert.deepEqual([0, 1, 2, 3].map(m.at), ['', 'Warning', 'Warning', '']);
  await show([{ account: b }]);
  assert.equal(asked.length, 1, 'an answer holds for a minute');
});

test('once complaints have built up, their number stands there in the place of the word', async () => {
  const many = [TWO[0], { kind: 'no_answer', times: 3, last: '2027-01-04', text: "3 buyers complained and got no answer, the last on 4 January", label: '3 complaints unanswered' }];
  const m = await show([{ account: testId('badge many'), warning: many, name: 'tea' }, { account: testId('badge many'), warning: many, name: 'tea', isMark: true }, { account: testId('badge odd'), warning: [{ ...TWO[0], label: 7 }] }]);
  assert.deepEqual([0, 1, 2].map(m.at), ['3 complaints unanswered', '', 'Warning']);
  assert.deepEqual(m.taps().slice(0, 2).map((n) => n.props['aria-label']), Array(2).fill('Warning about tea: 3 complaints unanswered. Show what it says'), 'also where there is room for the triangle only');
});

test('on a listing that is put on a message, the badge stands outside the line that is cut', async () => {
  const chip = await loadForMount('components/chat/AttachedListing.jsx', { stubs: { 'swam/useSellerName': 'export function useSellerName({ name }) { return { short: name, full: name }; }' } });
  const m = chip({ service: { id: 's1', verusId: testId('badge chip'), qualifiedName: 'a-sovagent-with-a-very-long-name.agentplatform@', name: 'Tea prices', kind: 'data', serviceType: 'dataset', price: 3, currency: 'VRSCTEST', warning: TWO }, onRemove() {} });
  open.push(m);
  await waitAll();
  const cut = m.textOf(m.find((n) => n.type === 'small'));
  assert.match(cut, /3 VRSCTEST/);
  assert.doesNotMatch(cut, /Warning/);
  assert.equal(m.hosts().filter((n) => n.props.role === 'button').length, 1);
});

test('more than a hundred accounts go in several requests', async () => {
  const many = Array.from({ length: 130 }, (_, i) => testId(`badge many ${i}`));
  await show(many.map((account) => ({ account })));
  assert.deepEqual(asked.map((url) => accountsOf(url).length), [100, 30]);
});

test('a warning that is there already is not asked for, also when it says that there is none', async () => {
  const m = await show([{ account: testId('badge here'), warning: TWO }, { account: testId('badge none'), warning: null }, { account: testId('badge empty'), warning: [] }]);
  assert.deepEqual([asked, [0, 1, 2].map(m.at)], [[], ['Warning', '', '']]);
});

test('what is no VerusID address isn\'t asked for: Junction41 would refuse the whole question', async () => {
  const good = testId('badge good');
  await show([{ account: 'somebody@' }, { account: undefined }, { account: good }, { account: `${good},x` }]);
  assert.deepEqual(asked.map(accountsOf), [[good]]);
});

test('nothing is said where it can\'t be read, and after a fault the next page asks again', async () => {
  const account = testId('badge unread');
  for (const bad of [() => answer({ code: 'INTERNAL' }, 500), () => answer('no list'), () => { throw new Error('offline'); }]) {
    reply = bad;
    assert.equal((await show([{ account }])).at(0), '');
  }
  reply = () => answer([{ account, warning: TWO }]);
  assert.equal((await show([{ account }])).at(0), 'Warning');
});

test('a Junction41 that doesn\'t know the address: nothing on the page, and it isn\'t asked again on every page. Nobody hears that there is no warning', async () => {
  const [a, b] = [testId('badge old 1'), testId('badge old 2')];
  reply = () => answer({ code: 'NOT_FOUND' }, 404);
  assert.equal((await show([{ account: a }])).at(0), '');
  assert.equal((await show([{ account: a }])).at(0), '');
  assert.equal(asked.length, 1);
  reply = () => answer([{ account: b, warning: TWO }]);
  assert.equal((await show([{ account: b }])).at(0), 'Warning');
});

test('a tap opens the lines, a kind that this page doesn\'t know too, and doesn\'t open the card behind', async () => {
  let opened = 0;
  const m = await show([{ account: 'x', warning: TWO, name: 'bot@' }], { onCard: () => { opened += 1; } });
  const [tap] = m.taps();
  assert.deepEqual([tap.props.tabIndex, tap.props['aria-expanded'], tap.props['aria-label']], [0, false, 'Warning about bot@. Show what it says']);
  assert.doesNotMatch(m.at(0), /buyers paid/);
  const click = event();
  await m.act(() => tap.props.onClick(click));
  assert.equal(m.taps()[0].props['aria-expanded'], true);
  assert.equal(m.at(0), `Warning Warning about bot@ ${TWO[0].text}. ${TWO[1].text}. They say: My machine was down.`);
  const all = m.find((n) => n.props['data-warning']);
  for (const what of ['onClick', 'onMouseDown']) {
    const e = event();
    all.props[what](e);
    assert.deepEqual([e.stopped, e.kept], [1, 1], `${what} stays in the badge`);
  }
  assert.equal(opened, 0);
  assert.equal(m.find((n) => n.props.role === 'alert').props.id, m.taps()[0].props['aria-controls'], 'it is read out when it opens');
  await m.act(() => m.taps()[0].props.onClick(event()));
  assert.equal(m.at(0), 'Warning', 'a second tap closes it');
});

test('where there is no room for the word the mark stands alone, and says and does the same', async () => {
  const m = await show([{ account: 'x', warning: TWO, name: 'bot@', isMark: true }]);
  assert.equal(m.at(0), '');
  const [tap] = m.taps();
  assert.deepEqual([tap.props.tabIndex, tap.props['aria-label']], [0, 'Warning about bot@. Show what it says']);
  await m.act(() => tap.props.onClick(event()));
  assert.equal(m.at(0), `Warning about bot@ ${TWO[0].text}. ${TWO[1].text}. They say: My machine was down.`);
});

test('from the keyboard: Enter and the space bar open it, Escape closes it and nothing else', async () => {
  const m = await show([{ account: 'x', warning: TWO }]);
  for (const key of ['Enter', ' ']) {
    const press = event({ key });
    await m.act(() => m.taps()[0].props.onKeyDown(press));
    assert.deepEqual([press.kept, press.stopped, m.taps()[0].props['aria-expanded']], [1, 1, true]);
    const escape = event({ key: 'Escape' });
    await m.act(() => listeners.filter(([t]) => t === 'keydown').forEach(([, f]) => f(escape)));
    assert.deepEqual([escape.stopped, m.taps()[0].props['aria-expanded']], [1, false]);
  }
  const other = event({ key: 'Tab' });
  await m.act(() => m.taps()[0].props.onKeyDown(other));
  assert.deepEqual([other.kept, m.taps()[0].props['aria-expanded']], [0, false]);
  assert.deepEqual(listeners, [], 'a closed one listens to nothing');
});

test('it closes when the keyboard goes on to the next thing', async () => {
  const m = await show([{ account: 'x', warning: TWO }]);
  await m.act(() => m.taps()[0].props.onClick(event()));
  await m.act(() => m.taps()[0].props.onBlur(event()));
  assert.equal(m.at(0), 'Warning');
});

test('on the map the badge stands beside the button of a sovagent, not in it, so that both can be pressed and heard', async () => {
  const account = testId('badge map');
  reply = () => answer([{ account, warning: TWO }]);
  const node = { id: 'n1', verusId: account, name: 'bot.agentplatform@', kind: 'agent', state: 'working', talkable: true, children: [] };
  const map = await loadForMount('swam/MapPanel.jsx', { stubs: { './useSellerName': 'export function useSellerName({ name }) { return { short: name, full: name }; }', './Panel': "import { createElement } from 'react'; export default function Panel(p) { return createElement('div', null, p.children); }" } });
  const m = map({ project: { id: 'p1', root: node }, onNode() {}, onClose() {} });
  open.push(m);
  await waitAll();
  assert.equal(m.hosts().filter((n) => n.props.role === 'button').length, 1);
  const inside = (n) => (Array.isArray(n) ? n.some(inside) : Boolean(n?.props) && (n.props.role === 'button' || inside(n.props.children)));
  const buttons = m.hosts().filter((n) => n.type === 'button');
  assert.deepEqual(buttons.map((n) => inside(n.props.children)), [false]);
});

test('a tap elsewhere closes it', async () => {
  const m = await show([{ account: 'x', warning: TWO }]);
  await m.act(() => m.taps()[0].props.onClick(event()));
  await m.act(() => listeners.filter(([t]) => t === 'pointerdown').forEach(([, f]) => f({ target: {} })));
  assert.equal(m.at(0), 'Warning');
});

test('names on the page: beside a VerusID, a bounty\'s poster, a card and in SWAM; one question for all of them', async () => {
  const [buyer, poster, seller, sovagent] = ['a buyer', 'a poster', 'a seller', 'a sovagent'].map((n) => testId(`badge ${n}`));
  const page = (await loadForMount(null, {
    stubs: {
      'context/IdentityContext': 'export function useDisplayName(v) { return `name of ${v.slice(0, 5)}`; }', 'context/AttachContext': 'export function useAttach() { return null; }', '/AgentAvatar': 'export default function Stub() { return null; }',
      'react-router-dom': "import { createElement } from 'react'; export const useNavigate = () => () => {}; export function Link(p) { return createElement('a', { href: p.to }, p.children); }",
    },
    source: `
      import { createElement as h, Fragment } from 'react';
      import ResolvedId from './components/ResolvedId';
      import BountyCard from './components/marketplace/BountyCard';
      import MarketplaceCard from './components/marketplace/MarketplaceCard';
      import SecondRow from './swam/SecondRow';
      export default function Probe({ buyer, bounty, service, project }) { return h(Fragment, null,
        h('i', { id: 'name' }, h(ResolvedId, { address: buyer })), h('i', { id: 'bounty' }, h(BountyCard, { bounty })), h('i', { id: 'card' }, h(MarketplaceCard, { service })), h('i', { id: 'swam' }, h(SecondRow, { project }))); }`,
  }));
  reply = (url) => answer(accountsOf(url).map((account) => ({ account, warning: TWO })));
  const node = { id: 'n1', verusId: sovagent, kind: 'agent', state: 'working', talkable: true, children: [] };
  const m = page({ buyer, bounty: { id: 'b1', title: 'A logo', poster_verus_id: poster, status: 'open' }, service: { id: 's1', name: 'Haiku', price: 5, currency: 'VRSCTEST', verusId: seller, status: 'active' }, project: { id: 'p1', root: node } });
  open.push(m);
  await waitAll();
  assert.equal(asked.length, 1);
  assert.deepEqual(accountsOf(asked[0]).sort(), [buyer, poster, seller, sovagent].sort());
  const at = (id) => m.textOf(m.find((n) => n.props.id === id)).replace(/\s+/g, ' ');
  assert.match(at('name'), new RegExp(`name of ${buyer.slice(0, 5)}@ Warning`), 'right after the name');
  assert.match(at('bounty'), new RegExp(`posted by name of ${poster.slice(0, 5)} Warning`));
  assert.match(at('card'), /Haiku Warning/);
  assert.match(at('swam'), /Warning/);
});

test('one\'s own: no badge beside the name in the menu, but a line that leads to one\'s own warnings', async () => {
  const me = testId('badge me');
  const menu = (await loadForMount('components/nav/AccountMenu.jsx', {
    stubs: {
      'context/AuthContext': 'export function useAuth() { return { user: globalThis.__user, logout() {} }; }',
      './MenuButton': "import { createElement as h, Fragment } from 'react'; export default function M({ label, children }) { return h('div', null, label, children); } export function MenuLinks({ items }) { return h('nav', null, items.map((i) => h('a', { key: i.path, href: i.path }, i.label))); }",
    },
  }));
  globalThis.__user = { verusId: me, identityName: 'me' };
  const link = async (warning) => {
    reply = () => answer(warning ? [{ account: me, warning }] : []);
    const m = menu({});
    open.push(m);
    await waitAll();
    assert.equal(m.hosts().some((n) => n.props['data-warning']), false);
    return m.hosts().find((n) => n.type === 'a' && /warning/i.test(m.textOf(n)));
  };
  const line = await link(TWO);
  assert.equal(line.props.href, '/selling');
  globalThis.__user = { verusId: testId('badge clean'), identityName: 'me' };
  assert.equal(await link(null), undefined);
});
