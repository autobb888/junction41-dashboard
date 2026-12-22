// The steps of a dispute. On the order of a dataset it goes on by itself, so what is said is what is really happening.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { at, saleJob } from '../test-utils/saleJobs.js';
import { shortTime } from '../utils/date.js';

const STUBS = {
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__viewer }; }',
  './ResolvedId': 'export default function ResolvedId({ address }) { return address; }',
};
const FILED = { id: 'd1', action: 'pending', reason: 'Half of the rows are missing.', raised_by: 'iMe', created_at: '2026-12-16T11:00:00Z', resolved_at: null, rework_accepted: null };
const AGAIN = { ...FILED, action: 'rework', rework_accepted: true, rework_cost: 0 };
const HOUR = 60;

let dispute, reads, mounted;
beforeEach(() => {
  dispute = FILED; reads = 0; mounted = [];
  globalThis.__viewer = { verusId: 'iMe' };
  globalThis.fetch = async () => { reads += 1; return new Response(JSON.stringify({ dispute })); };
});
afterEach(() => {
  for (const m of mounted) if (m.mounted) m.unmount();
  delete globalThis.fetch;
});
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };
async function shown(job) {
  const m = (await loadForMount('components/DisputeTimeline.jsx', { stubs: STUBS }))({ jobId: 'j-sale', job });
  mounted.push(m);
  await flush();
  return m;
}
const order = (status, sale) => saleJob('released', { status, sale });
const check = (status) => ({ check: { status, codes: [], details: [], checkedAt: null } });

test('nobody is waited for while Junction41 checks the data', async () => {
  for (const status of ['pending', 'running']) {
    const text = (await shown(order('disputed', check(status)))).text();
    assert.match(text, /Junction41 is checking the data…/);
    assert.doesNotMatch(text, /Waiting|agent/);
  }
  assert.match((await shown(order('disputed', check('failed')))).text(), /The data isn't what was ordered\. What comes next follows by itself…/);
});

test('once it is the turn of the seller, it says so to each of them', async () => {
  for (const sale of [{}, check('passed'), check('error')]) {
    globalThis.__viewer = { verusId: 'iMe' };
    assert.match((await shown(order('disputed', sale))).text(), /Waiting for the seller to answer…/);
    globalThis.__viewer = { verusId: 'iSeller' };
    assert.match((await shown(order('disputed', sale))).text(), /Waiting for your answer…/);
  }
});

test('the data is sent again: until when, and nothing of an offer that nobody made', async () => {
  dispute = AGAIN;
  const deliverAgainBy = at(23 * HOUR);
  const m = await shown(order('rework', { deliverAgainBy }));
  assert.match(m.text(), /Being sent again/);
  assert.ok(m.text().includes(`The seller has until ${shortTime(deliverAgainBy)} to send it again.`));
  dispute = { ...AGAIN, resolved_at: '2026-12-16T12:00:00Z' };
  const texts = [m, await shown(order('delivered', { deliveryNumber: 2 })), await shown(order('resolved', check('failed')))].map((each) => each.text());
  assert.match(texts[1], /Sent again.*Resolved/);
  assert.match(texts[2], /Not sent again.*the right data didn't come.*Resolved/);
  for (const text of texts) assert.doesNotMatch(text, /Free rework|Buyer accepted|Rework Offered/);
});

test('it is read again when the order moves on, and says nothing of waiting when it is over', async () => {
  const m = await shown(order('disputed', check('running')));
  assert.equal(reads, 1);
  m.rerender({ jobId: 'j-sale', job: order('disputed', check('running')) });
  await flush();
  assert.equal(reads, 1, 'nothing has moved');
  dispute = AGAIN;
  m.rerender({ jobId: 'j-sale', job: order('rework', { deliverAgainBy: at(HOUR) }) });
  await flush();
  assert.equal(reads, 2);
  assert.match(m.text(), /Being sent again/);
  dispute = { ...FILED, resolved_at: '2026-12-16T12:00:00Z' };
  assert.doesNotMatch((await shown(order('resolved', check('failed')))).text(), /Waiting|follows by itself/);
});

test('any other work reads as before', async () => {
  const job = { id: 'j-1', status: 'disputed' };
  assert.match((await shown(job)).text(), /Waiting for the sovagent to answer…/);
  assert.match((await shown(undefined)).text(), /Waiting for the sovagent to answer…/);
  dispute = AGAIN;
  assert.match((await shown({ ...job, status: 'rework' })).text(), /Rework Offered.*Free rework.*Buyer accepted/);
});
