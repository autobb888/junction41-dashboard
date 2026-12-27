// Date and link of the first rows of what was bought, for the page that shows the files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from '../test-utils/loadModule.js';

const { rowsSeen } = await loadModule('sovdata/rowsSeen.js');
const FIELDS = [{ name: 'title', type: 'string' }, { name: 'observed_at', type: 'number' }, { name: 'source_url', type: 'string' }];
const NOW = 1_800_000_000;
const bytes = (rows) => new TextEncoder().encode(rows.map((r) => `${typeof r === 'string' ? r : JSON.stringify(r)}\n`).join(''));
const seen = (rows, fields = FIELDS) => rowsSeen(bytes(rows), { fields }, NOW);

test('a row says when it was seen and where it comes from, or one of the two', () => {
  assert.deepEqual(seen([
    { title: 'a', observed_at: 1_790_000_000, source_url: 'https://example.com/a' }, { title: 'b' },
    { title: 'c', observed_at: 1_790_000_001, source_url: null }, { title: 'd', source_url: 'http://example.com/d' },
  ]), [{ no: 1, at: 1_790_000_000, url: 'https://example.com/a' }, { no: 3, at: 1_790_000_001, url: null }, { no: 4, at: null, url: 'http://example.com/d' }]);
});

test('what is no address on the web never becomes a link, and what is no time never a date', () => {
  for (const url of ['javascript:alert(1)', 'data:text/html,x', '//example.com', 'https://me:you@example.com/', 'ftp://example.com/a', 5, `https://example.com/${'a'.repeat(3000)}`]) assert.deepEqual(seen([{ source_url: url }]), [], String(url).slice(0, 40));
  for (const at of ['1790000000', 1.5, 1_790_000_000_000]) assert.deepEqual(seen([{ observed_at: at }]), [], String(at));
});

test('only where the record has the two columns with their types', () => {
  const row = { observed_at: 1_790_000_000, source_url: 'https://example.com/a' };
  assert.deepEqual(seen([row], [{ name: 'title', type: 'string' }]), []);
  assert.deepEqual(seen([row], [{ name: 'observed_at', type: 'string' }, { name: 'source_url', type: 'string' }]), [{ no: 1, at: null, url: row.source_url }]);
});

test('the first twenty rows, and a row that can\'t be read costs only itself', () => {
  const many = Array.from({ length: 50 }, (_, i) => ({ observed_at: 1_790_000_000 + i }));
  assert.deepEqual(seen(many).map(({ no }) => no), Array.from({ length: 20 }, (_, i) => i + 1));
  assert.deepEqual(seen(['not a row', many[0]]).map(({ no }) => no), [2]);
});
