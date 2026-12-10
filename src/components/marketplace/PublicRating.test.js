// Task 9 fix round 1 (I-1): the listing card's public star rating, from the row's publicRating (GET /v1/services),
// labelled as the public rating, never the authenticity score.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadForRender } from '../../test-utils/renderStatic.js';

test('average and review count, labelled; nothing when there are no public reviews', async () => {
  const render = await loadForRender('components/marketplace/PublicRating.jsx');
  const html = render({ rating: { average: 4.25, reviewCount: 12 } });
  assert.match(html, /4\.3/);
  assert.match(html, /12 public reviews/);
  assert.match(html, /aria-label="Public rating: 4\.3 out of 5 from 12 reviews"/);
  assert.match(html, /title="Public rating: 4\.3 out of 5 from 12 reviews"/);
  assert.equal(render({ rating: { average: null, reviewCount: 0 } }), '');
  assert.equal(render({ rating: null }), '');
  assert.equal(render({}), '');
});
