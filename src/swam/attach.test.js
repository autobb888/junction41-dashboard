// Attach a listing to a message (spec 2026-12-15 §14.4): the real shell, conversation, text box and listing cards.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { flush, job, reply, STUBS, swamRig, textBox } from '../test-utils/swamRig.js';

const PROBE = `
  import { createElement, useEffect } from 'react';
  import { SwamProvider, useSwam } from './swam/SwamContext';
  import SwamShell from './swam/SwamShell';
  import MarketplaceCard from './components/marketplace/MarketplaceCard';
  import FeaturedCard from './components/marketplace/FeaturedCard';
  globalThis.__page = () => globalThis.__listings.map((s) => createElement('article', { key: s.id, 'data-listing': s.id },
    createElement(MarketplaceCard, { service: s, variant: globalThis.__variant }), createElement(FeaturedCard, { agent: s })));
  function Inner() { const s = useSwam(); globalThis.__swam = s; useEffect(() => { s.ensureLoaded(); }, []); return s.status === 'ready' ? createElement(SwamShell) : null; }
  export default function Probe() { return createElement(SwamProvider, null, createElement(Inner)); }`;
const none = 'export default function Stub() { return null; }';
const SHELL_STUBS = {
  ...STUBS,
  '/Toast': 'export function useToast() { return (text) => globalThis.__toasts.push(text); }',
  'react-router-dom': `
    import { createElement } from 'react';
    const N = () => globalThis.__nav;
    export function Link(p) { const { to, children, ...rest } = p; return createElement('a', { ...rest, href: to }, children); }
    export function Navigate(p) { if (N().path !== p.to) N().next = p.to; return null; }
    export function Outlet() { return globalThis.__page(); }
    export function useLocation() { return { pathname: N().path, search: '' }; }
    export function useNavigate() { return (to) => { N().next = to; }; }`,
  '/BellMenu': none, '/AccountMenu': none, '/StreetSignLogo': none, '/usePageTitle': none, '/AuthenticityCard': none,
  '/AgentAvatar': none, '/AuthenticityBadge': none, '/PublicRating': none,
};
const tea = { id: 'l-tea', verusId: 'iTea', agentName: 'harbour', qualifiedName: 'harbour.agentplatform@', name: 'Tea prices', price: 3, currency: 'VRSC', serviceType: 'dataset', kind: 'data', hireable: true };
const gpu = { id: 'l-gpu', verusId: 'iGpu', agentName: 'quarry', qualifiedName: 'quarry@', name: 'RTX 4090', price: 12, currency: 'VRSC', serviceType: 'gpu-rental', kind: 'compute', hireable: true };

const rig = swamRig();
beforeEach(() => { rig.start(); globalThis.__toasts = []; globalThis.__nav = { path: '/swam/p1', next: null }; globalThis.__listings = [tea, gpu]; globalThis.__variant = 'grid'; });
afterEach(rig.stop);

async function shell(jobs, path = `/swam/${jobs[0].id}`) {
  for (const j of jobs) rig.jobs[j.id] = j;
  globalThis.__nav.path = path;
  const m = (await loadForMount(null, { source: PROBE, stubs: SHELL_STUBS }))({});
  rig.mounted.push(m);
  m.settle = async () => { await flush(); while (globalThis.__nav.next) { globalThis.__nav.path = globalThis.__nav.next; globalThis.__nav.next = null; m.rerender({}); await flush(); } };
  m.go = async (to) => { globalThis.__nav.path = to; m.rerender({}); await m.settle(); };
  m.press = async (node) => { m.click(node); await m.settle(); };
  m.box = () => textBox(m);
  m.use = async (id) => m.press(m.hosts().find((n) => n.type === 'button' && n.props['data-use'] === id));
  m.chips = () => m.hosts().filter((n) => n.props['data-attached']).map((n) => n.props['data-attached']);
  await m.settle();
  return m;
}
const chatButtons = (m) => m.hosts().filter((n) => n.type === 'button' && n.props['data-use']);
const sent = (id) => rig.sockets.flatMap((s) => s.emitted).filter(([e, d]) => e === 'message' && d.jobId === id).map(([, d]) => d.content);
const submit = async (m) => { m.act(() => m.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} })); await m.settle(); };

test('/attach offers the same, and after picking you can type at once', async () => {
  const m = await shell([job('p1')]);
  const focused = [];
  m.box().props.ref.current = { style: {}, scrollHeight: 20, focus: () => focused.push(globalThis.__nav.path) };
  m.change(m.box(), '/attach');
  m.act(() => m.box().props.onKeyDown({ key: 'Enter', nativeEvent: {}, preventDefault() {} }));
  assert.ok(m.button('A file'));
  focused.length = 0;
  await m.press(m.button('Something from Junction41'));
  await m.use('l-tea');
  assert.deepEqual(focused, ['/swam/p1']);
});

test('+ offers a file or something from Junction41; picking one puts it on the message, and it is sent with your words', async () => {
  const m = await shell([job('p1')]);
  rig.socket(m, 'p1');
  await m.press(m.byLabel('Attach'));
  assert.ok(m.button('A file'));
  await m.press(m.button('Something from Junction41'));
  assert.equal(globalThis.__nav.path, '/listings');
  await m.use('l-tea');
  assert.equal(globalThis.__nav.path, '/swam/p1', 'back in the conversation');
  assert.deepEqual(m.chips(), ['l-tea']);
  assert.match(m.text(), /Tea prices/);
  assert.equal(m.box().props.placeholder, 'What should sovagent-a do with this?');

  const send = () => m.hosts().find((n) => n.type === 'button' && n.props.type === 'submit');
  assert.equal(send().props.disabled, true, 'it needs your words');
  await submit(m);
  assert.deepEqual(sent('p1'), []);
  m.change(m.box(), 'use this to set my prices');
  assert.equal(send().props.disabled, false);
  await submit(m);
  assert.deepEqual(sent('p1'), ['use this to set my prices\n\n[SovData listing: Tea prices by harbour.agentplatform@, 3 VRSC](http://localhost/sovagent/iTea?listing=l-tea)']);
  assert.deepEqual([m.chips(), m.box().props.value], [[], '']);
});

