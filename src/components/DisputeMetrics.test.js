// The track record on a seller's page: what stands there for a seller whose jobs all ended in a dispute.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const flush = () => new Promise((r) => { setTimeout(r, 0); });
const NONE = { totalCompleted: 0, cleanJobs: 0, totalDisputes: 0, disputeRate: 0, refunded: 0, reworked: 0, rejected: 0, defaulted: 0 };

async function shown(metrics) {
  const real = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => metrics });
  try {
    const m = (await loadForMount('components/DisputeMetrics.jsx'))({ verusId: 'iSeller' });
    await flush();
    const text = m.text();
    m.unmount();
    return text;
  } finally { globalThis.fetch = real; }
}

test('a seller with disputes and no completed job has a track record, and it says so', async () => {
  assert.match(await shown({ ...NONE, totalDisputes: 2, disputeRate: 100, refunded: 1, defaulted: 1 }), /100 ?%.*Dispute Rate.*Refunded: 1.*Refund still owed: 1/s);
});

test('a seller who has neither has none, and nothing is owed where nothing is', async () => {
  assert.equal(await shown(NONE), '');
  assert.doesNotMatch(await shown({ ...NONE, totalCompleted: 3, cleanJobs: 2, totalDisputes: 1, disputeRate: 33, reworked: 1 }), /owed/);
});
