// Every project you have had, open or closed (spec 2026-12-15 §9.4).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { flush, job, reply, STUBS, swamRig } from '../test-utils/swamRig.js';

const PROBE = `
  import { createElement, useEffect } from 'react';
  import { SwamProvider, useSwam } from './swam/SwamContext';
  import HistoryPage from './swam/HistoryPage';
  function Inner() { const s = useSwam(); globalThis.__swam = s; useEffect(() => { s.ensureLoaded(); }, []); return createElement(HistoryPage); }
  export default function Probe() { return createElement(SwamProvider, null, createElement(Inner)); }`;
const rig = swamRig();
beforeEach(rig.start);
afterEach(rig.stop);

const day = (n) => new Date(Date.parse('2026-12-01T10:00:00Z') - n * 86_400_000).toISOString();
const made = (id, n, over = {}) => job(id, { timestamps: { created: day(n), requested: day(n) }, ...over });
let pages;
const list = (url) => { const from = Number(new URL(url, 'http://x').searchParams.get('offset') || 0); return reply(pages.slice(from, from + 100)); };
async function history(jobs) {
  pages = jobs;
  rig.answers['/v1/me/jobs'] = list;
  const m = (await loadForMount(null, { source: PROBE, stubs: STUBS }))({});
  rig.mounted.push(m);
  await flush();
  return m;
}
const rows = (m) => m.hosts().filter((n) => n.type === 'a' && n.props.className === 'swam-history-row').map((n) => ({ href: n.props.href, text: m.textOf(n).replace(/\s+/g, ' ').trim() }));
const listReads = () => rig.calls.filter((c) => c.path === '/v1/me/jobs').map((c) => c.url);

test('newest first, with the seller, the state, the price and what it waits on', async () => {
  const m = await history([
    made('a', 0, { status: 'delivered' }), made('b', 1), made('c', 2, { status: 'completed', amount: 7, description: 'Old work' }), made('d', 3, { status: 'cancelled' }),
  ]);
  const r = rows(m);
  assert.deepEqual(r.map((x) => x.href), ['/swam/a', '/swam/b', '/swam/c', '/swam/d']);
  assert.match(r[0].text, /Work a .*sovagent-a .*Confirm or dispute the delivery .*2 VRSC/);
  assert.match(r[1].text, /Working/);
  assert.match(r[2].text, /Old work .*Finished .*7 VRSC/);
  assert.match(r[3].text, /Cancelled/);
});

test('a project still running with no tab is marked; a finished one is not', async () => {
  const m = await history([...Array.from({ length: 11 }, (_, i) => made(`p${i}`, i)), made('done', 20, { status: 'completed' })]);
  assert.deepEqual(rows(m).filter((r) => /Not in your tabs/.test(r.text)).map((r) => r.href), ['/swam/p10']);
  m.act(() => globalThis.__swam.close('p3'));
  assert.deepEqual(rows(m).filter((r) => /Not in your tabs/.test(r.text)).map((r) => r.href), ['/swam/p3'], 'a closed one is marked; the waiting one took its place');
});

test('"Older" reads the next hundred, and stops when there are no more', async () => {
  const m = await history(Array.from({ length: 130 }, (_, i) => made(`p${i}`, i, { status: 'completed' })));
  assert.equal(rows(m).length, 100);
  m.click(m.button('Older'));
  await flush();
  assert.deepEqual(listReads(), ['/v1/me/jobs?role=buyer&limit=100', '/v1/me/jobs?role=buyer&limit=100&offset=100']);
  assert.equal(rows(m).length, 130);
  assert.equal(m.hosts().some((n) => n.type === 'button' && /Older/.test(m.textOf(n))), false);
});

test('older projects that cannot be read say so, and the button stays', async () => {
  const m = await history(Array.from({ length: 100 }, (_, i) => made(`p${i}`, i, { status: 'completed' })));
  rig.answers['/v1/me/jobs'] = () => ({ ok: false, status: 500, json: async () => ({}) });
  m.click(m.button('Older'));
  await flush();
  assert.match(m.text(), /Couldn't load older projects/);
  assert.ok(m.button('Older'));
});

test('none yet: says so and offers Browse', async () => {
  const m = await history([]);
  assert.match(m.text(), /No projects yet/);
  assert.ok(m.find((n) => n.type === 'a' && n.props.href === '/listings'));
});

test('a finished project whose review is missing says so', async () => {
  const m = await history([made('a', 0), made('c', 2, { status: 'completed' })]);
  m.act(() => globalThis.__swam.setExtra('c', { reviewed: false }));
  assert.match(rows(m)[1].text, /Leave a review/);
  m.act(() => globalThis.__swam.setExtra('c', { reviewed: true }));
  assert.match(rows(m)[1].text, /Finished/);
});
