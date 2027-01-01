import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extensionAwaitingBanner, EXTENSION_COPY } from './paymentState.js';

// J41 Task 4b item 11: the "extension payment awaiting confirmations" notice comes from the
// job (backend `extensionsAwaitingConfirmation`), shown while it is non-empty, with late wording
// when a recorded leg reads late / missing. It used to be a toast set once from the pay route's
// response and lost on the next render or reload.
//
// The job field is built exactly as the backend builds it: src/jobs/extension-awaiting.ts
// extensionsAwaitingView over the job's open kind 'extension' rows, read by formatJob only while
// the job is in a budget-approvable status (in_progress, paused, rework, delivered).
const BUDGET_APPROVABLE = ['in_progress', 'paused', 'rework', 'delivered'];
function extensionsAwaitingView(rows, lateExtIds) {
  return rows
    .filter((r) => ['approved', 'unpaid'].includes(r.status) && (!!r.agent_txid || !!r.fee_txid))
    .map((r) => ({
      extensionId: r.id,
      amount: Number(r.amount),
      status: r.status,
      legsRecorded: { agent: !!r.agent_txid, fee: !!r.fee_txid },
      legsVerified: { agent: r.agent_txid_verified === true, fee: r.fee_txid_verified === true },
      paymentLate: lateExtIds.has(r.id),
    }));
}
function formatJob({ status = 'in_progress', rows = [], late = [] } = {}) {
  return {
    id: 'job-1',
    status,
    extensionsAwaitingConfirmation: BUDGET_APPROVABLE.includes(status) ? extensionsAwaitingView(rows, new Set(late)) : [],
  };
}
const recorded = { id: 'ext-1', status: 'approved', amount: '2', agent_txid: 'a'.repeat(64), fee_txid: 'a'.repeat(64), agent_txid_verified: false, fee_txid_verified: false };

test('no notice when nothing is awaiting (no rows, a requested-but-unpaid extension, or a settled one)', () => {
  assert.equal(extensionAwaitingBanner(formatJob(), true), null);
  assert.equal(extensionAwaitingBanner(formatJob({ rows: [{ ...recorded, agent_txid: null, fee_txid: null }] }), true), null);
  assert.equal(extensionAwaitingBanner(formatJob({ rows: [{ ...recorded, status: 'paid' }] }), true), null);
  assert.equal(extensionAwaitingBanner({ status: 'in_progress' }, true), null, 'an older backend without the field');
  assert.equal(extensionAwaitingBanner(null, true), null);
});

test('a recorded, unsettled extension payment shows the awaiting notice while the job reads it', () => {
  const b = extensionAwaitingBanner(formatJob({ rows: [recorded] }), true);
  assert.deepEqual(b, { tone: 'info', text: EXTENSION_COPY.awaiting });
  assert.match(EXTENSION_COPY.awaiting, /extension payment/i);
  assert.match(EXTENSION_COPY.awaiting, /awaiting confirmations/i);
  // one leg recorded is enough; both verified but not yet settled still reads awaiting
  assert.ok(extensionAwaitingBanner(formatJob({ rows: [{ ...recorded, fee_txid: null }] }), true));
  assert.ok(extensionAwaitingBanner(formatJob({ rows: [{ ...recorded, agent_txid_verified: true, fee_txid_verified: true }] }), true));
  // every status the backend reads it in
  for (const status of BUDGET_APPROVABLE) assert.ok(extensionAwaitingBanner(formatJob({ status, rows: [recorded] }), true), status);
});

test('late wording when a recorded leg reads late (status approved, or unpaid after the sweep reversed it)', () => {
  for (const status of ['approved', 'unpaid']) {
    const b = extensionAwaitingBanner(formatJob({ rows: [{ ...recorded, status }], late: ['ext-1'] }), true);
    assert.deepEqual(b, { tone: 'warn', text: EXTENSION_COPY.late }, status);
  }
  assert.match(EXTENSION_COPY.late, /not mined/i);
  // one late among several: late wins
  const two = formatJob({ rows: [recorded, { ...recorded, id: 'ext-2' }], late: ['ext-2'] });
  assert.equal(extensionAwaitingBanner(two, true).text, EXTENSION_COPY.late);
});

