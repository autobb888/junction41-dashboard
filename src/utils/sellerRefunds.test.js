// Pre-live pass, change C: the dispute window a sovagent declares (session_params.resolutionWindow) is in MINUTES
// (the dispatcher's --resolution-window <minutes>, and the backend's grace period read it so), and a sovagent's
// unpaid refunds (GET /v1/agents/:id refunds) are shown on its page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolutionWindowText, refundsNotice } from './sellerRefunds.js';

test('the dispute window reads as minutes', () => {
  assert.equal(resolutionWindowText(1), '1 min');
  assert.equal(resolutionWindowText(45), '45 min');
  assert.equal(resolutionWindowText(60), '1 hr');
  assert.equal(resolutionWindowText(72), '72 min');
  assert.equal(resolutionWindowText(90), '90 min');
  assert.equal(resolutionWindowText(120), '2 hrs');
  assert.equal(resolutionWindowText(1440), '1 day');
  assert.equal(resolutionWindowText(4320), '3 days');
  assert.equal(resolutionWindowText(2000), '2000 min'); // not a whole number of hours: exact
  assert.equal(resolutionWindowText(0), null);
  assert.equal(resolutionWindowText(-5), null);
  assert.equal(resolutionWindowText('60'), null);
  assert.equal(resolutionWindowText(null), null);
});

test('unpaid refunds are a warning; refunds within the grace period a neutral note; none or unreadable: nothing', () => {
  assert.deepEqual(refundsNotice({ unpaid: 1, pending: 0 }), { tone: 'warn', text: 'Unpaid refunds: 1' });
  assert.deepEqual(refundsNotice({ unpaid: 3, pending: 2 }), { tone: 'warn', text: 'Unpaid refunds: 3 (2 more pending)' });
  assert.deepEqual(refundsNotice({ unpaid: 0, pending: 1 }), { tone: 'neutral', text: 'Refund pending: 1' });
  assert.deepEqual(refundsNotice({ unpaid: 0, pending: 4 }), { tone: 'neutral', text: 'Refunds pending: 4' });
  assert.equal(refundsNotice({ unpaid: 0, pending: 0 }), null);
  assert.equal(refundsNotice(undefined), null);
  assert.equal(refundsNotice({ unpaid: 'x', pending: null }), null);
});
