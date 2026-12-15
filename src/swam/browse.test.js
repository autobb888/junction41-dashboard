// Browse opens over the swam manager, and hiring from it lands in the new project (spec 2026-12-15 §9.1, §9.3).
// The real SwamProvider and SwamShell; each project is a counter, to see that none is restarted.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { flush, job, STUBS, swamRig } from '../test-utils/swamRig.js';

const PROBE = `
  import { createElement, useEffect } from 'react';
  import { SwamProvider, useSwam } from './swam/SwamContext';
  import SwamShell from './swam/SwamShell';
  function Inner() { const s = useSwam(); globalThis.__swam = s; useEffect(() => { s.ensureLoaded(); }, []); return s.status === 'ready' ? createElement(SwamShell) : null; }
  export default function Probe() { return createElement(SwamProvider, null, createElement(Inner)); }`;
const none = 'export default function Stub() { return null; }';
const SHELL_STUBS = {
  ...STUBS,
  'react-router-dom': `
    import { createElement } from 'react';
    const N = () => globalThis.__nav;
    export function Link(p) { const { to, children, ...rest } = p; return createElement('a', { ...rest, href: to }, children); }
    export function Navigate(p) { if (N().path !== p.to) N().next = p.to; return null; }
    export function Outlet() { return 'PAGE ' + N().path; }
    export function useLocation() { return { pathname: N().path, search: '' }; }
    export function useNavigate() { return (to) => { N().next = to; }; }`,
  '/ProjectSession': `
    import { useEffect } from 'react';
    export default function ProjectSession(p) {
      useEffect(() => { globalThis.__mounts.push(p.projectId); return () => globalThis.__mounts.push('-' + p.projectId); }, []);
      return p.visible ? 'SHOWING ' + p.projectId : null;
    }`,
  '/BellMenu': none, '/AccountMenu': none, '/StreetSignLogo': none, '/usePageTitle': none, '/AuthenticityCard': none,
};

const rig = swamRig();
beforeEach(() => { rig.start(); globalThis.__mounts = []; globalThis.__nav = { path: '/swam', next: null }; });
afterEach(rig.stop);

const at = (n) => `2026-12-${String(n).padStart(2, '0')}T10:00:00Z`;
const many = (n) => Array.from({ length: n }, (_, i) => job(`p${i + 1}`, { timestamps: { created: at(i + 1), requested: at(i + 1) } }));
async function shell(path, jobs) {
  for (const j of jobs) rig.jobs[j.id] = j;
  globalThis.__nav.path = path;
  const m = (await loadForMount(null, { source: PROBE, stubs: SHELL_STUBS }))({});
  rig.mounted.push(m);
  m.go = async (to) => { if (to) globalThis.__nav.path = to; m.rerender({}); await flush(); await m.settle(); };
  m.settle = async () => { while (globalThis.__nav.next) { globalThis.__nav.path = globalThis.__nav.next; globalThis.__nav.next = null; m.rerender({}); await flush(); } };
  await flush();
  await m.settle();
  return m;
}
const dialog = (m) => m.find((n) => n.props.role === 'dialog');
const path = () => globalThis.__nav.path;

test('browse pages open over the open project, and moving between them restarts nothing', async () => {
  const m = await shell('/swam/p1', many(2));
  assert.match(m.text(), /SHOWING p1/);
  for (const to of ['/listings', '/sovdata', '/sovagent/iX']) {
    await m.go(to);
    assert.equal(dialog(m).props['aria-label'], 'Browse');
    assert.match(m.textOf(dialog(m)), new RegExp(`PAGE ${to}`));
    assert.match(m.text(), /SHOWING p1/);
  }
  await m.go('/swam/p2');
  assert.equal(dialog(m), undefined);
  assert.deepEqual([...globalThis.__mounts].sort(), ['p1', 'p2'], 'each project started once');
});

test('closing Browse goes back to the open project, or to /swam with none', async () => {
  const m = await shell('/swam/p1', many(2));
  await m.go('/listings');
  m.click(m.byLabel('Close Browse'));
  await m.settle();
  assert.equal(path(), '/swam/p1');
  m.act(() => { globalThis.__swam.close('p1'); globalThis.__swam.close('p2'); });
  await m.go('/listings');
  m.click(m.byLabel('Close Browse'));
  await m.settle();
  assert.equal(path(), '/swam');
});

test('+ and Browse both open Browse', async () => {
  const m = await shell('/swam/p1', many(1));
  assert.equal(m.byLabel('New project').props.href, '/listings');
  assert.equal(m.byLabel('Browse').props.href, '/listings');
});

test('hires but no open tabs: says so, with Browse and History', async () => {
  const m = await shell('/swam/p1', many(1));
  m.act(() => globalThis.__swam.close('p1'));
  await m.go('/swam');
  assert.match(m.text(), /No open projects/);
  const main = m.find((n) => n.type === 'main');
  assert.deepEqual(m.hosts(main).filter((n) => n.type === 'a').map((n) => n.props.href), ['/listings', '/swam/history']);
});

test('History takes the place of the conversation; the projects stay connected behind it', async () => {
  const m = await shell('/swam/p1', many(2));
  await m.go('/swam/history');
  assert.match(m.text(), /History/);
  assert.ok(m.find((n) => n.type === 'a' && n.props.className === 'swam-history-row'));
  assert.doesNotMatch(m.text(), /SHOWING/);
  assert.deepEqual([...globalThis.__mounts].sort(), ['p1', 'p2']);
  await m.go('/swam/p1');
  assert.match(m.text(), /SHOWING p1/);
});

test('an eleventh project asks which one to close, then opens', async () => {
  const m = await shell('/sovagent/iX', many(10));
  m.act(() => globalThis.__swam.hired(job('new', { description: 'Fresh work' })));
  await m.go('/swam/new');
  assert.equal(dialog(m).props['aria-label'], 'Close one to open this');
  assert.match(m.textOf(dialog(m)), /Fresh work/);
  assert.equal(m.hosts(dialog(m)).filter((n) => n.props.className === 'swam-pick').length, 10);
  m.click(m.hosts(dialog(m)).find((n) => n.type === 'button' && m.textOf(n).includes('Work p4')));
  await flush();
  await m.settle();
  assert.equal(dialog(m), undefined);
  assert.equal(path(), '/swam/new');
  assert.match(m.text(), /SHOWING new/);
  assert.equal(globalThis.__swam.ids.includes('p4'), false);
});

test('keeping all ten goes back to the project you had open; the new one stays in History', async () => {
  const m = await shell('/swam/p3', many(10));
  m.act(() => globalThis.__swam.hired(job('new')));
  await m.go('/swam/new');
  m.click(m.hosts(dialog(m)).find((n) => n.type === 'button' && m.textOf(n).includes('Keep all ten')));
  await flush();
  await m.settle();
  assert.equal(dialog(m), undefined);
  assert.equal(path(), '/swam/p3');
  assert.match(m.text(), /SHOWING p3/);
});
