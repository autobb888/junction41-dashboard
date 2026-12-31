// The categories stand in one line above the cards, and the pages with cards use the whole screen.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadForMount } from '../../test-utils/mountHooks.js';
import { CATEGORIES } from './categories.js';

const mount = await loadForMount('components/marketplace/CategoryRow.jsx');
let open = [];
afterEach(() => { open.forEach((m) => m.unmount()); open = []; });
const show = (props) => { const m = mount({ total: 23, onSelect() {}, onSubSelect() {}, ...props }); open.push(m); return m; };
const [first, second, third] = CATEGORIES;

test('only a category that has a listing is shown, the fullest first', () => {
  const said = show({ counts: { [first.id]: 2, [third.name.toLowerCase()]: 10 } }).text();
  assert.ok(said.indexOf(third.name) < said.indexOf(first.name), said);
  assert.ok(!said.includes(second.name), said);
  assert.match(said, /All ?23/);
});

test('the chosen one stays, also without a listing, and while no number is known all of them are there', () => {
  assert.ok(show({ counts: { [first.id]: 2 }, selected: second.id }).text().includes(second.name));
  const said = show({ total: undefined }).text();
  for (const cat of CATEGORIES) assert.ok(said.includes(cat.name), cat.name);
  assert.doesNotMatch(said, /\d$|undefined|NaN/);
});

test('a press chooses a category, a second one lets it go; its parts stand under it only where they have a listing', () => {
  const went = [];
  const props = { counts: { [first.id]: 2 }, subCounts: { [first.id]: { [first.subs[0]]: 1, [first.subs[1]]: 0 } }, onSelect: (id) => went.push(id), onSubSelect: (sub) => went.push(sub) };
  const press = (m, name) => m.click(m.find((n) => n.type === 'button' && m.textOf(n).startsWith(name)));
  press(show(props), first.name);
  const m = show({ ...props, selected: first.id });
  assert.ok(!m.text().includes(first.subs[1]), m.text());
  press(m, first.subs[0]);
  press(m, first.name);
  assert.deepEqual(went, [first.id, first.subs[0], null]);
});

test('every page of the tabs has the wide layout', () => {
  const wide = new RegExp(readFileSync('src/components/Layout.jsx', 'utf8').match(/const LISTS = \/(.+)\/;/)[1]);
  const routes = [...readFileSync('src/config/verticals.js', 'utf8').matchAll(/route: '([^']+)'/g)].map((m) => m[1]);
  assert.ok(routes.length >= 6);
  for (const route of routes) assert.match(route, wide);
  assert.doesNotMatch('/dashboard', wide);
});
