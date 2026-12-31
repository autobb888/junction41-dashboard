// Attach a listing to a message (spec 2026-12-15 §14.4): the real shell, conversation, text box and listing cards.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { sealedJob } from '../test-utils/sealedJobs.js';
import { flush, job, STUBS, swamRig, textBox } from '../test-utils/swamRig.js';

const PROBE = `
  import { createElement, useEffect } from 'react';
  import { SwamProvider, useSwam } from './swam/SwamContext';
  import SwamShell from './swam/SwamShell';
  import MarketplaceCard from './components/marketplace/MarketplaceCard';
  import FeaturedCard from './components/marketplace/FeaturedCard';
  globalThis.__page = () => globalThis.__listings.map((s, i) => createElement('article', { key: i, 'data-listing': s.id },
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
  assert.equal(m.box().props.placeholder, 'What should sovagent-a.agentplatform@ do with this?');

  const send = () => m.hosts().find((n) => n.type === 'button' && n.props.type === 'submit');
  assert.equal(send().props.disabled, true, 'it needs your words');
  await submit(m);
  assert.deepEqual(sent('p1'), []);
  m.change(m.box(), 'use this to set my prices');
  assert.equal(send().props.disabled, false);
  await submit(m);
  assert.deepEqual(sent('p1'), ['use this to set my prices\n\n[SovData listing: Tea prices by harbour.agentplatform@, 3 VRSC per row](http://localhost/sovagent/iTea?listing=l-tea)']);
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

// The SovData page lists datasets: every dataset of a seller has the seller's one listing id, and its own dataset id.
const { datasetListing } = await import('../utils/listing.js');
const dataset = (datasetId, title) => datasetListing({
  seller: 'iTea', sellerName: 'harbour', datasetId, title, description: '', rows: 10, bytes: 10, fields: [], pricing: { currency: 'VRSC', amount: '0.0001' },
  contractTerms: null, contractTermsHash: null, serviceId: 'l-tea', catalogState: 'verified',
});

test('one dataset goes on the message as that dataset, and two of one seller are two', async () => {
  globalThis.__listings = [dataset('teas-2026', 'Teas 2026'), dataset('teas-2025', 'Teas 2025')];
  const m = await shell([job('p1')]);
  rig.socket(m, 'p1');
  await m.go('/sovdata');
  await m.use('l-tea/teas-2026');
  await m.go('/sovdata');
  await m.use('l-tea/teas-2025');
  await m.go('/sovdata');
  await m.use('l-tea/teas-2025');
  assert.deepEqual([globalThis.__nav.path, m.chips()], ['/swam/p1', ['l-tea/teas-2026', 'l-tea/teas-2025']], 'each once');
  assert.match(m.text(), /Teas 2026 SovData from iTea ?, 0\.0001 VRSC per row/);
  await m.press(m.byLabel('Remove Teas 2026'));
  assert.deepEqual(m.chips(), ['l-tea/teas-2025'], 'only the one you took off is gone');
  m.change(m.box(), 'use this');
  await submit(m);
  assert.deepEqual(sent('p1'), ['use this\n\n[SovData listing: Teas 2025 by harbour, 0.0001 VRSC per row](http://localhost/sovagent/iTea?listing=l-tea&dataset=teas-2025)']);
});

test('Browse shows what a dataset listing costs: a price per row, or one per dataset', async () => {
  for (const variant of ['grid', 'list']) {
    globalThis.__variant = variant;
    globalThis.__listings = [tea, { ...tea, id: 'l-cat', price: 0, hireable: false, hireBlockedReason: 'SOLD_BY_DATASET' }, { ...tea, id: 'l-work', serviceType: 'agent', kind: 'agent' }];
    const m = await shell([job('p1')]);
    await m.go('/listings');
    const card = (id) => m.textOf(m.find((n) => n.props['data-listing'] === id)).replace(/\s+/g, ' ');
    assert.match(card('l-tea'), /3 VRSC per row/, variant);
    assert.doesNotMatch(card('l-tea'), /3 VRSC(?! per)/, variant);
    assert.match(card('l-cat'), /priced per dataset/, variant);
    assert.doesNotMatch(card('l-cat'), /0 VRSC/, variant);
    assert.match(card('l-work'), /3 VRSC(?! per)/, variant);
  }
});

test('beside a sealed hire no listing can be picked: nothing can be sent with it', async () => {
  const m = await shell([sealedJob({ id: 'p1' })]);
  assert.ok(!m.box());
  await m.go('/listings');
  assert.equal(chatButtons(m).length, 0);
  assert.ok(chatButtons(await (async () => { const o = await shell([job('p2')]); await o.go('/listings'); return o; })()).length > 0);
});
