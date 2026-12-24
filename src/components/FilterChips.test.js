// Final fix wave (lane C M4): idle never pauses a hire now and the listing pages no longer show a
// reactivation fee, so the marketplace's "Free Reactivation" chip filtered on a value buyers
// cannot see. It is gone from the chips and from the marketplace's filter state.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadForMount } from '../test-utils/mountHooks.js';

const filters = { minPrice: '', maxPrice: '', minRating: null, onlineOnly: false, sovguard: false, authenticityTier: null };

test('no "Free Reactivation" chip; the others are still there', async () => {
  const mount = await loadForMount('components/FilterChips.jsx');
  const m = mount({ filters, onFilterChange() {} });
  assert.doesNotMatch(m.text(), /Reactivation/);
  assert.equal(m.text().replace(/\s+/g, ' ').trim(), 'Filters Online SovGuard Price ▾ Rating ▾ Authenticity ▾');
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
