import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canWithdrawDispute, closesText, disputeWithdrawMessage, withdrawDisputeBody, withdrawText } from './disputeWithdraw.js';

// J41 WS5 review round 2 (#8): a buyer "Withdraw dispute" action.

const HASH = 'c3f1a9e2b7d04c5a8e6f1b2a3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d';

test('the signed message is the route canonical string, with the FULL job hash (golden)', () => {
  assert.equal(disputeWithdrawMessage({ id: 'job-1', jobHash: HASH }, 1765000000),
    'J41-DISPUTE-WITHDRAW|Job:c3f1a9e2b7d04c5a8e6f1b2a3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d|Ts:1765000000');
});

test('a job without a hash falls back to the first 16 chars of its id, as the route does', () => {
  assert.equal(disputeWithdrawMessage({ id: '0123456789abcdef-tail' }, 5), 'J41-DISPUTE-WITHDRAW|Job:0123456789abcdef|Ts:5');
});

test('only the buyer, on a disputed job, while the dispute is unanswered', () => {
  const job = { status: 'disputed' };
  assert.equal(canWithdrawDispute(job, { action: 'pending' }, 'buyer'), true);
  assert.equal(canWithdrawDispute(job, { action: 'pending' }, 'seller'), false);
  assert.equal(canWithdrawDispute(job, { action: 'rework' }, 'buyer'), false);
  assert.equal(canWithdrawDispute(job, { action: 'refund' }, 'buyer'), false);
  assert.equal(canWithdrawDispute({ status: 'rework' }, { action: 'pending' }, 'buyer'), false);
  assert.equal(canWithdrawDispute(job, null, 'buyer'), false);
});

test('the body carries the signed timestamp and the trimmed signature', () => {
  assert.deepEqual(withdrawDisputeBody(1765000000, '  AW1Bsig \n'), { timestamp: 1765000000, signature: 'AW1Bsig' });
});

test('DisputeModal wires it: shown via canWithdrawDispute, signs disputeWithdrawMessage, posts to /dispute/withdraw', () => {
  const src = readFileSync(new URL('../components/DisputeModal.jsx', import.meta.url), 'utf8');
  assert.match(src, /const withdrawMsg = disputeWithdrawMessage\(job, ts\);/);
  assert.match(src, /\{isPendingBuyerView && canWithdrawDispute\(job, dispute, role\) && \(/);
  assert.match(src, /signatureSection\(withdrawMsg\)/);
  assert.match(src, /fetch\(`\$\{API_BASE\}\/v1\/jobs\/\$\{job\.id\}\/dispute\/withdraw`, \{/);
  assert.match(src, /body: JSON\.stringify\(withdrawDisputeBody\(ts, sig\)\),/);
  assert.match(src, /\{withdrawText\(job\)\}/);
});

test('a dispute closes what is rented, and withdrawing it ends the hire: work and data say what they said', () => {
  const [computer, model] = ['gpu-rental', 'api-endpoint'].map((serviceType) => ({ serviceType }));
  assert.match(closesText(computer), /way into the computer closes at once.*doesn't open again/);
  assert.match(closesText(model), /model takes no more of your calls.*this hire ends/);
  assert.match(withdrawText(computer), /this hire ends.*what is left of the time isn't paid back.*can't open another dispute/);
  assert.match(withdrawText(model), /this hire ends.*what is left of the tokens isn't paid back.*can't open another dispute/);
  for (const serviceType of ['agent', 'dataset', undefined]) {
    assert.equal(closesText({ serviceType }), null);
    assert.equal(withdrawText({ serviceType }), "After you withdraw this dispute you can't file another one for this job.");
  }
});
