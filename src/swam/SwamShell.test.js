// The swam manager's frame: project tabs in the top bar and the open project's nodes under it (spec 2026-12-15 §9.1).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadForMount } from '../test-utils/mountHooks.js';
import { answer } from '../test-utils/orders.js';
import { testId } from '../test-utils/payCodes.js';
import { A_SKILL, saleJob } from '../test-utils/saleJobs.js';
import { projectFromJob } from './project.js';

export const ROUTER = `
  import { createElement } from 'react';
  const N = () => globalThis.__nav;
  export function Link(p) { const { to, children, ...rest } = p; return createElement('a', { ...rest, href: to, onClick: (e) => { p.onClick?.(e); N().go(to); } }, children); }
  export function Navigate(p) { N().redirects.push(p.to); return null; }
  export function Outlet() { return N().outlet ?? null; }
  export function useLocation() { return { pathname: N().path, search: '' }; }
  export function useNavigate() { return (to) => N().go(to); }`;
const none = 'export default function Stub() { return null; }';
const STUBS = {
  'react-router-dom': ROUTER,
  '/SwamContext': 'export function useSwam() { return globalThis.__swam; }',
  'context/IdentityContext': "export function useDisplayName(v) { return ({ iA: 'sovagent-a.agentplatform@', iB: 'gpu-node-7@' })[v] || 'iXyz...1234'; }",
  'context/AuthContext': "export function useAuth() { return { user: { verusId: 'iMe' }, isAdmin: false }; }",
  '/ProjectSession': 'export default function ProjectSession(p) { globalThis.__sessions[p.projectId] = p.visible; globalThis.__command = p.onCommand; return null; }',
  '/AuthenticityCard': none, 'utils/api': 'export async function apiFetch(url) { return globalThis.__api?.(url) ?? { ok: false, status: 404, json: async () => ({}) }; }',
  '/BellMenu': none, '/AccountMenu': none, '/StreetSignLogo': none, '/usePageTitle': none,
};
const job = (id, over = {}) => ({ id, jobHash: `h-${id}`, status: 'in_progress', buyerVerusId: 'iMe', sellerVerusId: 'iA', serviceType: 'agent', description: `Work ${id}`, amount: 2, currency: 'VRSC', payment: { txid: 't', platformFeeTxid: 'f' }, timestamps: {}, ...over });

let mounted;
beforeEach(() => {
  mounted = [];
  globalThis.__sessions = {};
  globalThis.__api = null;
  globalThis.document = { addEventListener() {}, removeEventListener() {}, querySelectorAll: () => [] };
  globalThis.window = {};
  globalThis.fetch = async () => ({ ok: false, json: async () => ({}) });
  globalThis.__nav = { path: '/swam/a', redirects: [], went: [], go(to) { this.went.push(to); } };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); };

