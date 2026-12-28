// A new page starts at its top. Back and forward go to the place you left, and a filter in the address moves nothing.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';

const ENTRY = `
  import { createElement } from 'react';
  import { MemoryRouter, useNavigate } from 'react-router-dom';
  import PageStart from './components/PageStart';
  function Go() { globalThis.__go = useNavigate(); return null; }
  export default function Site() { return createElement(MemoryRouter, { initialEntries: ['/listings'] }, createElement(PageStart), createElement(Go)); }`;

let moved, m, parts, hear, height, clock;
beforeEach(async () => {
  moved = [];
  parts = {};
  hear = {};
  height = 5000; // how far down the page goes
  globalThis.window = {
    scrollY: 0, history: { state: null },
    scrollTo(x, y) { moved.push([x, y]); window.scrollY = Math.min(y, height); },
    addEventListener(type, fn) { (hear[type] ??= new Set()).add(fn); }, removeEventListener(type, fn) { hear[type]?.delete(fn); },
  };
  clock = installFakeTimers(Date.parse('2026-12-28T12:00:00Z'));
  globalThis.document = { getElementById: (id) => parts[id] ?? null };
  m = (await loadForMount(null, { source: ENTRY }))({});
});
afterEach(() => { m.unmount(); clock.restore(); assert.equal(Object.values(hear).reduce((n, all) => n + all.size, 0), 0, 'nothing listens on'); });
const tell = (type) => { for (const fn of [...hear[type] ?? []]) fn(); };
const go = (...to) => m.act(() => globalThis.__go(...to));

test('the page you open first is left where the browser puts it', () => {
  assert.deepEqual(moved, []);
});

test('a link to another page shows that page from its top', () => {
  go('/sovagent/iSeller');
  assert.deepEqual(moved, [[0, 0]]);
  go('/get-id', { replace: true });
  assert.equal(moved.length, 2, 'a redirect too');
});

/** You scroll to 1500, open another page, and go back to where this one is still being read. */
function leaveAndComeBack({ while: then } = {}) {
  window.scrollY = 1500;
  tell('scroll');
  window.history.state = { key: 'second' };
  go('/sovagent/iSeller');
  moved = [];
  height = 300;
  window.history.state = null;
  tell('popstate');
  window.scrollY = 300; // as far as the browser itself gets
  tell('scroll');
  go(-1);
  clock.advance(200);
  assert.equal(window.scrollY, 300);
  then?.();
  height = 5000;
  clock.advance(200);
}

test('back goes to the place you left, as soon as the page is long enough again, and then lets go', () => {
  leaveAndComeBack();
  assert.equal(window.scrollY, 1500);
  assert.deepEqual(clock.active(), []);
  window.scrollY = 40;
  clock.advance(1000);
  assert.equal(window.scrollY, 40);
});

test('who moves the page while it is being read stays where they are', () => {
  leaveAndComeBack({ while: () => tell('wheel') });
  assert.equal(window.scrollY, 300);
  assert.deepEqual(clock.active(), []);
});

test('a page that never gets so long again is left alone after ten seconds, and when you go on', () => {
  leaveAndComeBack({ while: () => { clock.advance(10_000); assert.deepEqual(clock.active(), []); } });
  leaveAndComeBack({ while: () => { go('/get-id'); assert.deepEqual(clock.active(), []); } });
});

test('back twice goes to the place of each', () => {
  const at = (key, y) => { window.history.state = key && { key }; window.scrollY = y; tell('scroll'); };
  at(null, 700);
  go('/sovagent/iSeller');
  at('two', 900);
  go('/get-id');
  for (const [key, y] of [[{ key: 'two' }, 900], [null, 700]]) {
    window.history.state = key;
    tell('popstate');
    go(-1);
    clock.advance(100);
    assert.equal(window.scrollY, y);
  }
});

test('back to a page that was never moved moves nothing', () => {
  go('/sovagent/iSeller');
  moved = [];
  tell('popstate');
  go(-1);
  clock.advance(1000);
  assert.deepEqual(moved, []);
});

test('a change of the filters or of an anchor on the same page moves nothing', () => {
  go('/listings?q=code');
  go('/listings?q=code#rows');
  assert.deepEqual(moved, []);
});

test('a link with an anchor goes to its anchor, and to the top when the page has no such place', () => {
  const seen = [];
  parts['the rules'] = { scrollIntoView: () => seen.push('the rules') };
  go('/rules/authenticity#the%20rules');
  assert.deepEqual([seen, moved], [['the rules'], []]);
  go('/developers#nowhere');
  assert.deepEqual(moved, [[0, 0]]);
  go('/get-id#100%');
  assert.equal(moved.length, 2, 'an anchor nobody can read');
});

test('the site draws it once, inside the router', () => {
  assert.match(readFileSync(new URL('../App.jsx', import.meta.url), 'utf8'), /<BrowserRouter>\s*<PageStart \/>/);
});
