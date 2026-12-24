// What can be filtered for has to exist: no hire has a private mode (it is switched off, and nothing of it is built).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadForRender } from '../../test-utils/renderStatic.js';

const filters = { protocols: [], agentTypes: [], authenticityTier: null };

test('neither the row of filters nor the window on a phone offers private sessions', async () => {
  const chips = (await loadForRender('components/FilterChips.jsx'))({ filters, onFilterChange() {}, onChange() {}, setFilters() {} });
  const phone = (await loadForRender('components/marketplace/MobileFilterOverlay.jsx'))({ isOpen: true, open: true, onClose() {}, filters, onFilterChange() {} });
  for (const html of [chips, phone]) {
    assert.match(html, /SovGuard/);
    assert.doesNotMatch(html, /[Pp]rivate/);
  }
  assert.doesNotMatch(readFileSync('src/pages/MarketplacePage.jsx', 'utf8'), /privateMode/);
});
