// Every project you have had, open or closed (spec 2026-12-15 §9.4).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { saleJob } from '../test-utils/saleJobs.js';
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
const groups = (m) => m.hosts().filter((n) => n.type === 'section').map((n) => {
  const hrefs = [];
  const walk = (x) => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { if (x.type === 'a') hrefs.push(x.props.href.replace('/swam/', '')); walk(x.props?.children); } };
  walk(n);
  return [n.props['aria-label'], hrefs];
});
const month = (iso) => new Date(iso).toLocaleDateString([], { month: 'long', year: 'numeric' });
const listReads = () => rig.calls.filter((c) => c.path === '/v1/me/jobs').map((c) => c.url);

test('newest first, with the seller, the state, the price and what it waits on', async () => {
  const m = await history([
    made('a', 0, { status: 'delivered' }), made('b', 1), made('c', 2, { status: 'completed', amount: 7, description: 'Old work' }), made('d', 3, { status: 'cancelled' }),
  ]);
  const r = rows(m);
  assert.deepEqual(r.map((x) => x.href), ['/swam/a', '/swam/b', '/swam/c', '/swam/d']);
  assert.match(r[0].text, /Work a .*sovagent-a\.agentplatform@ ?, .*Confirm or dispute the delivery .*2 VRSC/);
  assert.match(r[1].text, /Working/);
  assert.match(r[2].text, /Old work .*Finished .*7 VRSC/);
  assert.match(r[3].text, /Cancelled/);
});

test('an order for a dataset has the name of its stage, and what it waits on', async () => {
  const order = (id, stage, n) => saleJob(stage, { id, timestamps: { created: day(n), requested: day(n) } });
  const r = rows(await history([order('a', 'hired', 0), order('b', 'unanswered', 1), order('c', 'declined', 2)])).map((x) => x.text);
  for (const [i, name] of ['Being prepared', 'Not answered', 'Declined'].entries()) assert.match(r[i], new RegExp(name));
  assert.doesNotMatch(r.join(), /Working|Cancelled/);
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
  assert.deepEqual([rows(m)[0].href, /Leave a review/.test(rows(m)[0].text)], ['/swam/c', true], 'and it moves up, to what waits on you');
  m.act(() => globalThis.__swam.setExtra('c', { reviewed: true }));
  assert.match(rows(m)[1].text, /Finished/);
});

test('one list in groups: what waits on you, what is running, then finished work by month', async () => {
  const m = await history([
    made('run', 0), made('ask', 1, { status: 'delivered' }), made('dis', 2, { status: 'disputed' }), made('nov1', 3, { status: 'completed' }),
    made('nov2', 5, { status: 'cancelled' }), made('oct', 40, { status: 'completed' }), made('old', 41), made('odd', 0, { status: 'completed', timestamps: {} }),
  ]);
  for (const id of ['nov1', 'oct', 'odd']) m.act(() => globalThis.__swam.setExtra(id, { reviewed: true }));
  assert.deepEqual(groups(m), [
    ['Waiting on you', ['ask']], ['Running', ['run', 'dis', 'old']], [month(day(3)), ['nov1', 'nov2']], [month(day(40)), ['oct']], ['Earlier', ['odd']],
  ]);
  assert.equal(new Set(groups(m).flatMap(([, ids]) => ids)).size, 8, 'each project once');
  m.act(() => globalThis.__swam.setExtra('oct', { reviewed: false }));
  assert.deepEqual(groups(m)[0], ['Waiting on you', ['ask', 'oct']], 'a missing review waits on you');
});

test('each row says what it was; with more than one kind you can look at one of them', async () => {
  const m = await history([made('a', 0), made('d', 1, { serviceType: 'dataset' }), made('g', 2, { serviceType: 'gpu-rental', status: 'cancelled' })]);
  assert.match(rows(m)[1].text, /SovData from sovagent-a\.agentplatform@/);
  const kinds = () => m.hosts().filter((n) => n.type === 'button' && 'aria-pressed' in n.props).map((n) => [m.textOf(n).trim(), n.props['aria-pressed']]);
  assert.deepEqual(kinds(), [['All', true], ['SovAgent', false], ['SovData', false], ['SovCompute', false]]);
  m.click(m.button('SovCompute'));
  assert.deepEqual(rows(m).map((r) => r.href), ['/swam/g']);
  assert.deepEqual(groups(m).length, 1);
  assert.equal(kinds().find(([k]) => k === 'SovCompute')[1], true);
  m.click(m.button('All'));
  assert.equal(rows(m).length, 3);
});

test('with one kind there is nothing to choose; looking at one kind still offers older projects', async () => {
  let m = await history([made('a', 0), made('b', 1)]);
  assert.equal(m.hosts().some((n) => n.type === 'button'), false);
  m = await history([...Array.from({ length: 100 }, (_, i) => made(`p${i}`, i, { serviceType: i ? 'agent' : 'dataset', status: 'cancelled' })), made('late', 120, { serviceType: 'dataset', status: 'cancelled' })]);
  m.click(m.button('SovData'));
  assert.deepEqual(rows(m).map((r) => r.href), ['/swam/p0']);
  m.click(m.button('Older'));
  await flush();
  assert.deepEqual(rows(m).map((r) => r.href), ['/swam/p0', '/swam/late']);
});

test('a skill that was ordered sealed is called one, in the list and among the kinds: this browser knows it, and Junction41 doesn\'t', async () => {
  const asked = [];
  globalThis.__askHires = async (type, { jobIds }) => { asked.push([type, [...jobIds].sort()]); return Object.fromEntries(Object.entries({ a: 'package', b: 'rows', old: 'package' }).filter(([id]) => jobIds.includes(id))); };
  const sale = (id, n) => saleJob('released', { id, timestamps: { created: day(n), requested: day(n) }, sealed: { v: 2, sovguard: { toBuyer: null, toSeller: null }, delivery: null }, sale: { kind: null, stage: 'released', deliveryNumber: 1 } });
  const m = await history([sale('a', 0), sale('b', 1), sale('c', 2), ...Array.from({ length: 97 }, (_, i) => made(`p${i}`, 3 + i, { status: 'completed' })), sale('old', 200)]);
  const said = () => Object.fromEntries(rows(m).filter(({ href }) => !/\/p\d/.test(href)).map(({ href, text }) => [href.slice(6), /(SovData or skill|SovData|Skill) from/.exec(text)?.[1]]));
  assert.deepEqual(said(), { a: 'Skill', b: 'SovData', c: 'SovData or skill' });
  const kinds = () => m.hosts().filter((n) => n.type === 'button' && n.props['aria-pressed'] !== undefined).map((n) => m.textOf(n));
  assert.deepEqual(kinds(), ['All', 'SovAgent', 'SovData', 'Skill', 'SovData or skill']);
  m.click(m.button('Skill'));
  assert.deepEqual(rows(m).map((r) => r.href), ['/swam/a']);
  m.click(m.button('All'));
  m.click(m.button('Older'));
  await flush();
  assert.equal(said().old, 'Skill');
  assert.deepEqual(asked, [['sold', ['a', 'b', 'c']], ['sold', ['old']]], 'each is asked for once');
});

test('without such an order this browser\'s worker is asked nothing', async () => {
  let count = 0;
  globalThis.__askHires = async () => { count += 1; return {}; };
  await history([made('a', 0), saleJob('hired', { id: 'b' })]);
  assert.equal(count, 0);
});
