// The one piece that every list and page shows when it couldn't be loaded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

test('it says what is missing and asks again when you press; after too many requests it says to wait a moment', async () => {
  const mount = await loadForMount('components/CouldntLoad.jsx');
  let again = 0;
  const m = mount({ what: 'the listings', error: { message: 'x' }, onRetry: () => { again += 1; } });
  assert.equal(m.text(), "Couldn't load the listings. Try again");
  assert.equal(m.find((n) => n.props.role === 'alert')?.type, 'div');
  m.click(m.button('Try again'));
  assert.equal(again, 1);
  assert.match(mount({ what: 'the listings', error: { status: 429 }, onRetry() {} }).text(), /^Couldn't load the listings\. Many requests came from here in the last minute: wait a moment\. Try again$/);
});
