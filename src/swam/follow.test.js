import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldFollow } from './follow.js';

test('following: at the end, or within 80 px of it', () => {
  const at = (scrollTop) => shouldFollow({ scrollTop, clientHeight: 400, scrollHeight: 1000 });
  assert.equal(at(600), true);
  assert.equal(at(520), true);
  assert.equal(at(519), false);
  assert.equal(shouldFollow({ scrollTop: 0, clientHeight: 400, scrollHeight: 300 }), true, 'nothing to scroll');
});
