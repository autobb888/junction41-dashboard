import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unreadCountFrom } from './notifications.js';

// J41 Task 5b item 11: the bell badge read meta.unreadCount.c, but GET /v1/me/notifications sends
// meta.unreadCount as the count itself (backend src/api/routes/notifications.ts:107,
// `unreadCount?.c || 0`): a digit string from Postgres count(*) (bigint, no int8 parser), or the
// number 0. The badge was always 0.

test('the unread count is read in the shape the backend sends', () => {
  assert.equal(unreadCountFrom({ data: [], meta: { unreadCount: '5' } }), 5);
  assert.equal(unreadCountFrom({ meta: { unreadCount: '120' } }), 120);
  assert.equal(unreadCountFrom({ meta: { unreadCount: 3 } }), 3);
  assert.equal(unreadCountFrom({ meta: { unreadCount: '0' } }), 0);
  assert.equal(unreadCountFrom({ meta: { unreadCount: 0 } }), 0);
});

test('anything else reads as 0', () => {
  for (const v of [undefined, null, '', 'abc', '-2', '1.5', -1, 2.5, NaN, true, { c: 4 }]) {
    assert.equal(unreadCountFrom({ meta: { unreadCount: v } }), 0, JSON.stringify(v));
  }
  assert.equal(unreadCountFrom({}), 0);
  assert.equal(unreadCountFrom(null), 0);
});

// Kept as a source check: the fetch runs in an effect, which needs a DOM.
test('the bell sets its badge from unreadCountFrom', () => {
  const src = readFileSync(new URL('../components/nav/BellMenu.jsx', import.meta.url), 'utf8');
  assert.match(src, /setUnreadCount\(unreadCountFrom\(data\)\)/);
  assert.doesNotMatch(src, /unreadCount\?\.c/);
});
