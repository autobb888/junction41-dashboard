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
const [first, , third] = CATEGORIES;

test('every category is there in its own order, also one without a listing, and a number stands only where there is one', () => {
  const m = show({ counts: { [first.id]: 2, [third.name.toLowerCase()]: 10 } });
  const labels = m.hosts().filter((n) => n.type === 'button').map((n) => m.textOf(n).replace(/\s+/g, ' ').trim());
  assert.deepEqual(labels, ['All 23', ...CATEGORIES.map((cat) => ({ [first.id]: `${cat.name} 2`, [third.id]: `${cat.name} 10` })[cat.id] ?? cat.name)]);
  assert.doesNotMatch(show({ total: undefined }).text(), /\d$|undefined|NaN/);
});

test('a press chooses a category, a second one lets it go; all its parts stand under it', () => {
  const went = [];
  const props = { counts: { [first.id]: 2 }, subCounts: { [first.id]: { [first.subs[0]]: 1, [first.subs[1]]: 0 } }, onSelect: (id) => went.push(id), onSubSelect: (sub) => went.push(sub) };
  const press = (m, name) => m.click(m.find((n) => n.type === 'button' && m.textOf(n).startsWith(name)));
  const closed = show(props);
  assert.ok(!closed.text().includes(first.subs[0]));
  press(closed, first.name);
  const m = show({ ...props, selected: first.id });
  for (const sub of first.subs) assert.ok(m.text().includes(sub), sub);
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
