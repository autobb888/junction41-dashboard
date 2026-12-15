// Which projects are tabs (spec 2026-12-15 §9.3): unfinished ones, plus any you opened, minus any you closed, ten at
// most. Remembered per identity in the browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_TABS, closeTab, hasSavedTabs, isDone, loadTabs, nextActive, openTab, saveTabs, syncTabs } from './tabs.js';

const p = (id, day, state = 'working') => ({ id, state, createdAt: `2026-12-${String(day).padStart(2, '0')}T10:00:00Z` });
const none = { opened: [], closed: [] };
const fakeStorage = (init = {}) => {
  const data = { ...init };
  return {
    data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); },
    get length() { return Object.keys(data).length; }, key: (i) => Object.keys(data)[i] ?? null,
  };
};

test('unfinished projects are tabs, the oldest first; finished ones are not', () => {
  const r = syncTabs([p('new', 3), p('done', 2, 'finished'), p('old', 1), p('gone', 1, 'cancelled')], none);
  assert.deepEqual(r.ids, ['old', 'new']);
  assert.deepEqual(r.hidden, []);
});

test('needs-you and disputed projects are still open', () => {
  assert.deepEqual(['needs-you', 'disputed', 'finished', 'cancelled'].map((s) => isDone({ state: s })), [false, false, true, true]);
});

test('a tab stays when its project finishes, until it is closed', () => {
  const first = syncTabs([p('a', 1)], none);
  const done = p('a', 1, 'finished');
  const second = syncTabs([done], first.tabs);
  assert.deepEqual(second.ids, ['a']);
  assert.deepEqual(syncTabs([done], closeTab(second.tabs, done)).ids, []);
});

test('a closed unfinished project stays closed until it is opened again', () => {
  const a = p('a', 1);
  const closed = closeTab(syncTabs([a], none).tabs, a);
  assert.deepEqual(syncTabs([a], closed).ids, []);
  const { tabs, full } = openTab(closed, 'a', []);
  assert.equal(full, false);
  assert.deepEqual(syncTabs([a], tabs).ids, ['a']);
});

test('ten tabs at most: the newest get them, and the rest are named', () => {
  const r = syncTabs(Array.from({ length: 12 }, (_, i) => p(`p${i + 1}`, i + 1)), none);
  assert.equal(MAX_TABS, 10);
  assert.deepEqual(r.ids, ['p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10', 'p11', 'p12']);
  assert.deepEqual(r.hidden, ['p1', 'p2']);
});

test('a project that did not fit gets a tab once there is room', () => {
  const all = Array.from({ length: 11 }, (_, i) => p(`p${i + 1}`, i + 1));
  const r = syncTabs(all, none);
  assert.deepEqual(r.hidden, ['p1']);
  const after = syncTabs(all, closeTab(r.tabs, all[5]));
  assert.ok(after.ids.includes('p1'));
  assert.deepEqual(after.hidden, []);
});

test('opening an eleventh changes nothing and says so; opening one already there is fine', () => {
  const r = syncTabs(Array.from({ length: 10 }, (_, i) => p(`p${i + 1}`, i + 1)), none);
  const more = openTab(r.tabs, 'x', r.ids);
  assert.equal(more.full, true);
  assert.deepEqual(more.tabs, r.tabs);
  assert.equal(openTab(r.tabs, 'p4', r.ids).full, false);
});

test('nextActive: the one after, else the one before, else none', () => {
  assert.equal(nextActive(['a', 'b', 'c'], 'b'), 'c');
  assert.equal(nextActive(['a', 'b'], 'b'), 'a');
  assert.equal(nextActive(['a'], 'a'), null);
});

test('saved ids: a closed one is forgotten once finished; one the list does not hold is kept but is not a tab', () => {
  const r = syncTabs([p('a', 1, 'finished')], { opened: ['older'], closed: ['a'] });
  assert.deepEqual(r.tabs, { opened: ['older'], closed: [] });
  assert.deepEqual(r.ids, []);
  assert.deepEqual(syncTabs([p('b', 2)], { opened: ['older', 'b'], closed: ['elsewhere'] }).tabs, { opened: ['older', 'b'], closed: ['elsewhere'] });
});

test('saving and loading, per identity', () => {
  const s = fakeStorage();
  assert.equal(hasSavedTabs(s), false);
  saveTabs('iMe', { opened: ['a'], closed: ['b'] }, s);
  assert.deepEqual(loadTabs('iMe', s), { opened: ['a'], closed: ['b'] });
  assert.deepEqual(loadTabs('iOther', s), none);
  assert.deepEqual(Object.keys(s.data), ['j41.swarm.tabs.v1:iMe']);
  assert.equal(hasSavedTabs(s), true);
});

test('corrupt or blocked storage gives the default tabs and never throws', () => {
  const at = (v) => loadTabs('iMe', fakeStorage({ 'j41.swarm.tabs.v1:iMe': v }));
  for (const v of ['{bad', 'null', '5', '[]', '{"opened":5}', '{"opened":[1,null],"closed":{}}']) assert.deepEqual(at(v), none, v);
  assert.deepEqual(at('{"opened":["a",7],"closed":["b"]}'), { opened: ['a'], closed: ['b'] });
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('quota'); }, get length() { throw new Error('blocked'); } };
  assert.deepEqual(loadTabs('iMe', blocked), none);
  assert.doesNotThrow(() => saveTabs('iMe', none, blocked));
  assert.equal(hasSavedTabs(blocked), false);
  assert.deepEqual(loadTabs('iMe', undefined), none);
  assert.doesNotThrow(() => saveTabs('iMe', none, undefined));
});
