// Final fix wave (lane C M4): idle never pauses a hire now and the listing pages no longer show a
// reactivation fee, so the marketplace's "Free Reactivation" chip filtered on a value buyers
// cannot see. It is gone from the chips and from the marketplace's filter state.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadForMount } from '../test-utils/mountHooks.js';

const filters = { minPrice: '', maxPrice: '', minRating: null, onlineOnly: false, authenticityTier: null };

test('no "Free Reactivation" chip; the others are still there', async () => {
  const mount = await loadForMount('components/FilterChips.jsx');
  const m = mount({ filters, onFilterChange() {} });
  assert.doesNotMatch(m.text(), /Reactivation/);
  assert.equal(m.text().replace(/\s+/g, ' ').trim(), 'Filters Online Price ▾ Rating ▾ Authenticity ▾');
  m.unmount();
});

test('the marketplace keeps no reactivation filter', () => {
  for (const f of ['../pages/MarketplacePage.jsx', './FilterChips.jsx']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /freeReactivation|Free Reactivation/, f);
  }
});

test('final review D M-4 (ruling F15): the authenticity tier filter says it filters the loaded page only', () => {
  const src = readFileSync(new URL('./FilterChips.jsx', import.meta.url), 'utf8');
  const chip = src.slice(src.indexOf('<Chip label="Authenticity"'), src.indexOf('</Chip>', src.indexOf('<Chip label="Authenticity"')));
  assert.match(chip, /listings loaded on this page/);
});

test('languages can be filtered for where Junction41 finds listings by them; several at once, and all are cleared together', async () => {
  const mount = await loadForMount('components/FilterChips.jsx');
  globalThis.document = { addEventListener() {}, removeEventListener() {} };
  let now = { ...filters, speaks: [] };
  const draw = (props) => mount({ filters: now, onFilterChange: (next) => { now = next; }, ...props });
  assert.doesNotMatch(draw({}).text(), /Language/, 'an older Junction41 would answer with every listing');
  for (const [name, speaks] of [['Portuguese', ['pt']], ['English', ['pt', 'en']], ['Portuguese', ['en']]]) {
    const m = draw({ hasLanguages: true });
    m.click(m.button(/Language/));
    m.click(m.button(name));
    assert.deepEqual(now.speaks, speaks);
  }
  const m = draw({ hasLanguages: true });
  m.click(m.button('Clear all'));
  assert.deepEqual(now, { ...filters, speaks: [] });
  delete globalThis.document;
});