function setSwam(projects, over = {}) {
  globalThis.__calls = [];
  const call = (name, result) => (...a) => { globalThis.__calls.push([name, ...a]); return result; };
  globalThis.__swam = {
    status: 'ready', projects, jobsById: {}, ids: projects.map((p) => p.id), hidden: [], activeId: projects[0]?.id ?? null, pendingOpen: null, extras: {},
    refresh: call('refresh'), open: call('open', Promise.resolve('open')), close: call('close', 'b'), owesReview: async () => false, setJob: call('setJob'), setExtra: call('setExtra'), ...over,
  };
}
async function shell(options) {
  const m = (await loadForMount('swam/SwamShell.jsx', { stubs: STUBS }))({}, options);
  mounted.push(m);
  await flush();
  return m;
}
const tabs = (m) => m.hosts().filter((n) => n.type === 'a' && /^\/swam\//.test(n.props.href) && n.props.className?.includes('swam-tab'));

test("a tab per project: the seller's name, the project's title and its state", async () => {
  setSwam([projectFromJob(job('a')), projectFromJob(job('b', { sellerVerusId: 'iB', serviceType: 'gpu-rental', status: 'completed' }))]);
  const m = await shell();
  assert.deepEqual(tabs(m).map((t) => [t.props.href, t.props['aria-current'] ?? null]), [['/swam/a', 'page'], ['/swam/b', null]]);
  assert.match(m.textOf(tabs(m)[0]), /sovagent-a\.agentplatform@ .*Work a/);
  assert.match(m.textOf(tabs(m)[1]), /gpu-node-7@ .*Finished.* Work b/);
});

test('a seller who is known for something has the mark in the tab, without the word, and the open tab comes into sight again when it gets wider', async () => {
  const [bad, good] = [testId('tab bad'), testId('tab good')];
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  globalThis.fetch = async (url) => (String(url).startsWith('/v1/warnings') ? answer([{ account: bad, warning: [{ kind: 'not_delivered', text: "2 buyers paid and didn't get the work" }] }]) : answer({}, 404));
  setSwam([projectFromJob(job('a', { sellerVerusId: bad })), projectFromJob(job('b', { sellerVerusId: good }))]);
  const m = await shell({ focus: true });
  assert.equal(m.hosts().filter((n) => n.props.className === 'warning-badge warning-mark').length, 1);
  assert.equal(m.focus.scrolled.length, 2, 'once as it opens, and once with the mark');
  assert.equal(m.hosts().filter((n) => n.props.role === 'button' && /^Warning about/.test(n.props['aria-label'])).length, 2, 'in the tab, and with the word in the row under it');
  assert.doesNotMatch(tabs(m).map((t) => m.textOf(t)).join(' '), /Warning/);
});

test('an order for a dataset has the name of its stage, in its tab and in the row under it', async () => {
  setSwam([projectFromJob(saleJob('hired', { id: 'a', sellerVerusId: 'iA' }))]);
  const m = await shell();
  assert.match(m.textOf(tabs(m)[0]), /Being prepared/);
  assert.ok(m.hosts().some((n) => /SovData, being prepared$/.test(n.props['aria-label'] ?? '')));
});

test('a background tab that waits on you or has new messages says so; the open one does not', async () => {
  const needs = projectFromJob(job('b', { status: 'accepted', payment: {} }));
  setSwam([projectFromJob(job('a', { status: 'delivered' })), needs, projectFromJob(job('c'))], { extras: { a: { unread: 4 }, c: { unread: 1 } } });
  const m = await shell();
  const [a, b, c] = tabs(m).map((t) => m.hosts(t).filter((n) => n.props.className?.includes('swam-badge')).map((n) => n.props['aria-label']));
  assert.deepEqual([a, b, c], [[], ['Needs you: Pay the sovagent'], ['1 new message']]);
});

test('the open project\'s tab is brought into view when there are more tabs than fit', async () => {
  setSwam([projectFromJob(job('a')), projectFromJob(job('b'))]);
  const m = await shell();
  const shown = [];
  const wraps = m.hosts().filter((n) => n.props.className === 'swam-tab-wrap');
  wraps.forEach((n, i) => { n.props.ref.current = { scrollIntoView: () => shown.push('ab'[i]) }; });
  globalThis.__nav.path = '/swam/b';
  m.rerender({});
  assert.deepEqual(shown, ['b']);
});

test('and again when the strip gets another width, as on a phone that is turned, or less of it is free', async () => {
  const seen = [];
  globalThis.ResizeObserver = class { constructor(tell) { this.tell = tell; this.on = []; seen.push(this); } observe(el) { this.on.push(el); } disconnect() { this.over = true; } };
  try {
    setSwam([projectFromJob(job('a')), projectFromJob(job('b'))]);
    const m = await shell();
    const shown = [];
    const end = {};
    const wraps = m.hosts().filter((n) => n.props.className === 'swam-tab-wrap');
    const strip = { lastElementChild: end };
    wraps.forEach((n, i) => { n.props.ref.current = { parentElement: strip, scrollIntoView: () => shown.push('ab'[i]) }; });
    globalThis.__nav.path = '/swam/b';
    m.rerender({});
    const now = () => seen.filter((one) => !one.over && one.on.includes(strip));
    assert.deepEqual([now().length, now()[0].on], [1, [strip, end]]);
    shown.length = 0;
    now()[0].tell();
    assert.deepEqual(shown, ['b']);
    globalThis.__nav.path = '/swam/a';
    m.rerender({});
    assert.equal(now().length, 1, 'only for the open one');
    shown.length = 0;
    now()[0].tell();
    assert.deepEqual(shown, ['a']);
  } finally { delete globalThis.ResizeObserver; }
});

test('closing a tab: the open one goes to its neighbour, another stays where you are', async () => {
  setSwam([projectFromJob(job('a')), projectFromJob(job('b'))]);
  const m = await shell();
  m.click(m.byLabel('Close Work a'));
  await flush();
  assert.deepEqual(globalThis.__calls.filter(([n]) => n === 'close'), [['close', 'a']]);
  assert.deepEqual(globalThis.__nav.went, ['/swam/b']);
  globalThis.__nav.went = [];
  m.click(m.byLabel('Close Work b'));
  await flush();
  assert.equal(globalThis.__calls.filter(([n]) => n === 'close').length, 2);
  assert.deepEqual(globalThis.__nav.went, []);
});

test('the second row: a tab for who you can talk to, a chip for what is running and cannot', async () => {
  setSwam([projectFromJob(job('a'))]);
  const row = (m) => m.textOf(m.byLabel('In this project')).replace(/\s+/g, ' ').trim();
  assert.equal(row(await shell()), 'sovagent-a.agentplatform@');
  setSwam([projectFromJob(job('a', { serviceType: 'gpu-rental', sellerVerusId: 'iB' }))]);
  assert.match(row(await shell()), /gpu-node-7@ SovCompute/);
});

test('a project with five hires of its own (what step 2 returns) is drawn by the same row', async () => {
  const p = projectFromJob(job('a'));
  const child = (id, kind, state, talkable = false) => ({ ...p.root, id, kind, state, talkable, name: `${id}.x@`, hiredBy: 'a', askedBy: 'agent' });
  p.root.children = [child('clean', 'agent', 'finished', true), child('scout', 'agent', 'working', true), child('gpu', 'compute', 'working'), child('base', 'model', 'working'), child('tickets', 'data', 'finished')];
  setSwam([p]);
  const m = await shell();
  const row = m.byLabel('In this project');
  assert.deepEqual(m.hosts(row).filter((n) => n.type === 'button').map((b) => m.textOf(b).replace(/\s+/g, ' ').trim()), ['sovagent-a.agentplatform@', 'scout.x@', 'gpu.x@ SovCompute', 'base.x@ SovModel', '2 finished']);
});

test('the map opens over the project, and a node in it opens Look inside', async () => {
  setSwam([projectFromJob(job('a'))]);
  const m = await shell();
  m.click(m.byLabel('Map'));
  assert.ok(m.find((n) => n.props.role === 'dialog' && n.props['aria-label'] === 'Map'));
  assert.deepEqual(globalThis.__sessions, { a: true }, 'the project stays behind it');
  m.click(m.find((n) => n.type === 'button' && n.props.className?.includes('swam-map-press')));
  const dialogs = m.hosts().filter((n) => n.props.role === 'dialog').map((n) => n.props['aria-label']);
  assert.deepEqual(dialogs, ['sovagent-a.agentplatform@']);
  m.click(m.byLabel('Close sovagent-a.agentplatform@'));
  assert.equal(m.find((n) => n.props.role === 'dialog'), undefined);
});

test('the pages of the site have no margin of their own, so Browse gives them the one that they have outside', () => {
  const [layout, css] = ['../components/Layout.jsx', '../index.css'].map((file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8'));
  assert.match(layout, /mx-auto px-4 sm:px-6 py-4 page-content/, '16 pixels beside it, and 24 where there is room');
  const [narrow, wide] = [...css.matchAll(/\.swam-panel\[data-size='large'\] \.swam-panel-body \{ padding: ([^;]+); \}/g)].map(([, padding]) => padding);
  assert.deepEqual([narrow, wide], ['16px', '16px 24px']);
});

test('pressing a name in the second row goes to its card; a machine goes to its access card, data and a skill to the order', async () => {
  const asked = [];
  globalThis.document.querySelector = (q) => { asked.push(q); return { scrollIntoView() { asked.push('scrolled'); } }; };
  setSwam([projectFromJob(job('a', { serviceType: 'gpu-rental' }))]);
  const m = await shell();
  m.click(m.byLabel('sovagent-a.agentplatform@, SovCompute, working'));
  assert.deepEqual(asked, ['[data-node="a"][data-type="machine"]', 'scrolled']);
  for (const [over, name] of [[{}, 'SovData'], [A_SKILL, 'Skill']]) {
    asked.length = 0;
    setSwam([projectFromJob(saleJob('hired', { ...over, id: 'a', sellerVerusId: 'iA' }))]);
    const order = await shell();
    order.click(order.find((n) => n.props['aria-label']?.endsWith(`, ${name}, being prepared`)));
    assert.deepEqual(asked, ['[data-node="a"][data-type="dataset"]', 'scrolled'], name);
  }
});

test('a link to a project opens it; one that is not yours, or cannot be read, says so', async () => {
  globalThis.__nav.path = '/swam/zz';
  setSwam([projectFromJob(job('a'))], { open: () => Promise.resolve('not-yours') });
  let m = await shell();
  assert.match(m.text(), /This project isn't yours to open/);
  setSwam([projectFromJob(job('a'))], { open: () => Promise.resolve('error') });
  m = await shell();
  assert.match(m.text(), /Couldn't open this project/);
  assert.ok(m.button('Try again'));
});

test('every tab holds its project open; only the one in the address is shown', async () => {
  globalThis.__nav.path = '/swam/b';
  setSwam([projectFromJob(job('a')), projectFromJob(job('b'))], { activeId: 'a' });
  await shell();
  assert.deepEqual(globalThis.__sessions, { a: false, b: true });
});

test('a project still being read is not shown as another one', async () => {
  globalThis.__nav.path = '/swam/old';
  setSwam([projectFromJob(job('a'))], { open: () => new Promise(() => {}) });
  const m = await shell();
  assert.match(m.text(), /Opening this project/);
  assert.deepEqual(globalThis.__sessions, { a: false });
});

test('/swam goes to the project you had open, else the newest tab', async () => {
  globalThis.__nav.path = '/swam';
  setSwam([projectFromJob(job('a')), projectFromJob(job('b'))], { activeId: 'a' });
  await shell();
  assert.deepEqual(globalThis.__nav.redirects.slice(0, 1), ['/swam/a']);
  globalThis.__nav.redirects = [];
  setSwam([projectFromJob(job('a')), projectFromJob(job('b'))], { activeId: null });
  await shell();
  assert.deepEqual(globalThis.__nav.redirects.slice(0, 1), ['/swam/b']);
});

test('hires that could not be read say so, and can be tried again', async () => {
  globalThis.__nav.path = '/swam';
  setSwam([], { status: 'error' });
  const m = await shell();
  assert.match(m.text(), /Couldn't load your projects/);
  m.click(m.button('Try again'));
  assert.deepEqual(globalThis.__calls, [['refresh', { now: true }]]);
});

test('a finished hire you have not reviewed says so on its tab', async () => {
  const done = (reviewed) => projectFromJob(job('b', { status: 'completed', payment: { txid: 't', platformFeeTxid: 'f', verified: true } }), { reviewed });
  const badge = async (p) => { setSwam([projectFromJob(job('a')), p]); const m = await shell(); return m.hosts(tabs(m)[1]).filter((n) => n.props.className?.includes('swam-badge')).map((n) => n.props['aria-label']); };
  assert.deepEqual(await badge(done(false)), ['Needs you: Leave a review']);
  assert.deepEqual(await badge(done(true)), []);
});

test('projects without a tab that need you are counted beside the tabs, with the way to them', async () => {
  const pay = (id) => projectFromJob(job(id, { status: 'accepted', payment: {} }));
  const more = (m) => m.hosts().find((n) => n.type === 'a' && n.props.className === 'swam-tab-more');
  setSwam([projectFromJob(job('a')), pay('b'), pay('c'), projectFromJob(job('d'))], { ids: ['a'] });
  let m = await shell();
  assert.deepEqual([m.textOf(more(m)), more(m).props.href, more(m).props['aria-label']], ['2 need you', '/swam/history', '2 projects without a tab need you. Open History']);
  setSwam([projectFromJob(job('a')), pay('b')], { ids: ['a'] });
  m = await shell();
  assert.equal(m.textOf(more(m)), '1 needs you');
  setSwam([projectFromJob(job('a')), pay('b'), projectFromJob(job('d'))], { ids: ['a', 'b'] });
  m = await shell();
  assert.equal(more(m), undefined, 'a tab says it itself');
});

test('the commands that are not about one hire: the map, the record, Browse and History', async () => {
  setSwam([projectFromJob(job('a'))]);
  const m = await shell();
  const opens = async (name) => { m.act(() => globalThis.__command(name)); await flush(); return m.hosts().filter((n) => n.props.role === 'dialog').map((n) => n.props['aria-label']); };
  const close = async () => { m.click(m.hosts().find((n) => n.props['aria-label']?.startsWith('Close ') && n.props.className?.includes('icon-hover'))); await flush(); };
  const map = await opens('map');
  await close();
  const record = await opens('record');
  await close();
  assert.equal(map.length, 1);
  assert.equal(record.length, 1);
  assert.notDeepEqual(map, record);
  assert.match(String(record), /sovagent-a\.agentplatform@/);
  await opens('browse');
  await opens('history');
  assert.deepEqual(globalThis.__nav.went, ['/listings', '/swam/history']);
});

test('/files: who sent what, how large, and where to get it', async () => {
  setSwam([projectFromJob(job('a'))]);
  globalThis.__api = async (url) => (url === '/v1/jobs/a/files' ? { ok: true, json: async () => ({ data: [
    { id: 'f1', filename: 'menu.md', sizeBytes: 1229, uploaderVerusId: 'iMe', createdAt: '2026-12-01T10:00:00Z' },
    { id: 'f2', filename: 'front.png', sizeBytes: 500, uploaderVerusId: 'iA', createdAt: '2026-12-01T11:00:00Z' },
  ] }) } : undefined);
  const m = await shell();
  m.act(() => globalThis.__command('files'));
  await flush();
  const files = m.hosts().filter((n) => n.props.className === 'swam-file');
  assert.deepEqual(files.map((f) => f.props.href), ['/v1/jobs/a/files/f1', '/v1/jobs/a/files/f2']);
  assert.match(m.textOf(files[0]), /menu\.md from you ?, .*1\.2 KB/);
  assert.match(m.textOf(files[1]), /front\.png from sovagent-a\.agentplatform@ *, .*500 B/);
});

test('/files that cannot be read says so and tries again; none is not the same as failed', async () => {
  setSwam([projectFromJob(job('a'))]);
  const m = await shell();
  m.act(() => globalThis.__command('files'));
  await flush();
  assert.match(m.text(), /Couldn't read the files\./);
  assert.doesNotMatch(m.text(), /No files yet/);
  globalThis.__api = async () => ({ ok: true, json: async () => ({ data: [] }) });
  m.click(m.button('Try again'));
  await flush();
  assert.match(m.text(), /No files yet/);
  assert.doesNotMatch(m.text(), /Couldn't read/);
});
