// Stage 1E task 5: the contract page for every state in map 3.6, in the hooks stand-in. Records only.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { CONTRACT_STATES, stateLabel, stateKey } from '../utils/contractView.js';

const STUBS = {
  'react-router-dom': 'import { createElement } from "react"; export function Link(p) { return createElement("a", { href: p.to }, p.children); } export function useParams() { return { id: globalThis.__id || "c1" }; }',
  'context/AuthContext': "const auth = { user: { verusId: 'iBuyer' } }; export function useAuth() { return auth; }",
  'utils/api': 'export function apiFetch(url) { return globalThis.__api(url); }',
  'hooks/usePageTitle': 'export default function usePageTitle() {}',
};
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
let mounted; let urls;
beforeEach(() => { mounted = []; urls = []; });
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });

const base = (over = {}) => ({
  id: 'c1', buyer: 'iBuyer', seller: 'iSeller', kind: 'model', mode: 'metered_term', termDays: 30, state: 'active',
  terms: { unit: 'token', unitPrice: '0.0001', uptimeTarget: 99, fairUse: { rps: 5, concurrent: 2, dailyUnits: null }, minDeposit: '1' },
  price: '10', currency: 'VRSC', fee: '0.1', termStart: '2026-12-01T00:00:00Z', termEnd: '2026-12-31T00:00:00Z',
  extensionSeconds: 0, disputeSeconds: 0, endReason: null, refuseReason: null, suspendReason: null,
  settleBy: null, settledAt: null, refundOwed: null, createdAt: '2026-11-30T00:00:00Z', credited: [], ...over,
});
async function mountDetail(data, status = 200) {
  globalThis.__api = async (url) => { urls.push(url); return { ok: status === 200, status, json: async () => (status === 200 ? { data } : { error: { message: 'nope' } }) }; };
  const mount = await loadForMount('pages/ContractDetail.jsx', { stubs: STUBS });
  const m = mount({});
  mounted.push(m);
  await flush();
  return m;
}

// One contract per row of the state table (map 3.6), plus the two ended sub-cases.
const CASES = {
  requested: [{ state: 'requested', termStart: null, termEnd: null }, /Requested/],
  accepted: [{ state: 'accepted', termStart: null, termEnd: null }, /Accepted, awaiting payment/],
  active: [{ state: 'active' }, /Active/],
  paused: [{ state: 'paused', pausedAt: '2026-12-05T00:00:00Z' }, /Paused/],
  suspended_credit: [{ state: 'suspended', suspendReason: 'credit' }, /Suspended: credit used up/],
  suspended_unconfirmed: [{ state: 'suspended', suspendReason: 'unconfirmed' }, /Suspended: payment unconfirmed/],
  ended: [{ state: 'ended', endReason: 'term', endedAt: '2026-12-31T00:00:00Z', settleBy: '2027-01-01T00:00:00Z' }, /Settling/],
  settled: [{ state: 'ended', endReason: 'buyer', endedAt: '2026-12-10T00:00:00Z', settledAt: '2026-12-10T00:20:00Z', refundOwed: '2.5' }, /Settled/],
  refused: [{ state: 'refused', refuseReason: 'full' }, /Refused/],
  expired_unpaid: [{ state: 'expired_unpaid' }, /Expired, never paid/],
};
for (const [name, [over, label]] of Object.entries(CASES)) {
  test(`detail renders the ${name} contract with its label`, async () => {
    const m = await mountDetail(base(over));
    assert.equal(urls[0], '/v1/contracts/c1');
    assert.match(m.text(), label);
    assert.match(m.text(), /Terms/);
    assert.match(m.text(), /Uptime target/);
  });
}

test('a settling contract says so and shows when it settles; no refund line yet', async () => {
  const m = await mountDetail(base(CASES.ended[0]));
  assert.match(m.text(), /Settling/);
  assert.match(m.text(), /Settles by/);
  assert.doesNotMatch(m.text(), /Refund owed/);
});

test('a settled contract with a refund owed shows the refund and the settled time', async () => {
  const m = await mountDetail(base(CASES.settled[0]));
  assert.match(m.text(), /Refund owed 2\.5 VRSC/);
  assert.match(m.text(), /Settled/);
});

test('payments and extensions are shown from the record', async () => {
  const m = await mountDetail(base({ extensionSeconds: 7200, disputeSeconds: 600, credited: [{ txid: 'abcd1234', kind: 'initial', amount: '10' }, { txid: 'ef56', kind: 'topup', amount: '2' }] }));
  assert.match(m.text(), /abcd1234/);
  assert.match(m.text(), /topup/);
  assert.match(m.text(), /Extension 2 h/);
});

