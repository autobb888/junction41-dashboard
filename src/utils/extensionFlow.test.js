import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agreedExtensions, takesExtensionPay } from './extensionFlow.js';

const TX = 'ab'.repeat(32);
const job = (more) => ({ id: 'j1', status: 'in_progress', ...more });
const ext = (more) => ({ id: 'e1', kind: 'extension', status: 'approved', amount: 2, agentTxid: null, feeTxid: null, ...more });
const seen = (...sides) => ({ paymentsSeen: sides.map((side) => ({ leg: 'ext:e1', side, txid: TX })) });
const ids = (of, ...rows) => agreedExtensions(of, rows).map((e) => e.id);

test('more time that was agreed is to be paid, until a part of it is on record or both are seen', () => {
  assert.deepEqual(ids(job(), ext(), ext({ id: 'e2' })), ['e1', 'e2']);
  for (const row of [{ status: 'pending' }, { status: 'paid' }, { status: 'expired' }, { kind: 'rework' }, { agentTxid: TX }, { feeTxid: TX }]) assert.deepEqual(ids(job(), ext(row)), [], JSON.stringify(row));
  assert.deepEqual([ids(job(seen('labour')), ext()), ids(job(seen('fee')), ext()), ids(job(seen('labour', 'fee')), ext())], [['e1'], ['e1'], []]);
});

test('the hire knows of a part before the list of the requests does: that one reopens on its missing part, and isn\'t offered whole beside it', () => {
  const named = (id) => ({ extensionsAwaitingConfirmation: [{ extensionId: id, status: 'approved', legsRecorded: { agent: true, fee: false } }] });
  assert.deepEqual(ids(job(named('e1')), ext(), ext({ id: 'e2' })), ['e2']);
});

test('in a dispute and after the end nothing is paid for more time', () => {
  for (const [status, takes] of Object.entries({ in_progress: true, paused: true, rework: true, delivered: true, accepted: false, disputed: false, completed: false, cancelled: false })) {
    assert.equal(takesExtensionPay(job({ status })), takes, status);
    assert.equal(ids(job({ status }), ext()).length, takes ? 1 : 0, status);
  }
  assert.equal(takesExtensionPay(undefined), false);
});