test('the seller reads it from their side', () => {
  assert.deepEqual(extensionAwaitingBanner(formatJob({ rows: [recorded] }), false), { tone: 'info', text: EXTENSION_COPY.sellerAwaiting });
  assert.deepEqual(extensionAwaitingBanner(formatJob({ rows: [recorded], late: ['ext-1'] }), false), { tone: 'warn', text: EXTENSION_COPY.sellerLate });
  assert.match(EXTENSION_COPY.sellerAwaiting, /buyer/i);
  assert.match(EXTENSION_COPY.sellerLate, /buyer/i);
});

test('wiring: JobDetailPage renders the notice from the job and polls while it shows', () => {
  const src = readFileSync(new URL('../pages/JobDetailPage.jsx', import.meta.url), 'utf8');
  assert.match(src, /import \{[^}]*\bextensionAwaitingBanner\b[^}]*\} from '..\/utils\/paymentState'/);
  assert.match(src, /extensionAwaitingBanner\(job, isBuyer\)/);
  const hook = readFileSync(new URL('../hooks/useJobSession.js', import.meta.url), 'utf8');
  const poll = hook.slice(hook.indexOf('// Poll for status changes'), hook.indexOf('// Auto-open payment when job is accepted'));
  assert.match(poll, /const extensionsAwaiting = \(job\?\.extensionsAwaitingConfirmation\?\.length \|\| 0\) > 0;/);
  assert.match(poll, /if \(!waitingStatuses\.includes\(job\.status\) && !extensionsAwaiting && !refundAwaited && !addressUnknown\) return;/);
  assert.match(poll, /\[job\?\.status, job\?\.id, loading, extensionsAwaiting, refundAwaited, addressUnknown, active\]/);
});

test('wiring: JobActions no longer shows a transient awaiting-confirmations toast', () => {
  const src = readFileSync(new URL('../components/JobActions.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /setNotice\(/);
  assert.doesNotMatch(src, /PAYMENT_COPY\.awaiting/);
  assert.doesNotMatch(src, /awaitingConfirmations\)/);
});

// Task 8 fix round 1 (I4): one leg paid, the other owed. The banner names the missing leg instead of "awaiting
// confirmations"; with both legs recorded it is unchanged.
test('a half-paid extension names the missing leg (buyer and seller)', async () => {
  const { extensionAwaitingBanner: banner, EXTENSION_COPY: C } = await import('./paymentState.js');
  const row = (agent, fee) => ({ job: { extensionsAwaitingConfirmation: [{ extensionId: 'e1', amount: 2, status: 'approved', legsRecorded: { agent, fee }, paymentLate: false }] } });
  assert.deepEqual(banner(row(true, false).job), { tone: 'warn', text: C.feeNeeded });
  assert.equal(C.feeNeeded, 'Extension: fee payment still needed. The extra time or tokens start once both parts are paid.');
  assert.deepEqual(banner(row(false, true).job), { tone: 'warn', text: C.agentNeeded });
  assert.deepEqual(banner(row(true, false).job, false), { tone: 'warn', text: C.sellerFeeNeeded });
  assert.deepEqual(banner(row(false, true).job, false), { tone: 'warn', text: C.sellerAgentNeeded });
  assert.deepEqual(banner(row(true, true).job), { tone: 'info', text: C.awaiting });
  const seen = { paymentsSeen: [{ txid: 'a'.repeat(64), leg: 'ext:e1', side: 'fee', confirmations: 0, required: 1 }] };
  assert.deepEqual(banner({ id: 'j1', ...row(true, false).job, ...seen }), { tone: 'info', text: C.awaiting }, 'the other one is on its way');
  assert.deepEqual(banner({ id: 'j1', ...row(false, true).job, ...seen }), { tone: 'warn', text: C.agentNeeded });
});