test('a listing goes to the project that is open, waits there with your words, and can be taken off', async () => {
  const m = await shell([job('p1'), job('p2')], '/swam/p2');
  m.change(m.box(), 'half a thought');
  await m.go('/sovdata');
  await m.use('l-tea');
  assert.equal(globalThis.__nav.path, '/swam/p2');
  await m.go('/listings');
  await m.use('l-gpu');
  await m.go('/listings');
  await m.use('l-gpu');
  assert.deepEqual([m.chips(), m.box().props.value], [['l-tea', 'l-gpu'], 'half a thought'], 'each once, and nothing typed is lost');
  await m.go('/swam/p1');
  assert.deepEqual(m.chips(), []);
  await m.go('/swam/p2');
  assert.deepEqual(m.chips(), ['l-tea', 'l-gpu']);
  await m.press(m.byLabel('Remove Tea prices'));
  assert.deepEqual(m.chips(), ['l-gpu']);
});

test('every kind of listing card has the button, in both layouts, and pressing it does not open the seller', async () => {
  for (const variant of ['grid', 'list']) {
    globalThis.__variant = variant;
    const m = await shell([job('p1')]);
    await m.go('/listings');
    assert.deepEqual(chatButtons(m).map((b) => [b.props['data-use'], m.textOf(b).trim()]), [['l-tea', 'Use in chat'], ['l-tea', 'Use in chat'], ['l-gpu', 'Use in chat'], ['l-gpu', 'Use in chat']]);
    const stopped = [];
    m.act(() => chatButtons(m)[0].props.onClick({ stopPropagation: () => stopped.push(1), preventDefault() {} }));
    assert.deepEqual(stopped, [1]);
    m.unmount();
  }
});

test('no button where a message cannot be sent: the project has ended, or is paused, or there is none', async () => {
  for (const status of ['completed', 'paused', 'cancelled']) {
    rig.keepTabs('p1');
    const m = await shell([job('p1', { status })]);
    await m.go('/listings');
    assert.equal(chatButtons(m).length, 0, status);
    m.unmount();
  }
});

test('five listings are the most a message takes', async () => {
  const m = await shell([job('p1')]);
  globalThis.__listings = Array.from({ length: 6 }, (_, i) => ({ ...tea, id: `l-${i}`, name: `Set ${i}` }));
  for (let i = 0; i < 5; i++) { await m.go('/listings'); await m.use(`l-${i}`); }
  await m.go('/listings');
  assert.ok(chatButtons(m).every((b) => b.props.disabled));
  assert.equal(m.chips().length, 5);
});

// The SovData page lists sellers, not listings: the row's id is the seller's own.
const seller = { id: 'iTea', verusId: 'iTea', agentName: 'harbour', qualifiedName: 'harbour.agentplatform@', name: 'harbour', kind: 'data' };
async function pressSeller(listings) {
  globalThis.__listings = [seller];
  if (listings) rig.answers['/v1/services/agent/iTea'] = listings;
  const m = await shell([job('p1')]);
  await m.go('/sovdata');
  await m.use('iTea');
  return m;
}

test('a seller with one listing: pressing it puts that listing on the message', async () => {
  const { qualifiedName: _q, ...bare } = tea; // this route does not send the seller's full name
  const m = await pressSeller([{ ...bare, status: 'active' }, { ...bare, id: 'l-old', status: 'deprecated' }]);
  assert.deepEqual([globalThis.__nav.path, m.chips()], ['/swam/p1', ['l-tea']]);
  rig.socket(m, 'p1');
  m.change(m.box(), 'use this');
  await submit(m);
  assert.match(sent('p1')[0], /Tea prices by harbour\.agentplatform@, 3 VRSC\]\(http:\/\/localhost\/sovagent\/iTea\?listing=l-tea\)/);
});

test('a seller with several opens its page to choose from; with none, or not read, it says so', async () => {
  let m = await pressSeller([tea, { ...tea, id: 'l-2' }]);
  assert.deepEqual([globalThis.__nav.path, m.chips()], ['/sovagent/iTea', []]);
  m.unmount();
  m = await pressSeller([]);
  assert.deepEqual([globalThis.__nav.path, globalThis.__toasts], ['/sovdata', ['harbour has nothing listed to use yet']]);
  m.unmount();
  rig.answers['/v1/services/agent/iTea'] = undefined;
  m = await pressSeller(null);
  assert.deepEqual([globalThis.__nav.path, globalThis.__toasts.at(-1)], ['/sovdata', "Couldn't read what harbour lists. Try again."]);
  assert.equal(chatButtons(m)[0].props.disabled, false);
});

test('you moved on while a seller was being read: you are not pulled back', async () => {
  let answer;
  rig.answers['/v1/services/agent/iTea'] = () => new Promise((r) => { answer = r; });
  const m = await pressSeller(null);
  assert.equal(chatButtons(m)[0].props.disabled, true, 'one press at a time');
  await m.go('/swam/p1');
  answer(reply([tea]));
  await m.settle();
  assert.deepEqual([globalThis.__nav.path, m.chips()], ['/swam/p1', []]);
});
