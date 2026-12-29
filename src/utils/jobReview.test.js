// Task 6 fix round 1 (I-5): who gets a review, and when the window may open by itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canLeaveReview, comesWithYes, offersReview, shouldAutoOpenReview, isJobReviewable } from './jobReview.js';

const paid = { verified: true };
const unpaid = { verified: false };

test('canLeaveReview: reviewable and both payment legs verified (the backend review gate)', () => {
  for (const status of ['completed', 'delivered', 'disputed', 'cancelled']) {
    assert.equal(canLeaveReview({ status, payment: paid }), true, status);
    assert.equal(canLeaveReview({ status, payment: unpaid }), false, `${status} unpaid`);
    assert.equal(canLeaveReview({ status }), false, `${status} no payment block`);
  }
  for (const status of ['requested', 'accepted', 'in_progress', 'rework', 'paused']) {
    assert.equal(canLeaveReview({ status, payment: paid }), false, status);
  }
  const closed = { status: 'delivered', payment: paid, reviewWindowExpiresAt: '2000-01-01T00:00:00Z' };
  assert.equal(isJobReviewable(closed), false);
  assert.equal(canLeaveReview(closed), false);
});

test('shouldAutoOpenReview: paid, and not cancelled or disputed', () => {
  assert.equal(shouldAutoOpenReview({ status: 'completed', payment: paid }), true);
  assert.equal(shouldAutoOpenReview({ status: 'delivered', payment: paid }), true);
  assert.equal(shouldAutoOpenReview({ status: 'disputed', payment: paid }), false);
  assert.equal(shouldAutoOpenReview({ status: 'cancelled', payment: paid }), false);
  assert.equal(shouldAutoOpenReview({ status: 'completed', payment: unpaid }), false);
  assert.equal(shouldAutoOpenReview(null), false);
  const sealed = { payment: paid, sealed: {} };
  assert.equal(shouldAutoOpenReview({ ...sealed, status: 'delivered' }), false, 'its review goes along with the yes to the work');
  assert.equal(shouldAutoOpenReview({ ...sealed, status: 'completed' }), true, 'its time ended it');
  assert.equal(shouldAutoOpenReview({ ...sealed, status: 'completed', signatures: { completion: 'dp1:x' } }), false, 'they were asked with their yes');
  assert.equal(shouldAutoOpenReview({ payment: paid, status: 'completed', signatures: { completion: 'x' } }), true, 'nobody asked there');
  assert.deepEqual(['delivered', 'completed', 'disputed', 'cancelled'].map((status) => offersReview({ ...sealed, status })), [false, true, true, true]);
  assert.deepEqual(['delivered', 'completed', 'disputed'].map((status) => comesWithYes({ ...sealed, status })), [true, false, false]);
  assert.equal(comesWithYes({ payment: paid, status: 'delivered' }), false);
});

test('the Jobs list fallback link uses the same gate as the job page', () => {
  const src = readFileSync(new URL('../pages/JobsPage.jsx', import.meta.url), 'utf8');
  assert.match(src, /\{offersReview\(job\) && !isSeller && \(\s*<Link to=\{`\/jobs\/\$\{job\.id\}`\}/);
  assert.doesNotMatch(src, /isJobReviewable\(job\) && !isSeller/);
});
