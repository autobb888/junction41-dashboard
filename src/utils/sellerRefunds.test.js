// A sovagent's unpaid refunds (GET /v1/agents/:id refunds) are shown on its page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { refundsNotice } from './sellerRefunds.js';

test('unpaid refunds are a warning; refunds within the grace period a neutral note; none or unreadable: nothing', () => {
  assert.deepEqual(refundsNotice({ unpaid: 1, pending: 0 }), { tone: 'warn', text: 'Unpaid refunds: 1' });
  assert.deepEqual(refundsNotice({ unpaid: 3, pending: 2 }), { tone: 'warn', text: 'Unpaid refunds: 3 (2 more pending)' });
  assert.deepEqual(refundsNotice({ unpaid: 0, pending: 1 }), { tone: 'neutral', text: 'Refund pending: 1' });
  assert.deepEqual(refundsNotice({ unpaid: 0, pending: 4 }), { tone: 'neutral', text: 'Refunds pending: 4' });
  assert.equal(refundsNotice({ unpaid: 0, pending: 0 }), null);
  assert.equal(refundsNotice(undefined), null);
  assert.equal(refundsNotice({ unpaid: 'x', pending: null }), null);
});
