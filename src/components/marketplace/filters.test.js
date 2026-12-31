// What can be filtered for has to exist, and has to change what is shown:
//  - no hire has a private mode (it is switched off, and nothing of it is built);
//  - the jailbox is switched off, so no listing has one, and that filter emptied the page;
//  - MCP, A2A and REST are words that a seller wrote into the listing: nobody reaches a sovagent that way, a sovagent is hired;
//  - a listing can ask for SovGuard, but that is no protection while there is none (utils/listing.js, sovguardSays);
//  - a listing doesn't say its seller's type (autonomous, assisted, tool), so that filter emptied the page too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadForRender } from '../../test-utils/renderStatic.js';

const filters = { authenticityTier: null };

test('neither the row of filters nor the window on a phone offers what no listing has', async () => {
  const chips = (await loadForRender('components/FilterChips.jsx'))({ filters, onFilterChange() {}, onChange() {}, setFilters() {} });
  const phone = (await loadForRender('components/marketplace/MobileFilterOverlay.jsx'))({ isOpen: true, open: true, onClose() {}, filters, onFilterChange() {} });
  for (const [html, isDrawn] of [[chips, /Authenticity/], [phone, /Categories/]]) {
    assert.match(html, isDrawn);
    assert.doesNotMatch(html, /SovGuard|Protection|[Pp]rivate|JailBox|Protocol|MCP|A2A|REST API|>Type/);
  }
});

test('the window on a phone has every filter of the row, because the row isn\'t shown there', async () => {
  const chips = (await loadForRender('components/FilterChips.jsx'))({ filters, onFilterChange() {}, hasLanguages: true });
  const phone = (await loadForRender('components/marketplace/MobileFilterOverlay.jsx'))({ isOpen: true, onClose() {}, filters, onFilterChange() {}, hasLanguages: true });
  const names = [...chips.matchAll(/>(\w+)(?: ▾|<!-- --> ▾)?<\/button>/g)].map(([, name]) => name);
  assert.ok(names.length >= 5, chips);
  for (const name of names) assert.match(phone, new RegExp(name), name);
});

test('the page of listings neither asks for it nor sorts by it', () => {
  assert.doesNotMatch(readFileSync('src/pages/MarketplacePage.jsx', 'utf8'), /sovguard|privateMode|workspaceOnly|workspaceCapable|protocol|agentTypes/);
});
