// Confirming with the phone offers a review in the same scan, except within one brand: Junction41 takes none there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadForRender } from '../test-utils/renderStatic.js';

test('within one brand the phone only confirms', async () => {
  const render = await loadForRender('components/CompletePhoneSign.jsx');
  const job = { id: 'j1', payment: { kind: 'transparent' } };
  assert.match(render({ job }), /Review \(optional\)/);
  const own = render({ job: { ...job, withinBrand: { id: 'iHarbour', name: null } } });
  assert.doesNotMatch(own, /Review|review|stars/);
  assert.match(own, /One scan confirms the work was delivered\./);
});