test('every state in the table has a human label; unknown states are neutral', () => {
  assert.deepEqual([...CONTRACT_STATES].sort(), ['accepted', 'active', 'ended', 'expired_unpaid', 'paused', 'refused', 'requested', 'suspended']);
  for (const s of CONTRACT_STATES) {
    const l = stateLabel({ state: s, suspendReason: 'credit' });
    assert.ok(l && !/^[a-z_]+$/.test(l), `${s} -> ${l}`);
  }
  assert.equal(stateLabel({ state: 'wat' }), 'Unknown state');
  assert.equal(stateLabel(null), 'Unknown state');
  assert.equal(stateKey({ state: 'wat' }), 'unknown');
});

test('a 404 shows an error and no crash; no "agent", "sealed" or "encrypted" wording', async () => {
  const m = await mountDetail(null, 404);
  assert.match(m.text(), /nope|Could not load/);
  const ok = await mountDetail(base());
  assert.doesNotMatch(ok.text(), /\bagents?\b|sealed|encrypted/i);
  assert.match(ok.text(), /sovagent/i);
});

test('the route id is encoded in the request path (no traversal to other GET paths)', async () => {
  globalThis.__id = '../me';
  try {
    await mountDetail(base());
  } finally { delete globalThis.__id; }
  assert.equal(urls[0], '/v1/contracts/..%2Fme');
});

// Stage 2B Task 6: a data contract is on one dataset and is paid by the query.
const dataContract = (over = {}) => base({
  kind: 'data', datasetId: 'orchard-2026', mode: 'pass', price: '5', currency: 'VRSCTEST',
  terms: { unit: 'query', unitPrice: '0.002', uptimeTarget: 95, fairUse: { rps: 2, concurrent: 2, dailyUnits: 500 }, minDeposit: '0' },
  ...over,
});

test('a data contract names its dataset and counts in queries', async () => {
  const m = await mountDetail(dataContract());
  const t = m.text();
  assert.match(t, /Dataset orchard-2026/);
  assert.match(t, /Unit query/);
  assert.match(t, /Daily cap 500 queries/);
  assert.doesNotMatch(t, /token/i);
});

// Round 1: a pass is paid up front and never charged per unit (the seller's serve path prices a unit only on a metered
// contract); its daily cap is what it counts against (the seller's admission enforces the cap on passes only).
test('a pass whose terms carry a unit price shows no per-query price', async () => {
  const m = await mountDetail(dataContract());
  const t = m.text();
  assert.doesNotMatch(t, /Unit price/);
  assert.doesNotMatch(t, /per query/);
  assert.doesNotMatch(t, /0\.002/);
});

test('a metered contract whose terms carry a daily cap shows no daily cap', async () => {
  const m = await mountDetail(dataContract({ mode: 'metered_term', price: '1', terms: { unit: 'query', unitPrice: '0.0005', uptimeTarget: 95, fairUse: { rps: 2, concurrent: 2, dailyUnits: 500 }, minDeposit: '1' } }));
  const t = m.text();
  assert.match(t, /Unit price 0\.0005 VRSCTEST per query/);
  assert.doesNotMatch(t, /Daily cap/);
  assert.doesNotMatch(t, /500 queries/);
});

test('a metered data contract shows the price of one query and no daily cap', async () => {
  const m = await mountDetail(dataContract({ mode: 'per_request', price: '1', terms: { unit: 'query', unitPrice: '0.0005', uptimeTarget: 95, fairUse: { rps: 2, concurrent: 2, dailyUnits: null }, minDeposit: '1' } }));
  const t = m.text();
  assert.match(t, /0\.0005 VRSCTEST per query/);
  assert.doesNotMatch(t, /Daily cap/);
});

test('a model contract has no dataset row and counts in tokens', async () => {
  const m = await mountDetail(base({ datasetId: null }));
  const t = m.text();
  assert.doesNotMatch(t, /Dataset/);
  assert.match(t, /Unit price 0\.0001 VRSC per token/);
});

test('the uptime target is the whole percent the terms carry (95 is 95%)', async () => {
  const m = await mountDetail(dataContract());
  assert.match(m.text(), /Uptime target 95%/);
});

test('the Ends row shows the real end: termEnd plus added and given-back time, with the added time named', async () => {
  const plain = await mountDetail(base());
  const endsPlain = plain.text();
  assert.doesNotMatch(endsPlain, /added/);
  // 2 h extension + 1 h given back: 2026-12-31T00:00Z becomes 2026-12-31T03:00Z
  const m = await mountDetail(base({ extensionSeconds: 7200, disputeSeconds: 3600 }));
  assert.match(m.text(), /includes 3 h added/);
  const raw = await mountDetail(base({ termEnd: '2026-12-31T03:00:00Z' }));
  const extended = m.text().match(/Ends(.*?)(Extensions|includes)/s);
  const rawEnds = raw.text().match(/Ends(.*?)Extensions/s);
  assert.ok(extended && rawEnds);
  assert.ok(extended[1].includes(rawEnds[1].trim().slice(0, 40)), `Ends shows ${extended[1]} not ${rawEnds[1]}`);
});
