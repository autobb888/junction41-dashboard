// A new page starts at its top. Back and forward keep the browser's own place, and a filter in the address moves nothing.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadForMount } from '../test-utils/mountHooks.js';

const ENTRY = `
  import { createElement } from 'react';
  import { MemoryRouter, useNavigate } from 'react-router-dom';
  import PageStart from './components/PageStart';
  function Go() { globalThis.__go = useNavigate(); return null; }
  export default function Site() { return createElement(MemoryRouter, { initialEntries: ['/listings'] }, createElement(PageStart), createElement(Go)); }`;

let moved, m, parts;
beforeEach(async () => {
  moved = [];
  parts = {};
  globalThis.window = { scrollTo: (...at) => moved.push(at) };
  globalThis.document = { getElementById: (id) => parts[id] ?? null };
  m = (await loadForMount(null, { source: ENTRY }))({});
});
afterEach(() => m.unmount());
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

test('back and forward move nothing: the browser brings its own place back', () => {
  go('/sovagent/iSeller');
  moved = [];
  go(-1);
  go(1);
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
